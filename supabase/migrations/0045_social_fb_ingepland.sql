-- 0045: Facebook-posts bij Meta zelf inplannen (published=false + scheduled_publish_time),
-- zodat ze precies op tijd online staan, ook als de planner (pg_cron) stilligt.
--   meta_gepland_id       het id van de ingeplande post bij Facebook (null = niet bij Meta
--                         ingepland; dan plaatst de planner hem zelf)
--   meta_gepland_sleutel  vingerafdruk van wat er is ingepland (caption, bestanden, tijdstip);
--                         verandert die, dan wordt de post bij Meta opnieuw ingepland
-- Idempotent: opnieuw uitvoeren kan zonder schade.

alter table public.social_post_kanalen
  add column if not exists meta_gepland_id text,
  add column if not exists meta_gepland_sleutel text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'social_post_kanalen_meta_gepland_lengte' and conrelid = 'public.social_post_kanalen'::regclass
  ) then
    alter table public.social_post_kanalen add constraint social_post_kanalen_meta_gepland_lengte
      check (char_length(meta_gepland_id) <= 100 and char_length(meta_gepland_sleutel) <= 100);
  end if;
end $$;

create index if not exists social_post_kanalen_meta_gepland_idx
  on public.social_post_kanalen (post_id) where meta_gepland_id is not null;

-- Controle: elke regel moet 'ok' zijn.
select 'social_post_kanalen.meta_gepland_id' as controle,
       case when exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'social_post_kanalen' and column_name = 'meta_gepland_id'
       ) then 'ok' else 'ontbreekt' end as uitkomst
union all
select 'social_post_kanalen.meta_gepland_sleutel',
       case when exists (
         select 1 from information_schema.columns
         where table_schema = 'public' and table_name = 'social_post_kanalen' and column_name = 'meta_gepland_sleutel'
       ) then 'ok' else 'ontbreekt' end
union all
select 'max. 100 tekens',
       case when exists (select 1 from pg_constraint where conname = 'social_post_kanalen_meta_gepland_lengte') then 'ok' else 'ontbreekt' end
union all
select 'app (authenticated) kan er nog steeds niet bij',
       case when not has_table_privilege('authenticated', 'public.social_post_kanalen', 'select') then 'ok' else 'open' end;
