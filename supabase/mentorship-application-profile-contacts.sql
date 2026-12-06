-- Add optional contact fields for applicants who become mentees.
-- Existing student records, access policies and application records are unchanged.
begin;
alter table public.mentorship_students
  add column if not exists student_phone text not null default '' check (length(student_phone) <= 40),
  add column if not exists contact_email text not null default '' check (length(contact_email) <= 320);
commit;
