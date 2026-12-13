-- Keep staff feedback anonymous while distinguishing the DJ teacher from Coach Jeremiah.
begin;
alter table public.program_feedback
  add column if not exists target text not null default 'dj_teacher';
alter table public.program_feedback
  drop constraint if exists program_feedback_target_check;
alter table public.program_feedback
  add constraint program_feedback_target_check check (target in ('dj_teacher', 'coach_jeremiah'));
commit;
