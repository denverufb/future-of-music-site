-- Adds student meeting requests, guided notes, and optional SMART-goal fields.
-- Existing goals and meeting records remain unchanged.
begin;
alter table public.mentorship_goals add column if not exists category text not null default 'general' check (category in ('general','academics','personal','career','business'));
alter table public.mentorship_goals add column if not exists measure text not null default '' check (length(measure) <= 1000);
alter table public.mentorship_goals add column if not exists due_at timestamptz;

create table if not exists public.mentorship_student_meeting_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.mentorship_students(id),
  mentor_id uuid not null references auth.users(id),
  requested_for timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 15 and 180),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index if not exists mentorship_student_requests_inbox on public.mentorship_student_meeting_requests(mentor_id,status,requested_for);
alter table public.mentorship_student_meeting_requests enable row level security;
revoke all on public.mentorship_student_meeting_requests from public, anon, authenticated;
grant select, insert on public.mentorship_student_meeting_requests to authenticated;

create or replace function public.mentorship_request_pair(student uuid, mentor uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.mentorship_assignments a
    join public.mentorship_students s on s.id=a.student_id
    join public.mentorship_profiles p on p.user_id=a.mentor_id
    where a.student_id=student and a.mentor_id=mentor and s.active and p.active and p.role in ('mentor','admin')
      and (public.mentorship_is_admin() or (public.mentorship_role()='mentor' and mentor=auth.uid()) or (public.mentorship_role()='mentee' and s.account_id=auth.uid())));
$$;
revoke all on function public.mentorship_request_pair(uuid,uuid) from public,anon;
grant execute on function public.mentorship_request_pair(uuid,uuid) to authenticated;

do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_meeting_requests' and policyname='student_requests_read') then
    create policy student_requests_read on public.mentorship_student_meeting_requests for select to authenticated using (
      public.mentorship_is_admin() or
      (public.mentorship_role()='mentor' and mentor_id=auth.uid() and public.mentorship_request_pair(student_id,mentor_id)) or
      (public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=student_id and s.account_id=auth.uid() and s.active))
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_meeting_requests' and policyname='student_requests_insert') then
    create policy student_requests_insert on public.mentorship_student_meeting_requests for insert to authenticated with check (
      public.mentorship_role()='mentee' and status='pending' and responded_at is null and requested_for > now() and
      exists(select 1 from public.mentorship_students s where s.id=student_id and s.account_id=auth.uid() and s.active) and
      public.mentorship_request_pair(student_id,mentor_id)
    );
  end if;
end $$;

-- Responses only change the decision, not the student's requested date or identity.
create or replace function public.mentorship_respond_to_student_request(request_id uuid, decision text) returns boolean
language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
  if decision not in ('accepted','declined') then raise exception 'Invalid decision'; end if;
  update public.mentorship_student_meeting_requests r set status=decision, responded_at=now()
  where r.id=request_id and r.status='pending' and
    (public.mentorship_is_admin() or (public.mentorship_role()='mentor' and r.mentor_id=auth.uid() and public.mentorship_request_pair(r.student_id,r.mentor_id)));
  get diagnostics changed = row_count;
  return changed=1;
end $$;
revoke all on function public.mentorship_respond_to_student_request(uuid,text) from public,anon;
grant execute on function public.mentorship_respond_to_student_request(uuid,text) to authenticated;

create table if not exists public.mentorship_guided_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.mentorship_students(id),
  meeting_number integer not null check (meeting_number between 1 and 52),
  track text not null check (length(trim(track)) between 1 and 160),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers)='object' and octet_length(answers::text) <= 30000),
  notes text not null default '' check (length(notes) <= 12000),
  updated_at timestamptz not null default now(),
  unique(student_id, meeting_number, track)
);
alter table public.mentorship_guided_notes enable row level security;
revoke all on public.mentorship_guided_notes from public,anon,authenticated;
grant select,insert,update on public.mentorship_guided_notes to authenticated;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_guided_notes' and policyname='guided_notes_read') then
    create policy guided_notes_read on public.mentorship_guided_notes for select to authenticated using (
      public.mentorship_role() in ('admin','mentor','mentee') and public.mentorship_can_access_student(student_id)
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_guided_notes' and policyname='guided_notes_insert_own') then
    create policy guided_notes_insert_own on public.mentorship_guided_notes for insert to authenticated with check (
      public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=student_id and s.account_id=auth.uid() and s.active)
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_guided_notes' and policyname='guided_notes_update_own') then
    create policy guided_notes_update_own on public.mentorship_guided_notes for update to authenticated using (
      public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=student_id and s.account_id=auth.uid() and s.active)
    ) with check (
      public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=student_id and s.account_id=auth.uid() and s.active)
    );
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.mentorship_guided_notes'::regclass and tgname='mentorship_touch_updated_at') then
    create trigger mentorship_touch_updated_at before update on public.mentorship_guided_notes for each row execute function public.mentorship_touch_updated_at();
  end if;
end $$;
commit;
