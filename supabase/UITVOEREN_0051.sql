-- ============================================================================
-- Studio Levant-backoffice — Wachtwoorden veilig delen (migratie 0051)
-- ============================================================================
--
-- Module Delen (/delen): het team deelt inloggegevens (bv. een WordPress-login) met een klant
-- via een openbare link (/veilig/<token>#<sleutel>) plus een losse code. Na één keer openen
-- zijn de gegevens weg.
--
-- Versleuteld in de browser van het teamlid (lib/delen/sleutel.ts), vóór er iets naar de
-- server gaat. De server en deze database zien NOOIT de inloggegevens, de sleutel uit de link
-- (die staat achter de # en wordt door browsers niet meegestuurd) of de code:
--   deel_links     de link: naam (alleen voor het team), status, geldigheid, foute pogingen en
--                  alleen de SHA-256 van het token uit de link.
--   deel_geheimen  de versleutelde inhoud (AES-256-GCM), salt en iv, en de SHA-256 van de
--                  "toegang" (afgeleid uit sleutel + code). Bestaat alleen zolang de link open
--                  is: elke statuswissel (geopend, verlopen, ingetrokken, geblokkeerd)
--                  verwijdert de rij, in dezelfde transactie.
--
-- Openen gaat via deel_openen(): in één transactie (met rijslot) de toegang vergelijken, een
-- foute poging tellen (na 5 geblokkeerd en weg) of bij de juiste toegang de versleutelde inhoud
-- teruggeven en de rij verwijderen. Zo kan een link nooit twee keer worden geopend, ook niet
-- door twee verzoeken tegelijk.
--
-- Toegang: RLS aan, GEEN policies en geen rechten voor anon/authenticated. Alleen de server.
-- Bewust NIET in de back-up (lib/backup/formaat-kern.ts, NIET_EXPORTEREN): een teruggezette
-- back-up mag een geopende link nooit weer tot leven wekken.
-- Veilig om opnieuw uit te voeren.

create table if not exists public.deel_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  naam text not null check (char_length(naam) between 1 and 120),
  status text not null default 'open' check (status in ('open', 'geopend', 'verlopen', 'ingetrokken', 'geblokkeerd')),
  pogingen smallint not null default 0 check (pogingen between 0 and 5),
  verloopt_op timestamptz not null,
  geopend_op timestamptz,
  gesloten_op timestamptz,
  aangemaakt_door uuid references auth.users (id) on delete set null,
  aangemaakt_op timestamptz not null default now(),
  constraint deel_links_geldigheid check (verloopt_op > aangemaakt_op and verloopt_op <= aangemaakt_op + interval '31 days'),
  constraint deel_links_gesloten check ((status = 'open') = (gesloten_op is null)),
  constraint deel_links_geopend check ((status = 'geopend') = (geopend_op is not null))
);

create index if not exists deel_links_lijst_idx on public.deel_links (aangemaakt_op desc);
create index if not exists deel_links_open_idx on public.deel_links (verloopt_op) where status = 'open';

create table if not exists public.deel_geheimen (
  link_id uuid primary key references public.deel_links (id) on delete cascade,
  versie smallint not null check (versie = 1),
  iteraties integer not null check (iteraties between 100000 and 5000000),
  salt text not null check (salt ~ '^[A-Za-z0-9_-]{22}$'),
  iv text not null check (iv ~ '^[A-Za-z0-9_-]{16}$'),
  data text not null check (char_length(data) between 24 and 60000 and data ~ '^[A-Za-z0-9_-]+$'),
  toegang_hash text not null check (toegang_hash ~ '^[0-9a-f]{64}$')
);

-- ---------- bewaking (ook tegen de service-role) ----------
create or replace function public.deel_links_bewaken()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.token_hash is distinct from old.token_hash or new.verloopt_op is distinct from old.verloopt_op
     or new.aangemaakt_op is distinct from old.aangemaakt_op
     or (new.aangemaakt_door is distinct from old.aangemaakt_door and new.aangemaakt_door is not null) then
    raise exception 'Een deellink ligt vast; maak een nieuwe.' using errcode = '42501';
  end if;
  if old.status <> 'open' and (to_jsonb(new) - 'aangemaakt_door' - 'naam') is distinct from (to_jsonb(old) - 'aangemaakt_door' - 'naam') then
    raise exception 'Een gesloten deellink gaat niet meer open.' using errcode = '42501';
  end if;
  if new.pogingen < old.pogingen then
    raise exception 'Foute pogingen tellen alleen op.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists deel_links_bewaken on public.deel_links;
create trigger deel_links_bewaken
  before update on public.deel_links
  for each row execute function public.deel_links_bewaken();

-- Gesloten = de versleutelde inhoud weg, in dezelfde transactie.
create or replace function public.deel_links_sluiten()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'open' then
    delete from public.deel_geheimen where link_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists deel_links_sluiten on public.deel_links;
create trigger deel_links_sluiten
  after update of status on public.deel_links
  for each row execute function public.deel_links_sluiten();

create or replace function public.deel_geheimen_bewaken()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.deel_links l where l.id = new.link_id and l.status = 'open' and l.verloopt_op > now()) then
      raise exception 'Deze deellink is niet (meer) open.' using errcode = '42501';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    -- Alleen met het sluiten of verwijderen van de link zelf (dan is hij niet meer open).
    if exists (select 1 from public.deel_links l where l.id = old.link_id and l.status = 'open') then
      raise exception 'Sluit de deellink in plaats van de inhoud los te verwijderen.' using errcode = '42501';
    end if;
    return old;
  end if;
  raise exception 'Versleutelde inhoud is niet te wijzigen.' using errcode = '42501';
