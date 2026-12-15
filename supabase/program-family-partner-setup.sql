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
create table if not exists public.program_partner_requests (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
 contact_name text not null check(length(trim(contact_name)) between 1 and 160), email text not null,
 requested_site text not null check(length(trim(requested_site)) between 1 and 200),
 status text not null default 'pending' check(status in ('pending','approved','declined','revoked')),
 site_id uuid references public.program_sites(id), created_at timestamptz not null default now(),
 reviewed_at timestamptz, reviewed_by uuid references auth.users(id),
 check(status <> 'approved' or site_id is not null)
);
create table if not exists public.program_partner_submissions (
 id uuid primary key default gen_random_uuid(), site_id uuid not null references public.program_sites(id),
 partner_user_id uuid not null references auth.users(id),
 kind text not null check(kind in ('session','student','enrollment')),
 status text not null default 'pending' check(status in ('pending','approved','declined','completed','cancelled')),
 student_id uuid references public.program_students(id), opportunity_id uuid,
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object' and octet_length(details::text)<=10000),
 admin_note text not null default '' check(length(admin_note)<=2000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id)
);
create table if not exists public.program_partner_opportunities (
 id uuid primary key default gen_random_uuid(), title text not null check(length(trim(title)) between 1 and 200),
 description text not null check(length(trim(description)) between 1 and 5000), site_id uuid references public.program_sites(id),
 event_date date, location text not null default '' check(length(location)<=200),
 published boolean not null default false, registration_open boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists program_partner_requests_user on public.program_partner_requests(user_id,status);
create index if not exists program_partner_submissions_site on public.program_partner_submissions(site_id,created_at);
create unique index if not exists program_partner_one_active_registration on public.program_partner_submissions(student_id,opportunity_id) where kind='enrollment' and status in ('pending','approved','completed');
alter table public.program_partner_requests enable row level security;
alter table public.program_partner_submissions enable row level security;
alter table public.program_partner_opportunities enable row level security;
revoke all on public.program_partner_requests,public.program_partner_submissions,public.program_partner_opportunities from public,anon,authenticated;
grant select on public.program_partner_requests,public.program_partner_submissions to authenticated;
grant select,insert,update on public.program_partner_opportunities to authenticated;
drop policy if exists partner_requests_owner on public.program_partner_requests;
create policy partner_requests_owner on public.program_partner_requests for select to authenticated using(public.program_is_owner());
drop policy if exists partner_submissions_owner on public.program_partner_submissions;
create policy partner_submissions_owner on public.program_partner_submissions for select to authenticated using(public.program_is_owner());
drop policy if exists partner_opportunities_owner on public.program_partner_opportunities;
create policy partner_opportunities_owner on public.program_partner_opportunities for all to authenticated using(public.program_is_owner()) with check(public.program_is_owner());

create or replace function public.program_partner_has_site(site_input uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from auth.users u join public.program_partner_requests r on r.user_id=u.id join public.program_sites s on s.id=r.site_id where u.id=auth.uid() and u.email_confirmed_at is not null and r.status='approved' and r.site_id=site_input and coalesce(s.active,true));
$$;
create or replace function public.program_partner_request_access(contact_input text,site_input text) returns void language plpgsql security definer set search_path='' as $$
declare email_value text;
begin
 select email into email_value from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if email_value is null then raise exception 'Sign in with a confirmed email'; end if;
 if length(trim(coalesce(contact_input,''))) not between 1 and 160 or length(trim(coalesce(site_input,''))) not between 1 and 200 then raise exception 'Enter your name and organization'; end if;
 if (select count(*) from public.program_partner_requests where user_id=auth.uid() and status='pending')>=5 then raise exception 'Too many pending requests'; end if;
 if exists(select 1 from public.program_partner_requests where user_id=auth.uid() and lower(trim(requested_site))=lower(trim(site_input)) and status in ('pending','approved')) then raise exception 'A request for this organization is already pending or approved'; end if;
 insert into public.program_partner_requests(user_id,contact_name,email,requested_site) values(auth.uid(),trim(contact_input),email_value,trim(site_input));
end $$;
create or replace function public.program_partner_review_access(request_input uuid,site_input uuid,action_input text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.program_is_owner() then raise exception 'Not authorized'; end if;
 if action_input='approve' then
  if not exists(select 1 from public.program_sites where id=site_input and coalesce(active,true)) then raise exception 'Choose an active site'; end if;
  update public.program_partner_requests set status='approved',site_id=site_input,reviewed_at=now(),reviewed_by=auth.uid() where id=request_input and status='pending' and exists(select 1 from auth.users u where u.id=user_id and u.email_confirmed_at is not null);
 elsif action_input='decline' then update public.program_partner_requests set status='declined',site_id=null,reviewed_at=now(),reviewed_by=auth.uid() where id=request_input and status='pending';
 elsif action_input='revoke' then update public.program_partner_requests set status='revoked',site_id=null,reviewed_at=now(),reviewed_by=auth.uid() where id=request_input and status='approved';
 else raise exception 'Unknown action'; end if;
 if not found then raise exception 'Request changed or cannot be reviewed'; end if;
end $$;
create or replace function public.program_partner_my_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Sign in with a confirmed email'; end if;
 return jsonb_build_object(
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'site',r.requested_site,'status',r.status) order by r.created_at desc) from public.program_partner_requests r where r.user_id=auth.uid()),'[]'::jsonb),
 'sites',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'program',s.program) order by s.name) from public.program_sites s where public.program_partner_has_site(s.id)),'[]'::jsonb),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'site_id',s.site_id) order by s.name) from public.program_students s where s.active and public.program_partner_has_site(s.site_id)),'[]'::jsonb),
 'submissions',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'site_id',x.site_id,'kind',x.kind,'status',x.status,'student_id',x.student_id,'opportunity_id',x.opportunity_id,'details',x.details,'admin_note',x.admin_note,'created_at',x.created_at) order by x.created_at desc) from public.program_partner_submissions x where public.program_partner_has_site(x.site_id)),'[]'::jsonb),
 'opportunities',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'description',o.description,'site_id',o.site_id,'event_date',o.event_date,'location',o.location,'registration_open',o.registration_open) order by o.created_at desc) from public.program_partner_opportunities o where o.published and exists(select 1 from public.program_sites s where public.program_partner_has_site(s.id) and (o.site_id is null or o.site_id=s.id))),'[]'::jsonb),
 'news',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'category',n.category,'event_date',n.event_date,'event_time',n.event_time,'location',n.location) order by n.created_at desc) from public.program_parent_news n where n.published and n.audience in ('partners','both') and exists(select 1 from public.program_sites s where public.program_partner_has_site(s.id) and (n.site_id is null or n.site_id=s.id))),'[]'::jsonb));
