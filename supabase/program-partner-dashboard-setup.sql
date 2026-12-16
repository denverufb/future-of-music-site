-- Partners can request changes only for sites they are already approved to access.
-- Partners can update student names at approved sites; an owner reviews new programs.
begin;
create table if not exists public.program_partner_changes (
 id uuid primary key default gen_random_uuid(), site_id uuid not null references public.program_sites(id),
 partner_user_id uuid not null references auth.users(id), kind text not null check(kind='program'),
 student_id uuid references public.program_students(id), original_name text not null default '',
 proposed_name text not null check(length(trim(proposed_name)) between 1 and 200),
 description text not null default '' check(length(description)<=3000),
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 admin_note text not null default '' check(length(admin_note)<=2000),
 created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid references auth.users(id)
);
alter table public.program_partner_changes enable row level security;
revoke all on public.program_partner_changes from public,anon,authenticated;
grant select on public.program_partner_changes to authenticated;
drop policy if exists partner_changes_owner on public.program_partner_changes;
create policy partner_changes_owner on public.program_partner_changes for select to authenticated using(public.program_is_owner());

create or replace function public.program_partner_update_student(site_input uuid,student_input uuid,expected_name text,new_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.program_partner_has_site(site_input) then raise exception 'Not authorized for this site'; end if;
 if length(trim(coalesce(new_name,''))) not between 1 and 200 then raise exception 'Enter a valid student name'; end if;
 if exists(select 1 from public.program_students where site_id=site_input and id<>student_input and active and lower(trim(name))=lower(trim(new_name))) then raise exception 'Another active student at this site has that name'; end if;
 update public.program_students set name=trim(new_name) where id=student_input and site_id=site_input and active and name=expected_name;
 if not found then raise exception 'Student changed or is no longer active. Refresh and try again.'; end if;
end $$;

create or replace function public.program_partner_request_change(site_input uuid,kind_input text,name_input text,description_input text default '',student_input uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.program_partner_has_site(site_input) then raise exception 'Not authorized for this site'; end if;
 if length(trim(coalesce(name_input,''))) not between 1 and 200 or length(coalesce(description_input,''))>3000 then raise exception 'Enter a valid name and description'; end if;
 if kind_input<>'program' then raise exception 'Unknown request'; end if;
 if length(trim(coalesce(description_input,'')))<1 then raise exception 'Add a program description'; end if;
 if (select count(*) from public.program_partner_changes where partner_user_id=auth.uid() and status='pending')>=50 then raise exception 'Too many pending requests'; end if;
 insert into public.program_partner_changes(site_id,partner_user_id,kind,student_id,original_name,proposed_name,description)
 values(site_input,auth.uid(),kind_input,null,'',trim(name_input),trim(coalesce(description_input,'')));
end $$;

create or replace function public.program_partner_review_change(request_input uuid,action_input text,note_input text default '')
returns void language plpgsql security definer set search_path='' as $$
declare item public.program_partner_changes%rowtype;
begin
 if not public.program_is_owner() then raise exception 'Not authorized'; end if;
 if action_input not in ('approved','declined') or length(coalesce(note_input,''))>2000 then raise exception 'Invalid review'; end if;
 select * into item from public.program_partner_changes where id=request_input for update;
 if not found or item.status<>'pending' then raise exception 'Request changed or has already been reviewed'; end if;
 if action_input='approved' then
  if not exists(select 1 from public.program_sites where id=item.site_id and coalesce(active,true)) then raise exception 'The site is inactive'; end if;
  if item.kind<>'program' then raise exception 'Unknown request'; end if;
  insert into public.program_partner_opportunities(title,description,site_id,published,registration_open) values(item.proposed_name,item.description,item.site_id,true,false);
 end if;
 update public.program_partner_changes set status=action_input,admin_note=coalesce(note_input,''),reviewed_at=now(),reviewed_by=auth.uid() where id=request_input;
end $$;
revoke all on function public.program_partner_update_student(uuid,uuid,text,text),public.program_partner_request_change(uuid,text,text,text,uuid),public.program_partner_review_change(uuid,text,text) from public,anon;
grant execute on function public.program_partner_update_student(uuid,uuid,text,text),public.program_partner_request_change(uuid,text,text,text,uuid),public.program_partner_review_change(uuid,text,text) to authenticated;
create or replace function public.program_partner_my_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Sign in with a confirmed email'; end if;
 return jsonb_build_object(
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'site',r.requested_site,'status',r.status) order by r.created_at desc) from public.program_partner_requests r where r.user_id=auth.uid()),'[]'::jsonb),
 'sites',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'program',s.program) order by s.name) from public.program_sites s where public.program_partner_has_site(s.id)),'[]'::jsonb),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'site_id',s.site_id) order by s.name) from public.program_students s where s.active and public.program_partner_has_site(s.site_id)),'[]'::jsonb),
 'submissions',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'site_id',x.site_id,'kind',x.kind,'status',x.status,'student_id',x.student_id,'opportunity_id',x.opportunity_id,'details',x.details,'admin_note',x.admin_note,'created_at',x.created_at) order by x.created_at desc) from public.program_partner_submissions x where public.program_partner_has_site(x.site_id)),'[]'::jsonb),
 'changes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'site_id',c.site_id,'kind',c.kind,'student_id',c.student_id,'original_name',c.original_name,'proposed_name',c.proposed_name,'description',c.description,'status',c.status,'admin_note',c.admin_note,'created_at',c.created_at) order by c.created_at desc) from public.program_partner_changes c where public.program_partner_has_site(c.site_id)),'[]'::jsonb),
 'opportunities',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'description',o.description,'site_id',o.site_id,'event_date',o.event_date,'location',o.location,'registration_open',o.registration_open,'image_data',o.image_data,'image_alt',o.image_alt) order by o.created_at desc) from public.program_partner_opportunities o where o.published and exists(select 1 from public.program_sites s where public.program_partner_has_site(s.id) and (o.site_id is null or o.site_id=s.id))),'[]'::jsonb),
 'news',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'category',n.category,'site_id',n.site_id,'event_date',n.event_date,'event_time',n.event_time,'location',n.location,'image_data',n.image_data,'image_alt',n.image_alt) order by n.created_at desc) from public.program_parent_news n where n.published and n.audience in ('partners','both') and exists(select 1 from public.program_sites s where public.program_partner_has_site(s.id) and (n.site_id is null or n.site_id=s.id))),'[]'::jsonb));
end $$;
commit;
