begin;

create table if not exists public.program_showcases (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  event_date date not null,
  site_id uuid references public.program_sites(id),
  source_url text not null default '' check (length(source_url) <= 2000 and (source_url = '' or source_url ~ '^https://')),
  segments jsonb not null default '[]'::jsonb check (jsonb_typeof(segments) = 'array' and octet_length(segments::text) <= 153600),
  archived boolean not null default false,
  source_key text unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.program_showcases enable row level security;
revoke all on public.program_showcases from public, anon, authenticated;
grant select, insert, update on public.program_showcases to authenticated;
drop policy if exists showcase_read on public.program_showcases;
create policy showcase_read on public.program_showcases for select to authenticated using (public.program_has_access());
drop policy if exists showcase_insert on public.program_showcases;
create policy showcase_insert on public.program_showcases for insert to authenticated with check (public.program_has_access() and created_by = auth.uid());
drop policy if exists showcase_update on public.program_showcases;
create policy showcase_update on public.program_showcases for update to authenticated using (public.program_has_access()) with check (public.program_has_access());

create or replace function public.program_showcase_before_update() returns trigger language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at; new.source_key := old.source_key;
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists program_showcase_touch on public.program_showcases;
create trigger program_showcase_touch before update on public.program_showcases for each row execute function public.program_showcase_before_update();
commit;
