-- ============================================================================
-- Studio Levant-backoffice — social: elke minuut de planner aanroepen
-- (bij migratie 0041; voer eerst UITVOEREN_0041.sql uit)
-- ============================================================================
--
-- Vercel Hobby kan een cron maar 1× per dag draaien; ingeplande posts moeten stipt op tijd.
-- Facebook-posts (tekst en foto's) plant het dashboard al bij Facebook zelf in; Instagram kan
-- dat via de API niet, die (en Facebook-reels) plaatst de planner. Daarom kijkt Supabase elke
-- minuut of er werk is (sl_social_planner_nodig(), alleen in de database, kost bijna niets) en
-- roept alleen dan GET <SITE_URL>/api/cron/social aan, met "Authorization: Bearer <CRON_SECRET>":
--   pg_cron  plant de taak ('* * * * *');
--   pg_net   doet het HTTP-verzoek (asynchroon, de database wacht er niet op);
--   Vault    bewaart het CRON_SECRET en het adres versleuteld (niet leesbaar voor de app:
--            vault.decrypted_secrets is alleen voor postgres/service-role).
--
-- DE EERSTE KEER vervang je hieronder twee waarden (in het blok "Instellen"):
--   PLAATS_HIER_JE_CRON_SECRET   precies dezelfde waarde als CRON_SECRET in Vercel
--   https://JOUW-DOMEIN          het publieke adres, zonder / aan het eind
--                                (bv. https://sl-dashboard-delta.vercel.app)
-- Zet het ingevulde bestand NIET terug in git.
-- Staan het secret en het adres al in Vault (eerder uitgevoerd)? Dan mag je de placeholders
-- laten staan: de bestaande waarden blijven dan gewoon bewaard. Vereist migratie 0045.
--
-- Veilig om opnieuw uit te voeren: bestaande geheimen worden bijgewerkt en de taak met
-- dezelfde naam vervangen. Later een ander secret of adres? Pas de waarden aan en voer het
-- opnieuw uit. Stoppen: select cron.unschedule('sl-social-planner');

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- Instellen (vervang de twee waarden; de placeholder = bestaande waarde houden) ----------
do $$
declare
  v_secret text := 'PLAATS_HIER_JE_CRON_SECRET';
  v_site text := 'https://JOUW-DOMEIN';
  v_id uuid;
begin
  -- Let op: vervang alleen de waarden hierboven, niet de vergelijkingen hieronder.
  select id into v_id from vault.secrets where name = 'sl_cron_secret';
  if v_secret = 'PLAATS_HIER_JE_CRON_SECRET' then
    if v_id is null then
      raise exception 'Vul eerst je CRON_SECRET in (min. 16 tekens), zie de uitleg bovenaan.';
    end if; -- anders: het secret in Vault blijft zoals het is
  elsif length(v_secret) < 16 then
    raise exception 'Het CRON_SECRET is te kort (min. 16 tekens).';
  elsif v_id is null then
    perform vault.create_secret(v_secret, 'sl_cron_secret', 'CRON_SECRET voor /api/cron/social (pg_cron)');
  else
    perform vault.update_secret(v_id, v_secret, 'sl_cron_secret', 'CRON_SECRET voor /api/cron/social (pg_cron)');
  end if;

  select id into v_id from vault.secrets where name = 'sl_site_url';
  if v_site like '%JOUW-DOMEIN%' then
    if v_id is null then
      raise exception 'Vul eerst het adres van de backoffice in (https://…, zonder / aan het eind).';
    end if; -- anders: het adres in Vault blijft zoals het is
  elsif v_site !~ '^https://[^/]+$' then
    raise exception 'Het adres moet https://… zijn, zonder / aan het eind.';
  elsif v_id is null then
    perform vault.create_secret(v_site, 'sl_site_url', 'Adres van de backoffice (pg_cron)');
  else
    perform vault.update_secret(v_id, v_site, 'sl_site_url', 'Adres van de backoffice (pg_cron)');
  end if;
end $$;

-- ---------- Is er werk? ----------
-- Alleen in de database, dus elke minuut kijken kost bijna niets. Alleen als hier true uitkomt,
-- wordt het dashboard aangeroepen. Dezelfde regels als lib/social/plaatsen.ts en sync.ts:
--   1. een ingeplande post die aan de beurt is (hooguit 10 s vooruit), met een kanaal dat nog
--      geplaatst moet worden en geen herkansing die nog wacht;
--   2. een bij Facebook ingeplande post waarvan het tijdstip voorbij is (bevestigen);
--   3. een reel die binnen 16 minuten moet: de container vooraf aanmaken;
--   4. een post die al >15 minuten op 'bezig' staat (onderbroken run opruimen);
--   5. een account dat >6 uur niet gesynchroniseerd is (posts, cijfers, tokencontrole).
-- Alleen voor de database zelf (pg_cron draait als postgres); de app kan hem niet aanroepen.
create or replace function public.sl_social_planner_nodig()
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select
    exists (
      select 1 from social_posts p join social_post_kanalen k on k.post_id = p.id
      where p.status = 'ingepland'
        and p.gepland_op <= now() + interval '10 seconds'
        and k.status in ('ingepland', 'concept')
        and (k.volgende_poging_op is null or k.volgende_poging_op <= now() + interval '10 seconds')
    )
    or exists (
      select 1 from social_posts p join social_post_kanalen k on k.post_id = p.id
      where k.meta_gepland_id is not null and k.status = 'ingepland' and p.gepland_op <= now()
    )
    or exists (
      select 1 from social_posts p join social_post_kanalen k on k.post_id = p.id
      where p.status = 'ingepland' and p.soort = 'reel'
        and p.gepland_op > now() and p.gepland_op <= now() + interval '16 minutes'
        and k.container_id is null and k.status in ('ingepland', 'concept')
    )
    or exists (
      select 1 from social_posts where status = 'bezig' and gewijzigd_op < now() - interval '15 minutes'
    )
    or exists (
      select 1 from social_accounts
      where actief and (laatst_gesynct_op is null or laatst_gesynct_op < now() - interval '6 hours')
    );
$fn$;

revoke all on function public.sl_social_planner_nodig() from public;
revoke all on function public.sl_social_planner_nodig() from anon, authenticated;

-- ---------- De taak ----------
-- Met dezelfde naam opnieuw plannen vervangt de bestaande taak. Elke minuut, maar het
-- HTTP-verzoek gaat alleen weg als sl_social_planner_nodig() true geeft. timeout_milliseconds
-- ruim (de route mag 300 s duren); pg_net wacht asynchroon, er blijft niets hangen.
select cron.schedule(
  'sl-social-planner',
  '* * * * *',
  $job$
    select net.http_get(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'sl_site_url') || '/api/cron/social',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sl_cron_secret')
      ),
      timeout_milliseconds := 290000
    )
    where public.sl_social_planner_nodig();
  $job$
);

