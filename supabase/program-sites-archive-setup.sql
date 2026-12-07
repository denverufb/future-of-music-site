-- Preserve existing program sites and their linked records when a site is archived.
-- Existing owner-only program_sites write policies continue to apply.
begin;
alter table public.program_sites
  add column if not exists active boolean not null default true;
commit;
