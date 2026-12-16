-- Small, re-encoded photos remain in the same private records and inherit their audience rules.
begin;
alter table public.program_parent_news add column if not exists image_data text not null default '' check(image_data = '' or (length(image_data) <= 800000 and image_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'));
alter table public.program_parent_news add column if not exists image_alt text not null default '' check(length(image_alt) <= 250);
alter table public.program_partner_opportunities add column if not exists image_data text not null default '' check(image_data = '' or (length(image_data) <= 800000 and image_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'));
alter table public.program_partner_opportunities add column if not exists image_alt text not null default '' check(length(image_alt) <= 250);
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
    'news', coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'category',n.category,'event_date',n.event_date,'event_time',n.event_time,'location',n.location,'created_at',n.created_at,'image_data',n.image_data,'image_alt',n.image_alt) order by n.created_at desc)
      from public.program_parent_news n where n.published and n.audience in ('families','both') and exists(
        select 1 from public.program_parent_requests r join public.program_students s on s.id=r.student_id and s.active
        where r.parent_user_id=auth.uid() and r.status='approved' and (n.site_id is null or n.site_id=s.site_id))),'[]'::jsonb)
  ) into result;
  return result;
end $$;
create or replace function public.program_partner_my_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Sign in with a confirmed email'; end if;
 return jsonb_build_object(
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'site',r.requested_site,'status',r.status) order by r.created_at desc) from public.program_partner_requests r where r.user_id=auth.uid()),'[]'::jsonb),
 'sites',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'program',s.program) order by s.name) from public.program_sites s where public.program_partner_has_site(s.id)),'[]'::jsonb),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'site_id',s.site_id) order by s.name) from public.program_students s where s.active and public.program_partner_has_site(s.site_id)),'[]'::jsonb),
 'submissions',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'site_id',x.site_id,'kind',x.kind,'status',x.status,'student_id',x.student_id,'opportunity_id',x.opportunity_id,'details',x.details,'admin_note',x.admin_note,'created_at',x.created_at) order by x.created_at desc) from public.program_partner_submissions x where public.program_partner_has_site(x.site_id)),'[]'::jsonb),
 'opportunities',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'description',o.description,'site_id',o.site_id,'event_date',o.event_date,'location',o.location,'registration_open',o.registration_open,'image_data',o.image_data,'image_alt',o.image_alt) order by o.created_at desc) from public.program_partner_opportunities o where o.published and exists(select 1 from public.program_sites s where public.program_partner_has_site(s.id) and (o.site_id is null or o.site_id=s.id))),'[]'::jsonb),
 'news',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'category',n.category,'event_date',n.event_date,'event_time',n.event_time,'location',n.location,'image_data',n.image_data,'image_alt',n.image_alt) order by n.created_at desc) from public.program_parent_news n where n.published and n.audience in ('partners','both') and exists(select 1 from public.program_sites s where public.program_partner_has_site(s.id) and (n.site_id is null or n.site_id=s.id))),'[]'::jsonb));
end $$;
commit;

