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

-- ============================================================================
-- Elke 3 uur controleren (pg_cron + pg_net, zoals de social-planner en de facturen)
-- ============================================================================
-- Vercel Hobby draait een cron maar 1× per dag. Daarom roept Supabase elke 3 uur (op :07)
-- GET <SITE_URL>/api/cron/domeinen aan, maar alleen als er domeinen in de lijst staan.
-- Het secret en het adres staan al in Vault (van UITVOEREN_0041_cron.sql). Ontbreken ze,
-- dan slaat dit blok de taak over (de nachtelijke cron controleert de domeinen dan 1× per dag).
-- Stoppen: select cron.unschedule('sl-domeinen');

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.sl_domeinen_nodig()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select exists (select 1 from domeinen);
$fn$;

revoke all on function public.sl_domeinen_nodig() from public;
revoke all on function public.sl_domeinen_nodig() from anon, authenticated;

do $$
begin
  if (select count(*) from vault.secrets where name in ('sl_cron_secret', 'sl_site_url')) <> 2 then
    raise notice 'CRON_SECRET/adres staan niet in Vault: voer eerst UITVOEREN_0041_cron.sql uit en daarna dit bestand opnieuw.';
    return;
  end if;
  perform cron.schedule(
    'sl-domeinen',
    '7 */3 * * *',
    $job$
      select net.http_get(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'sl_site_url') || '/api/cron/domeinen',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sl_cron_secret')
        ),
        timeout_milliseconds := 120000
      )
      where public.sl_domeinen_nodig();
    $job$
  );
end $$;

-- Controle: elke regel moet "ok" zijn.
select 'domeinen' as onderdeel,
       case when to_regclass('public.domeinen') is not null then 'ok' else 'ontbreekt' end as status
union all
select 'domeinen: RLS aan',
       case when (select relrowsecurity from pg_class where oid = 'public.domeinen'::regclass) then 'ok' else 'uit' end
union all
select 'domeinen: alleen teamleden',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'domeinen'
                  and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) not like '%is_teamlid()%') = 0 then 'ok' else 'open' end
union all
select 'taak elke 3 uur',
       case when exists (select 1 from cron.job where jobname = 'sl-domeinen' and active) then 'ok' else 'ontbreekt' end
union all
select 'app kan de controle niet aanroepen',
       case when not has_function_privilege('authenticated', 'public.sl_domeinen_nodig()', 'execute') then 'ok' else 'open' end;

-- Nakijken (status_code 200 en "ok":true):
--   select status, return_message, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'sl-domeinen')
--   order by start_time desc limit 5;
