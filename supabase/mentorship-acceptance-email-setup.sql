-- Keeps a private, one-per-application delivery record to prevent accidental
-- duplicate acceptance emails. Only the server-side service role can access it.
begin;
create table if not exists public.mentorship_acceptance_emails (
  application_id uuid primary key references public.mentorship_applications(id) on delete cascade,
  status text not null check (status in ('pending', 'sent', 'failed', 'uncertain')),
  provider_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.mentorship_acceptance_emails enable row level security;
revoke all on public.mentorship_acceptance_emails from public, anon, authenticated;
grant all on public.mentorship_acceptance_emails to service_role;
commit;