end $$;
create or replace function public.program_partner_submit(site_input uuid,kind_input text,details_input jsonb,student_input uuid default null,opportunity_input uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare student_name text;
begin
 if not public.program_partner_has_site(site_input) then raise exception 'Not authorized for this site'; end if;
 if jsonb_typeof(details_input) is distinct from 'object' or octet_length(details_input::text)>10000 then raise exception 'Invalid request'; end if;
 if kind_input='session' then
  if length(trim(coalesce(details_input->>'topic',''))) not between 1 and 200 or coalesce(details_input->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Enter a session type and preferred date'; end if;
  if length(coalesce(details_input->>'count',''))>10 or length(coalesce(details_input->>'notes',''))>3000 then raise exception 'Request is too long'; end if;
  student_input:=null; opportunity_input:=null;
 elsif kind_input='student' then
  student_name:=trim(coalesce(details_input->>'name',''));
  if length(student_name) not between 1 and 200 then raise exception 'Enter the student name'; end if;
  details_input:=jsonb_build_object('name',student_name);
  student_input:=null; opportunity_input:=null;
 elsif kind_input='enrollment' then
  if not exists(select 1 from public.program_students where id=student_input and site_id=site_input and active) then raise exception 'Choose an active student from your site'; end if;
  if not exists(select 1 from public.program_partner_opportunities where id=opportunity_input and published and registration_open and (site_id is null or site_id=site_input)) then raise exception 'Registration is not open for this site'; end if;
  if exists(select 1 from public.program_partner_submissions where kind='enrollment' and status in ('pending','approved','completed') and student_id=student_input and opportunity_id=opportunity_input) then raise exception 'This student already has a registration request'; end if;
  details_input:='{}'::jsonb;
 else raise exception 'Unknown request'; end if;
 insert into public.program_partner_submissions(site_id,partner_user_id,kind,details,student_id,opportunity_id) values(site_input,auth.uid(),kind_input,details_input,student_input,opportunity_input);
end $$;
create or replace function public.program_partner_review_submission(request_input uuid,action_input text,note_input text default '') returns void language plpgsql security definer set search_path='' as $$
declare item public.program_partner_submissions%rowtype; student_uuid uuid; code_value text;
begin
 if not public.program_is_owner() then raise exception 'Not authorized'; end if;
 if action_input not in ('approved','declined','completed','cancelled') or length(coalesce(note_input,''))>2000 then raise exception 'Invalid review'; end if;
 select * into item from public.program_partner_submissions where id=request_input for update;
 if not found then raise exception 'Request not found'; end if;
 if not (item.status='pending' or (item.status='approved' and action_input in ('completed','cancelled'))) then raise exception 'This request has already been reviewed'; end if;
 if item.kind='student' and action_input='approved' then
  if not exists(select 1 from public.program_sites where id=item.site_id and coalesce(active,true)) then raise exception 'The site is inactive'; end if;
  if exists(select 1 from public.program_students where site_id=item.site_id and lower(trim(name))=lower(trim(item.details->>'name')) and active) then raise exception 'A student with this name already exists at this site; review the roster before adding'; end if;
  student_uuid:=gen_random_uuid(); code_value:='FOM-'||upper(replace(student_uuid::text,'-',''));
  insert into public.program_students(id,site_id,name,participant_code) values(student_uuid,item.site_id,trim(item.details->>'name'),code_value);
 end if;
 update public.program_partner_submissions set status=action_input,admin_note=coalesce(note_input,''),student_id=coalesce(student_uuid,student_id),reviewed_by=auth.uid(),updated_at=now() where id=request_input;
end $$;
revoke all on function public.program_partner_has_site(uuid),public.program_partner_request_access(text,text),public.program_partner_review_access(uuid,uuid,text),public.program_partner_my_data(),public.program_partner_submit(uuid,text,jsonb,uuid,uuid),public.program_partner_review_submission(uuid,text,text) from public,anon;
grant execute on function public.program_partner_has_site(uuid),public.program_partner_request_access(text,text),public.program_partner_review_access(uuid,uuid,text),public.program_partner_my_data(),public.program_partner_submit(uuid,text,jsonb,uuid,uuid),public.program_partner_review_submission(uuid,text,text) to authenticated;

commit;

