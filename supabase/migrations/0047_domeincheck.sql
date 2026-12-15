-- ============================================================================
-- Studio Levant-backoffice — domeincheck: melding als een bezet domein vrijkomt (migratie 0047)
-- ============================================================================
--
-- Op het dashboard (knop "Domeinen") zet je domeinen die nu bezet zijn. Elke 3 uur controleert
-- de server ze via RDAP (de opvolger van WHOIS; /api/cron/domeinen, aangeroepen door pg_cron,
-- zie UITVOEREN_0047.sql). Komt er één vrij, dan staat er op elke pagina een melding.
--
--   domeinen  domein            kleine letters, zonder http:// of www. (de app normaliseert)
--             status            onbekend | bezet | vrij
--             detail            bv. "in opheffing" (bezet, maar komt binnenkort vrij)
--             gecontroleerd_op  laatste geslaagde controle
--             vrij_sinds        wanneer de check hem voor het eerst vrij zag
--
-- RLS: teamleden lezen, toevoegen en verwijderen. De status schrijft alleen de server
-- (service-role, na de teamcheck of vanuit de cron): er is geen update-policy.
-- Veilig om opnieuw uit te voeren.

create table if not exists public.domeinen (
  id uuid primary key default gen_random_uuid(),
  domein text not null unique
    check (length(domein) between 3 and 253 and domein ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,63}$'),
  status text not null default 'onbekend' check (status in ('onbekend', 'bezet', 'vrij')),
  detail text check (detail is null or length(detail) <= 200),
  gecontroleerd_op timestamptz,
  vrij_sinds timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.domeinen enable row level security;

drop policy if exists "teamleden lezen domeinen" on public.domeinen;
create policy "teamleden lezen domeinen" on public.domeinen
  for select to authenticated
  using ((select public.is_teamlid()));

drop policy if exists "teamleden voegen domeinen toe" on public.domeinen;
create policy "teamleden voegen domeinen toe" on public.domeinen
  for insert to authenticated
  with check ((select public.is_teamlid()) and created_by = (select auth.uid()) and status = 'onbekend');

drop policy if exists "teamleden verwijderen domeinen" on public.domeinen;
create policy "teamleden verwijderen domeinen" on public.domeinen
  for delete to authenticated
  using ((select public.is_teamlid()));

revoke all on public.domeinen from anon;
revoke all on public.domeinen from authenticated;
grant select, insert, delete on public.domeinen to authenticated;
grant all on public.domeinen to service_role;

notify pgrst, 'reload schema';
