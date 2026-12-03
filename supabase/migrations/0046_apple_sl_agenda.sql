-- ============================================================================
-- Studio Levant-backoffice — agenda "Studio Levant" in iCloud (migratie 0046)
-- ============================================================================
--
-- Wie zijn Apple Agenda koppelde (0040), krijgt in zijn iCloud een echte agenda
-- "Studio Levant". Het systeem zet daar zijn taken en afspraken in (en houdt ze bij), zodat
-- ze binnen een minuut op zijn iPhone, Mac en Watch staan. Wat hij in die agenda op zijn
-- iPhone wijzigt, toevoegt of verwijdert, haalt het systeem terug (lib/apple-agenda/sl-sync.ts).
--
--   apple_agenda_accounts.sl_aan         de agenda "Studio Levant" bijhouden (aan/uit)
--   apple_agenda_accounts.sl_agenda_url  adres van die agenda in iCloud (null = nog niet gemaakt)
--   apple_agenda_accounts.sl_gesynct_op  laatste keer bijgewerkt (ook: niet te vaak terughalen)
--   apple_agenda_accounts.sl_fout        laatste fout bij bijwerken (null = alles goed)
--   apple_sl_items                       per taak/afspraak: welk bestand in iCloud, met een
--                                        vingerafdruk van wat er is neergezet (hash) en de ETag
--                                        die iCloud teruggaf (zo zie je wat op de iPhone veranderde)
--
-- Net als 0040: RLS aan, geen policies, alleen de server (service-role).
-- Veilig om opnieuw uit te voeren.

alter table public.apple_agenda_accounts
  add column if not exists sl_aan boolean not null default true,
  add column if not exists sl_agenda_url text check (char_length(sl_agenda_url) <= 1000),
  add column if not exists sl_gesynct_op timestamptz,
  add column if not exists sl_fout text check (char_length(sl_fout) <= 300);

create table if not exists public.apple_sl_items (
  account_id uuid not null references public.apple_agenda_accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  soort text not null check (soort in ('taak', 'afspraak')),
  item_id uuid not null,
  bestand text not null check (char_length(bestand) between 1 and 280),
  uid text not null check (char_length(uid) between 1 and 500),
  hash text not null check (char_length(hash) <= 100),
  etag text check (char_length(etag) <= 300),
  bijgewerkt_op timestamptz not null default now(),
  primary key (account_id, soort, item_id),
  unique (account_id, bestand)
);

create index if not exists apple_sl_items_user_idx on public.apple_sl_items (user_id);

alter table public.apple_sl_items enable row level security;
revoke all on public.apple_sl_items from anon, authenticated;
grant all on public.apple_sl_items to service_role;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'apple_agenda_accounts.sl_agenda_url' as onderdeel,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'apple_agenda_accounts' and column_name = 'sl_agenda_url') then 'ok' else 'ontbreekt' end as status
union all
select 'apple_sl_items',
       case when to_regclass('public.apple_sl_items') is not null then 'ok' else 'ontbreekt' end
union all
select 'apple_sl_items: RLS aan',
       case when (select relrowsecurity from pg_class where oid = 'public.apple_sl_items'::regclass) then 'ok' else 'uit' end
union all
select 'app (authenticated) kan er niet bij',
       case when not has_table_privilege('authenticated', 'public.apple_sl_items', 'select') then 'ok' else 'open' end;
