-- Admin-managed student questions and shared editing of guided notes.
-- Existing responses and mentor curriculum are preserved.
begin;
create table if not exists public.mentorship_student_questions (
  id uuid primary key default gen_random_uuid(),
  meeting_number integer not null check (meeting_number between 1 and 52),
  track text not null check (length(trim(track)) between 1 and 160),
  questions jsonb not null default '[]'::jsonb check (jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 25 and octet_length(questions::text) <= 20000),
  updated_at timestamptz not null default now(),
  unique(meeting_number,track)
);
alter table public.mentorship_student_questions enable row level security;
revoke all on public.mentorship_student_questions from public,anon,authenticated;
grant select,insert,update on public.mentorship_student_questions to authenticated;
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_questions' and policyname='student_questions_read') then
    create policy student_questions_read on public.mentorship_student_questions for select to authenticated using (public.mentorship_role() in ('admin','mentor','mentee'));
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_questions' and policyname='student_questions_admin_insert') then
    create policy student_questions_admin_insert on public.mentorship_student_questions for insert to authenticated with check (public.mentorship_is_admin());
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_questions' and policyname='student_questions_admin_update') then
    create policy student_questions_admin_update on public.mentorship_student_questions for update to authenticated using (public.mentorship_is_admin()) with check (public.mentorship_is_admin());
  end if;
  if not exists(select 1 from pg_trigger where tgrelid='public.mentorship_student_questions'::regclass and tgname='mentorship_touch_updated_at') then
    create trigger mentorship_touch_updated_at before update on public.mentorship_student_questions for each row execute function public.mentorship_touch_updated_at();
  end if;
end $$;

-- A mentor may edit responses for assigned students; an administrator may edit
-- all of them. The existing student policy still permits the student to edit.
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_guided_notes' and policyname='guided_notes_staff_insert') then
    create policy guided_notes_staff_insert on public.mentorship_guided_notes for insert to authenticated with check (
      public.mentorship_is_admin() or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_guided_notes.student_id and a.mentor_id=auth.uid()))
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_guided_notes' and policyname='guided_notes_staff_update') then
    create policy guided_notes_staff_update on public.mentorship_guided_notes for update to authenticated using (
      public.mentorship_is_admin() or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_guided_notes.student_id and a.mentor_id=auth.uid()))
    ) with check (
      public.mentorship_is_admin() or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_guided_notes.student_id and a.mentor_id=auth.uid()))
    );
  end if;
end $$;
create or replace function public.mentorship_preserve_guided_note_identity() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.student_id is distinct from old.student_id or new.meeting_number is distinct from old.meeting_number or new.track is distinct from old.track then
    raise exception 'A saved response cannot be moved to another student, meeting, or track';
  end if;
  return new;
end $$;
revoke all on function public.mentorship_preserve_guided_note_identity() from public,anon,authenticated;
do $$ begin
  if not exists(select 1 from pg_trigger where tgrelid='public.mentorship_guided_notes'::regclass and tgname='mentorship_preserve_guided_note_identity') then
    create trigger mentorship_preserve_guided_note_identity before update on public.mentorship_guided_notes for each row execute function public.mentorship_preserve_guided_note_identity();
  end if;
end $$;

-- Shared plan editing for the assigned mentor and administrators.
do $$ begin
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_plans' and policyname='plans_staff_insert') then
    create policy plans_staff_insert on public.mentorship_student_plans for insert to authenticated with check (
      public.mentorship_is_admin() or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_student_plans.student_id and a.mentor_id=auth.uid()))
    );
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_plans' and policyname='plans_staff_update') then
    create policy plans_staff_update on public.mentorship_student_plans for update to authenticated using (
      public.mentorship_is_admin() or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_student_plans.student_id and a.mentor_id=auth.uid()))
    ) with check (
      public.mentorship_is_admin() or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_student_plans.student_id and a.mentor_id=auth.uid()))
    );
  end if;
end $$;
create or replace function public.mentorship_preserve_plan_identity() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.student_id is distinct from old.student_id then
    raise exception 'A student plan cannot be moved to another student';
  end if;
  return new;
end $$;
revoke all on function public.mentorship_preserve_plan_identity() from public,anon,authenticated;
do $$ begin
  if not exists(select 1 from pg_trigger where tgrelid='public.mentorship_student_plans'::regclass and tgname='mentorship_preserve_plan_identity') then
    create trigger mentorship_preserve_plan_identity before update on public.mentorship_student_plans for each row execute function public.mentorship_preserve_plan_identity();
  end if;
end $$;
commit;
