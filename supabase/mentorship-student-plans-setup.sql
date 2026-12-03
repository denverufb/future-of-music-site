-- Adds optional student-authored plans. Existing mentorship data is unchanged.
begin;
create table if not exists public.mentorship_student_plans (
  student_id uuid primary key references public.mentorship_students(id),
  strengths text not null default '' check (length(strengths) <= 2000),
  growth_focus text not null default '' check (length(growth_focus) <= 2000),
  career_primary text not null default '' check (length(career_primary) <= 200),
  career_primary_pay text not null default '' check (length(career_primary_pay) <= 120),
  career_alternative_one text not null default '' check (length(career_alternative_one) <= 200),
  career_alternative_one_pay text not null default '' check (length(career_alternative_one_pay) <= 120),
  career_alternative_two text not null default '' check (length(career_alternative_two) <= 200),
  career_alternative_two_pay text not null default '' check (length(career_alternative_two_pay) <= 120),
  business_idea text not null default '' check (length(business_idea) <= 3000),
  business_next_step text not null default '' check (length(business_next_step) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.mentorship_student_plans enable row level security;
revoke all on public.mentorship_student_plans from public, anon, authenticated;
grant select, insert, update on public.mentorship_student_plans to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_plans' and policyname='plans_read') then
    create policy plans_read on public.mentorship_student_plans for select to authenticated using (
      public.mentorship_is_admin() or
      (public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=mentorship_student_plans.student_id and s.account_id=auth.uid() and s.active)) or
      (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=mentorship_student_plans.student_id and a.mentor_id=auth.uid()))
    );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_plans' and policyname='plans_insert_own') then
    create policy plans_insert_own on public.mentorship_student_plans for insert to authenticated with check (
      public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=mentorship_student_plans.student_id and s.account_id=auth.uid() and s.active)
    );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='mentorship_student_plans' and policyname='plans_update_own') then
    create policy plans_update_own on public.mentorship_student_plans for update to authenticated using (
      public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=mentorship_student_plans.student_id and s.account_id=auth.uid() and s.active)
    ) with check (
      public.mentorship_role()='mentee' and exists(select 1 from public.mentorship_students s where s.id=mentorship_student_plans.student_id and s.account_id=auth.uid() and s.active)
    );
  end if;
  if not exists (select 1 from pg_trigger where tgrelid='public.mentorship_student_plans'::regclass and tgname='mentorship_touch_updated_at') then
    create trigger mentorship_touch_updated_at before update on public.mentorship_student_plans for each row execute function public.mentorship_touch_updated_at();
  end if;
end $$;
commit;