end;
$$;

drop trigger if exists deel_geheimen_bewaken on public.deel_geheimen;
create trigger deel_geheimen_bewaken
  before insert or update or delete on public.deel_geheimen
  for each row execute function public.deel_geheimen_bewaken();

-- ---------- openen (de openbare pagina, via de server) ----------
create or replace function public.deel_openen(p_token_hash text, p_toegang_hash text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  l public.deel_links;
  g public.deel_geheimen;
begin
  select * into l from public.deel_links where token_hash = p_token_hash for update;
  if not found then
    return jsonb_build_object('uitkomst', 'onbekend');
  end if;
  if l.status = 'open' and l.verloopt_op <= now() then
    update public.deel_links set status = 'verlopen', gesloten_op = now() where id = l.id;
    return jsonb_build_object('uitkomst', 'verlopen');
  end if;
  if l.status <> 'open' then
    return jsonb_build_object('uitkomst', l.status);
  end if;
  select * into g from public.deel_geheimen where link_id = l.id;
  if not found then
    update public.deel_links set status = 'geblokkeerd', gesloten_op = now() where id = l.id;
    return jsonb_build_object('uitkomst', 'geblokkeerd');
  end if;
  if g.toegang_hash is distinct from p_toegang_hash then
    if l.pogingen + 1 >= 5 then
      update public.deel_links set pogingen = l.pogingen + 1, status = 'geblokkeerd', gesloten_op = now() where id = l.id;
      return jsonb_build_object('uitkomst', 'geblokkeerd');
    end if;
    update public.deel_links set pogingen = l.pogingen + 1 where id = l.id;
    return jsonb_build_object('uitkomst', 'fout', 'over', 5 - l.pogingen - 1);
  end if;
  update public.deel_links set status = 'geopend', geopend_op = now(), gesloten_op = now() where id = l.id;
  return jsonb_build_object('uitkomst', 'goed', 'iv', g.iv, 'data', g.data);
end;
$$;

-- Verlopen links sluiten (en zo hun inhoud wissen); gesloten links na 90 dagen uit het overzicht.
create or replace function public.deel_opruimen()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  n integer;
begin
  update public.deel_links set status = 'verlopen', gesloten_op = now() where status = 'open' and verloopt_op <= now();
  get diagnostics n = row_count;
  delete from public.deel_links where status <> 'open' and gesloten_op < now() - interval '90 days';
  return n;
end;
$$;

revoke execute on function public.deel_links_bewaken() from public, anon, authenticated;
revoke execute on function public.deel_links_sluiten() from public, anon, authenticated;
revoke execute on function public.deel_geheimen_bewaken() from public, anon, authenticated;
revoke execute on function public.deel_openen(text, text) from public, anon, authenticated;
revoke execute on function public.deel_opruimen() from public, anon, authenticated;
grant execute on function public.deel_openen(text, text) to service_role;
grant execute on function public.deel_opruimen() to service_role;

-- ---------- toegang ----------
alter table public.deel_links enable row level security;
alter table public.deel_geheimen enable row level security;
revoke all on public.deel_links from anon, authenticated;
revoke all on public.deel_geheimen from anon, authenticated;
revoke truncate on public.deel_links from service_role;
revoke update, truncate on public.deel_geheimen from service_role;
grant select, insert, update, delete on public.deel_links to service_role;
grant select, insert, delete on public.deel_geheimen to service_role;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'tabellen (2)' as onderdeel,
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
                  and relname in ('deel_links', 'deel_geheimen')) = 2 then 'ok' else 'ontbreekt' end as status
union all
select 'RLS aan',
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
                  and relname in ('deel_links', 'deel_geheimen')) = 2 then 'ok' else 'uit' end
union all
select 'alleen de server heeft toegang',
       case when not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('deel_links', 'deel_geheimen'))
             and not exists (
               select 1 from unnest(array['deel_links', 'deel_geheimen']) t,
                             unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p
               where has_table_privilege(r, 'public.' || t, p))
             and not has_function_privilege('anon', 'public.deel_openen(text, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.deel_openen(text, text)', 'execute') then 'ok' else 'open' end
union all
select 'eenmalig openen bewaakt',
       case when (select count(*) from pg_trigger where tgname in ('deel_links_bewaken', 'deel_links_sluiten', 'deel_geheimen_bewaken')) = 3 then 'ok' else 'ontbreekt' end;
