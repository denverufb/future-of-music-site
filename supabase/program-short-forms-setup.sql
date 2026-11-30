-- DJ Program short forms: run once in Supabase SQL Editor before publishing
-- the updated Administration Hub. Existing student, survey, assessment,
-- feedback and weekly evaluation records are not deleted or rewritten.
begin;

create table if not exists public.program_short_survey_questions (
  id uuid primary key default gen_random_uuid(),
  position integer not null unique check (position between 1 and 4),
  statement text not null check (length(trim(statement)) between 1 and 400),
  updated_at timestamptz not null default now()
);
insert into public.program_short_survey_questions(position,statement) values
  (1,'Can you use DJ equipment to make or mix music?'),
  (2,'Do you feel confident trying something new and sharing your ideas?'),
  (3,'Do you feel comfortable taking the lead or helping others?'),
  (4,'Can you communicate and work with others toward a goal?')
on conflict (position) do nothing;
alter table public.program_short_survey_questions enable row level security;
revoke all on public.program_short_survey_questions from anon, authenticated;
grant select, update on public.program_short_survey_questions to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='program_short_survey_questions' and policyname='short_survey_read') then
    create policy short_survey_read on public.program_short_survey_questions for select to authenticated using (public.program_has_access());
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='program_short_survey_questions' and policyname='short_survey_owner_update') then
    create policy short_survey_owner_update on public.program_short_survey_questions for update to authenticated using (public.program_is_owner()) with check (public.program_is_owner());
  end if;
end $$;
create or replace function public.program_short_question_stamp() returns trigger language plpgsql set search_path='' as $$
begin
  new.id:=old.id; new.position:=old.position; new.updated_at:=clock_timestamp(); return new;
end $$;
revoke all on function public.program_short_question_stamp() from public,anon,authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgrelid='public.program_short_survey_questions'::regclass and tgname='short_question_stamp') then
    create trigger short_question_stamp before update on public.program_short_survey_questions for each row execute function public.program_short_question_stamp();
  end if;
end $$;

-- Version 1 feedback is the existing five-choice form. Version 2 is the new
-- four-question Yes/No review. No student or submitter is recorded here.
alter table public.program_feedback add column if not exists form_version integer not null default 1;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='public.program_feedback'::regclass and conname='program_feedback_form_version_check') then
    alter table public.program_feedback add constraint program_feedback_form_version_check check (form_version in (1,2));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.program_feedback'::regclass and conname='program_feedback_v2_binary_check') then
    alter table public.program_feedback add constraint program_feedback_v2_binary_check check (form_version <> 2 or ratings <@ array[0,1]);
  end if;
end $$;

-- New answers carry their question wording as a snapshot. Legacy forms retain
-- their original validation and meaning; no previous records are converted.
create or replace function public.program_validate_assessment() returns trigger language plpgsql set search_path='' as $$
declare count_expected integer; max_rating integer; value jsonb; idx integer:=0; is_short boolean;
begin
  is_short:=coalesce(new.payload->>'form_version','1')='2';
  if is_short and new.kind not in ('pre','post','skills') then raise exception 'Unsupported short assessment'; end if;
  count_expected:=case when is_short then 4 when new.kind='skills' then 11 else 12 end;
  max_rating:=case when is_short then 1 when new.kind='dj_review' then 4 else 2 end;
  if jsonb_typeof(new.payload->'ratings') is distinct from 'array' or jsonb_typeof(new.payload->'examples') is distinct from 'array' then raise exception 'Ratings and examples are required'; end if;
  if jsonb_array_length(new.payload->'ratings')<>count_expected or jsonb_array_length(new.payload->'examples')<>count_expected then raise exception 'Incorrect assessment length'; end if;
  if is_short and (jsonb_typeof(new.payload->'questions') is distinct from 'array' or jsonb_array_length(new.payload->'questions')<>4) then raise exception 'Four question snapshots are required'; end if;
  for value in select * from jsonb_array_elements(new.payload->'ratings') loop
    if jsonb_typeof(value)<>'number' or value::text !~ '^[0-4]$' or (value::text)::int>max_rating then raise exception 'Invalid rating'; end if;
    if jsonb_typeof(new.payload->'examples'->idx) is distinct from 'string' or length(new.payload->'examples'->>idx)>1000 then raise exception 'Invalid observation'; end if;
    if is_short and (jsonb_typeof(new.payload->'questions'->idx) is distinct from 'string' or length(trim(new.payload->'questions'->>idx)) not between 1 and 400) then raise exception 'Invalid question'; end if;
    if not is_short and new.kind='dj_review' and (value::text)::int>0 and length(trim(new.payload->'examples'->>idx))=0 then raise exception 'Observed practices need examples'; end if;
    idx:=idx+1;
  end loop;
  if not is_short and new.kind='dj_review' and (coalesce(length(trim(new.payload->>'artist')),0)=0 or coalesce(length(trim(new.payload->>'reviewer')),0)=0) then raise exception 'Artist and reviewer required'; end if;
  if new.kind='skills' and coalesce(new.payload->>'phase','') not in ('pre','post') then raise exception 'Checklist timing required'; end if;
  return new;
end $$;

commit;
