-- Parent access is limited to staff-approved matches. No access to finance,
-- mentor records, student directories, survey answers, or anonymous feedback.
begin;

create table if not exists public.program_parent_requests (
  id uuid primary key default gen_random_uuid(),
  parent_user_id uuid not null references auth.users(id),
  parent_name text not null check(length(trim(parent_name)) between 1 and 160),
  parent_email text not null check(length(parent_email) between 3 and 320),
  requested_student_name text not null check(length(trim(requested_student_name)) between 1 and 200),
  status text not null default 'pending' check(status in ('pending','approved','declined','revoked')),
  student_id uuid references public.program_students(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  check ((status = 'approved' and student_id is not null) or (status <> 'approved'))
);
create index if not exists program_parent_requests_user on public.program_parent_requests(parent_user_id);

create table if not exists public.program_parent_news (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(trim(title)) between 1 and 200),
  body text not null check(length(trim(body)) between 1 and 5000),
  category text not null default 'News' check(category in ('News','Showcase','Program')),
  site_id uuid references public.program_sites(id),
  event_date date,
  event_time text not null default '' check(event_time = '' or event_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  location text not null default '' check(length(location)<=200),
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.program_parent_news add column if not exists audience text not null default 'families' check(audience in ('families','partners','both'));
alter table public.program_parent_requests enable row level security;
alter table public.program_parent_news enable row level security;
revoke all on public.program_parent_requests,public.program_parent_news from public,anon,authenticated;
grant select on public.program_parent_requests to authenticated;
grant select,insert,update on public.program_parent_news to authenticated;
drop policy if exists parent_requests_owner_read on public.program_parent_requests;
create policy parent_requests_owner_read on public.program_parent_requests for select to authenticated using(public.program_is_owner());
drop policy if exists parent_news_owner on public.program_parent_news;
create policy parent_news_owner on public.program_parent_news for all to authenticated using(public.program_is_owner()) with check(public.program_is_owner());

create or replace function public.program_parent_submit_request(parent_name_input text, student_name_input text)
returns void language plpgsql security definer set search_path='' as $$
declare account_email text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select email into account_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if account_email is null then raise exception 'Confirm your email before requesting a match'; end if;
  if length(trim(coalesce(parent_name_input,''))) not between 1 and 160 or length(trim(coalesce(student_name_input,''))) not between 1 and 200 then raise exception 'Enter your name and your student’s name'; end if;
  if (select count(*) from public.program_parent_requests where parent_user_id=auth.uid() and status='pending')>=5 then raise exception 'You have reached the limit for pending requests'; end if;
  if exists(select 1 from public.program_parent_requests where parent_user_id=auth.uid() and lower(trim(requested_student_name))=lower(trim(student_name_input)) and status in ('pending','approved')) then raise exception 'A request for this name is already pending or approved'; end if;
  insert into public.program_parent_requests(parent_user_id,parent_name,parent_email,requested_student_name)
  values(auth.uid(),trim(parent_name_input),account_email,trim(student_name_input));
end $$;

create or replace function public.program_parent_review(request_input uuid, student_input uuid, action_input text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.program_is_owner() then raise exception 'Not authorized'; end if;
  if action_input='approve' then
    if not exists(select 1 from public.program_students where id=student_input and active) then raise exception 'Choose an active student'; end if;
    update public.program_parent_requests set status='approved',student_id=student_input,reviewed_by=auth.uid(),reviewed_at=now()
      where id=request_input and status='pending' and exists(select 1 from auth.users u where u.id=parent_user_id and u.email_confirmed_at is not null);
  elsif action_input='decline' then
    update public.program_parent_requests set status='declined',student_id=null,reviewed_by=auth.uid(),reviewed_at=now() where id=request_input and status='pending';
  elsif action_input='revoke' then
    update public.program_parent_requests set status='revoked',student_id=null,reviewed_by=auth.uid(),reviewed_at=now() where id=request_input and status='approved';
  else raise exception 'Unknown action'; end if;
  if not found then raise exception 'Request changed or cannot be reviewed'; end if;
end $$;

create or replace function public.program_parent_my_data()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Sign in with a confirmed email'; end if;
  select jsonb_build_object(
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'student_name',r.requested_student_name,'status',r.status,'created_at',r.created_at) order by r.created_at desc)
      from public.program_parent_requests r where r.parent_user_id=auth.uid()),'[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
      'name',s.name,'site',ps.name,'program',ps.program,
      'pre_complete',exists(select 1 from public.program_assessments a where a.student_id=s.id and a.kind='pre' and a.payload->>'form_version'='2'),
      'post_complete',exists(select 1 from public.program_assessments a where a.student_id=s.id and a.kind='post' and a.payload->>'form_version'='2')
    )) from public.program_students s join public.program_sites ps on ps.id=s.site_id
      where s.active and exists(select 1 from public.program_parent_requests r where r.parent_user_id=auth.uid() and r.status='approved' and r.student_id=s.id)),'[]'::jsonb),
    'news', coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'category',n.category,'event_date',n.event_date,'event_time',n.event_time,'location',n.location,'created_at',n.created_at) order by n.created_at desc)
      from public.program_parent_news n where n.published and n.audience in ('families','both') and exists(
        select 1 from public.program_parent_requests r join public.program_students s on s.id=r.student_id and s.active
        where r.parent_user_id=auth.uid() and r.status='approved' and (n.site_id is null or n.site_id=s.site_id))),'[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke all on function public.program_parent_submit_request(text,text),public.program_parent_review(uuid,uuid,text),public.program_parent_my_data() from public,anon;
grant execute on function public.program_parent_submit_request(text,text),public.program_parent_review(uuid,uuid,text),public.program_parent_my_data() to authenticated;
commit;
