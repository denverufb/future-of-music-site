-- Allow a meeting/track to have no guided questions while keeping all saved answers.
begin;
alter table public.mentorship_student_questions
  drop constraint if exists mentorship_student_questions_questions_check;
alter table public.mentorship_student_questions
  add constraint mentorship_student_questions_questions_check
  check (jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 0 and 25 and octet_length(questions::text) <= 20000);
commit;