-- Oude pg_net-antwoorden en cron-logs niet eindeloos bewaren (één keer per nacht opruimen).
select cron.schedule(
  'sl-social-planner-opruimen',
  '17 3 * * *',
  $job$
    delete from cron.job_run_details where end_time < now() - interval '7 days';
  $job$
);

-- Controle: elke regel moet "ok" zijn.
select 'pg_cron aan' as onderdeel,
       case when exists (select 1 from pg_extension where extname = 'pg_cron') then 'ok' else 'ontbreekt' end as status
union all
select 'pg_net aan',
       case when exists (select 1 from pg_extension where extname = 'pg_net') then 'ok' else 'ontbreekt' end
union all
select 'geheimen in Vault',
       case when (select count(*) from vault.secrets where name in ('sl_cron_secret', 'sl_site_url')) = 2 then 'ok' else 'ontbreekt' end
union all
select 'taak elke minuut',
       case when exists (select 1 from cron.job where jobname = 'sl-social-planner' and schedule = '* * * * *' and active) then 'ok' else 'ontbreekt' end
union all
select 'alleen als er werk is',
       case when exists (select 1 from cron.job where jobname = 'sl-social-planner' and command like '%sl_social_planner_nodig()%') then 'ok' else 'ontbreekt' end
union all
select 'app kan de controle niet aanroepen',
       case when not has_function_privilege('authenticated', 'public.sl_social_planner_nodig()', 'execute')
             and not has_function_privilege('anon', 'public.sl_social_planner_nodig()', 'execute') then 'ok' else 'open' end;

-- Nu werk? select public.sl_social_planner_nodig();
-- Nakijken of het werkt (status_code 200 en "ok":true; alleen runs waarin er werk was):
--   select id, status_code, left(content::text, 200) as antwoord, created
--   from net._http_response order by created desc limit 5;
--   select status, return_message, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'sl-social-planner')
--   order by start_time desc limit 5;
