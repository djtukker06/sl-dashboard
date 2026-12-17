-- ============================================================================
-- Studio Levant-backoffice — terugkerende facturen om 9:00 Nederlandse tijd
-- (voer eerst UITVOEREN_0041_cron.sql uit: die zet het CRON_SECRET en het adres in Vault)
-- ============================================================================
--
-- Vercel Hobby draait een cron maar 1× per dag en niet stipt, en rekent in UTC (9:00 is in de
-- winter 08:00 UTC, in de zomer 07:00 UTC). Daarom kijkt Supabase elk kwartier of er een
-- terugkerende factuur aan de beurt is (sl_facturen_nodig(), alleen in de database, kost bijna
-- niets) en roept alleen dan GET <SITE_URL>/api/cron/facturen aan. Om 9:00 precies gaat hij dus
-- weg; mislukt er iets, dan probeert hij het een uur later opnieuw (dezelfde dag).
--
-- Niets invullen: het secret en het adres staan al in Vault (van UITVOEREN_0041_cron.sql).
-- Veilig om opnieuw uit te voeren. Stoppen: select cron.unschedule('sl-facturen');

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if (select count(*) from vault.secrets where name in ('sl_cron_secret', 'sl_site_url')) <> 2 then
    raise exception 'Voer eerst UITVOEREN_0041_cron.sql uit (CRON_SECRET en adres in Vault).';
  end if;
end $$;

-- ---------- Is er werk? ----------
-- Dezelfde regel als lib/invoice/terugkerend.ts (verwerkTerugkerend) en isVerstuurTijd():
--   het is 9:00 of later in Nederland, en een actieve terugkerende factuur staat op vandaag of
--   eerder, en hij is het afgelopen uur niet al geprobeerd (na een fout: elk uur opnieuw).
-- Alleen voor de database zelf (pg_cron draait als postgres); de app kan hem niet aanroepen.
create or replace function public.sl_facturen_nodig()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select extract(hour from now() at time zone 'Europe/Amsterdam') >= 9
    and exists (
      select 1 from terugkerende_facturen
      where actief
        and volgende_datum <= (now() at time zone 'Europe/Amsterdam')::date
        and (laatst_uitgevoerd_op is null or laatst_uitgevoerd_op < now() - interval '1 hour')
    );
$fn$;

revoke all on function public.sl_facturen_nodig() from public;
revoke all on function public.sl_facturen_nodig() from anon, authenticated;

-- ---------- De taak ----------
-- Elk kwartier (:00, :15, :30, :45), maar het HTTP-verzoek gaat alleen weg als
-- sl_facturen_nodig() true geeft. Met dezelfde naam opnieuw plannen vervangt de taak.
select cron.schedule(
  'sl-facturen',
  '*/15 * * * *',
  $job$
    select net.http_get(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'sl_site_url') || '/api/cron/facturen',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sl_cron_secret')
      ),
      timeout_milliseconds := 290000
    )
    where public.sl_facturen_nodig();
  $job$
);

-- Controle: elke regel moet "ok" zijn.
select 'geheimen in Vault' as onderdeel,
       case when (select count(*) from vault.secrets where name in ('sl_cron_secret', 'sl_site_url')) = 2 then 'ok' else 'ontbreekt' end as status
union all
select 'taak elk kwartier',
       case when exists (select 1 from cron.job where jobname = 'sl-facturen' and schedule = '*/15 * * * *' and active) then 'ok' else 'ontbreekt' end
union all
select 'alleen als er werk is',
       case when exists (select 1 from cron.job where jobname = 'sl-facturen' and command like '%sl_facturen_nodig()%') then 'ok' else 'ontbreekt' end
union all
select 'app kan de controle niet aanroepen',
       case when not has_function_privilege('authenticated', 'public.sl_facturen_nodig()', 'execute')
             and not has_function_privilege('anon', 'public.sl_facturen_nodig()', 'execute') then 'ok' else 'open' end;

-- Nu werk? select public.sl_facturen_nodig();
-- Nakijken (status_code 200 en "ok":true):
--   select status, return_message, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'sl-facturen')
--   order by start_time desc limit 5;
