-- Stores explicitly reported GPA values; it never infers GPA from grades.
-- Run after the mentorship portal setup. No existing grades or records change.
begin;
create table if not exists public.mentorship_gpa_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.mentorship_students(id),
  gpa numeric(4,2) not null check (gpa between 0 and 6),
  reported_on date not null,
  reported_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists mentorship_gpa_student_date on public.mentorship_gpa_reports(student_id,reported_on);
alter table public.mentorship_gpa_reports enable row level security;
revoke all on public.mentorship_gpa_reports from public, anon, authenticated;
grant select,insert on public.mentorship_gpa_reports to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='mentorship_gpa_reports' and policyname='gpa_read') then
    create policy gpa_read on public.mentorship_gpa_reports for select to authenticated using (
      public.mentorship_role() in ('admin','mentor','mentee') and public.mentorship_can_access_student(student_id)
    );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='mentorship_gpa_reports' and policyname='gpa_insert') then
    create policy gpa_insert on public.mentorship_gpa_reports for insert to authenticated with check (
      public.mentorship_role() in ('admin','mentor','mentee') and public.mentorship_can_access_student(student_id) and reported_by=auth.uid()
    );
  end if;
end $$;
commit;
