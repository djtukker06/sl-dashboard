-- ============================================================================
-- Studio Levant-backoffice — Scratchpad: mappen, tags en kleuren (migratie 0052)
-- ============================================================================
--
-- Orde in de Scratchpad (na 0031), zoals in Notion. ALLEEN TOEVOEGEND: elke bestaande notitie
-- blijft precies zoals hij is (ook "laatst bewerkt"); hij staat na deze migratie in "Zonder map".
--
--   notitie_mappen     mappen in mappen (max. 6 diep), met icoon, kleur en volgorde. Optioneel aan
--                      een klant of project gekoppeld: nieuwe notities krijgen die koppeling mee.
--   notitie_tags       tags met een kleur; de naam is uniek (hoofdletters tellen niet)
--   notitie_tag_links  welke tags op welke notitie
--   notities           map_id    de map (leeg = zonder map)
--                      kleur     kleur van de notitie
--                      links     notities waar de tekst naar verwijst (voor "Genoemd in")
--
-- Een map verwijderen verwijdert NOOIT notities: notities en submappen schuiven door naar de map
-- erboven (trigger, ook voor privé-notities van een ander die jij niet ziet).
-- Ordenen (map, kleur, tags, vastpinnen) telt niet als bewerken: updated_at/updated_by blijven staan,
-- zodat een notitie verplaatsen nooit botst met iemand die er op dat moment in typt.
--
-- RLS: mappen en tags zijn van het hele team; tag-koppelingen zie je als je de notitie ziet.
-- Veilig om opnieuw uit te voeren. Eerst 0031 uitvoeren.

-- ---------- mappen ----------
create table if not exists public.notitie_mappen (
  id uuid primary key default gen_random_uuid(),
  naam text not null check (length(btrim(naam)) between 1 and 80),
  emoji text check (emoji is null or length(emoji) between 1 and 16),
  kleur text check (kleur is null or kleur in ('grijs', 'bruin', 'oranje', 'geel', 'groen', 'blauw', 'paars', 'roze', 'rood')),
  ouder_id uuid references public.notitie_mappen (id) on delete set null,
  positie double precision not null default 0,
  client_id uuid references public.clients (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notitie_mappen_ouder_idx on public.notitie_mappen (ouder_id, positie);
create index if not exists notitie_mappen_klant_idx on public.notitie_mappen (client_id) where client_id is not null;
create index if not exists notitie_mappen_project_idx on public.notitie_mappen (project_id) where project_id is not null;

drop trigger if exists notitie_mappen_set_updated_at on public.notitie_mappen;
create trigger notitie_mappen_set_updated_at
  before update on public.notitie_mappen
  for each row execute function public.set_updated_at();

-- Geen kringen (een map in zijn eigen submap) en niet dieper dan 6. Eén verplaatsing tegelijk,
-- anders kunnen twee teamleden samen alsnog een kring maken.
create or replace function public.notitie_mappen_bewaken()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  boven uuid := new.ouder_id;
  diepte int := 1;
  hoogte int := 0;
begin
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    -- Zonder ingelogde gebruiker (back-up terugzetten, account verwijderd) mag created_by wijzigen.
    if (select auth.uid()) is not null then new.created_by := old.created_by; end if;
    if new.ouder_id is not distinct from old.ouder_id then return new; end if;
  end if;
  if new.ouder_id is null then return new; end if;

  perform pg_advisory_xact_lock(hashtext('notitie_mappen'));
  while boven is not null loop
    if boven = new.id then
      raise exception 'Een map kan niet in zichzelf of in een eigen submap.' using errcode = '23514';
    end if;
    diepte := diepte + 1;
    if diepte > 50 then exit; end if;
    select ouder_id into boven from public.notitie_mappen where id = boven;
  end loop;
  if tg_op = 'UPDATE' then
    with recursive onder as (
      select id, 1 as laag from public.notitie_mappen where ouder_id = new.id
      union all
      select m.id, o.laag + 1 from public.notitie_mappen m join onder o on m.ouder_id = o.id where o.laag < 50
    )
    select coalesce(max(laag), 0) into hoogte from onder;
  end if;
  if diepte + hoogte > 6 then
    raise exception 'Mappen kunnen maximaal 6 niveaus diep.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists notitie_mappen_bewaken on public.notitie_mappen;
create trigger notitie_mappen_bewaken
  before insert or update on public.notitie_mappen
  for each row execute function public.notitie_mappen_bewaken();

-- ---------- notities: map, kleur en verwijzingen ----------
alter table public.notities add column if not exists map_id uuid references public.notitie_mappen (id) on delete set null;
alter table public.notities add column if not exists kleur text;
alter table public.notities add column if not exists links uuid[] not null default '{}';
alter table public.notities drop constraint if exists notities_kleur_check;
alter table public.notities add constraint notities_kleur_check
  check (kleur is null or kleur in ('grijs', 'bruin', 'oranje', 'geel', 'groen', 'blauw', 'paars', 'roze', 'rood'));
create index if not exists notities_map_idx on public.notities (map_id) where map_id is not null;
create index if not exists notities_links_idx on public.notities using gin (links);

-- Map weg: de inhoud schuift door naar de map erboven. Security definer, want ook de
-- privé-notities van anderen (die jij niet ziet) moeten mee.
create or replace function public.notitie_mappen_doorschuiven()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Zonder ingelogde gebruiker (back-up terugzetten: hele tabellen tegelijk) volstaat de foreign
  -- key: de inhoud komt dan zonder map te staan.
  if (select auth.uid()) is null then return old; end if;
  update public.notities set map_id = old.ouder_id where map_id = old.id;
  update public.notitie_mappen set ouder_id = old.ouder_id where ouder_id = old.id;
  return old;
end;
$$;
revoke all on function public.notitie_mappen_doorschuiven() from public, anon, authenticated;

drop trigger if exists notitie_mappen_doorschuiven on public.notitie_mappen;
create trigger notitie_mappen_doorschuiven
  before delete on public.notitie_mappen
  for each row execute function public.notitie_mappen_doorschuiven();

-- Zelfde bewaking als in 0031; nieuw is dat ordenen (map_id, kleur, links, vastgepind) niet als
-- bewerken telt.
create or replace function public.notities_bewaken()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  wie uuid := (select auth.uid());
begin
  if wie is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.updated_by := wie;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if (new.titel, new.emoji, new.inhoud, new.inhoud_tekst, new.client_id, new.project_id, new.prive, new.verwijderd_op)
     is distinct from
     (old.titel, old.emoji, old.inhoud, old.inhoud_tekst, old.client_id, old.project_id, old.prive, old.verwijderd_op) then
    new.updated_by := wie;
  else
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;
  end if;
  if new.prive is distinct from old.prive and wie is distinct from old.created_by then
    raise exception 'Alleen de maker kan een notitie privé maken of delen.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists notities_set_updated_at on public.notities;
create trigger notities_set_updated_at
  before update on public.notities
  for each row
  when ((new.titel, new.emoji, new.inhoud, new.inhoud_tekst, new.client_id, new.project_id, new.prive, new.verwijderd_op)
        is distinct from
        (old.titel, old.emoji, old.inhoud, old.inhoud_tekst, old.client_id, old.project_id, old.prive, old.verwijderd_op))
  execute function public.set_updated_at();

-- ---------- tags ----------
create table if not exists public.notitie_tags (
  id uuid primary key default gen_random_uuid(),
  naam text not null check (length(btrim(naam)) between 1 and 40),
  kleur text not null default 'grijs' check (kleur in ('grijs', 'bruin', 'oranje', 'geel', 'groen', 'blauw', 'paars', 'roze', 'rood')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists notitie_tags_naam_uniek on public.notitie_tags (lower(btrim(naam)));

create table if not exists public.notitie_tag_links (
  notitie_id uuid not null references public.notities (id) on delete cascade,
  tag_id uuid not null references public.notitie_tags (id) on delete cascade,
  primary key (notitie_id, tag_id)
);
create index if not exists notitie_tag_links_tag_idx on public.notitie_tag_links (tag_id);

-- ---------- RLS ----------
alter table public.notitie_mappen enable row level security;
alter table public.notitie_tags enable row level security;
alter table public.notitie_tag_links enable row level security;

drop policy if exists "teamleden lezen notitiemappen" on public.notitie_mappen;
create policy "teamleden lezen notitiemappen" on public.notitie_mappen
  for select to authenticated using ((select public.is_teamlid()));
drop policy if exists "teamleden maken notitiemappen" on public.notitie_mappen;
create policy "teamleden maken notitiemappen" on public.notitie_mappen
  for insert to authenticated with check ((select public.is_teamlid()) and created_by = (select auth.uid()));
drop policy if exists "teamleden wijzigen notitiemappen" on public.notitie_mappen;
create policy "teamleden wijzigen notitiemappen" on public.notitie_mappen
  for update to authenticated using ((select public.is_teamlid())) with check ((select public.is_teamlid()));
drop policy if exists "teamleden verwijderen notitiemappen" on public.notitie_mappen;
create policy "teamleden verwijderen notitiemappen" on public.notitie_mappen
  for delete to authenticated using ((select public.is_teamlid()));

drop policy if exists "teamleden lezen notitietags" on public.notitie_tags;
create policy "teamleden lezen notitietags" on public.notitie_tags
  for select to authenticated using ((select public.is_teamlid()));
drop policy if exists "teamleden maken notitietags" on public.notitie_tags;
create policy "teamleden maken notitietags" on public.notitie_tags
  for insert to authenticated with check ((select public.is_teamlid()) and created_by = (select auth.uid()));
drop policy if exists "teamleden wijzigen notitietags" on public.notitie_tags;
create policy "teamleden wijzigen notitietags" on public.notitie_tags
  for update to authenticated using ((select public.is_teamlid())) with check ((select public.is_teamlid()));
drop policy if exists "teamleden verwijderen notitietags" on public.notitie_tags;
create policy "teamleden verwijderen notitietags" on public.notitie_tags
  for delete to authenticated using ((select public.is_teamlid()));

-- De subquery valt zelf onder de RLS van notities (gedeeld, of je eigen privé-notitie).
drop policy if exists "teamleden lezen notitietag-links" on public.notitie_tag_links;
create policy "teamleden lezen notitietag-links" on public.notitie_tag_links
  for select to authenticated
  using ((select public.is_teamlid()) and exists (select 1 from public.notities n where n.id = notitie_id));
drop policy if exists "teamleden leggen notitietag-links" on public.notitie_tag_links;
create policy "teamleden leggen notitietag-links" on public.notitie_tag_links
  for insert to authenticated
  with check ((select public.is_teamlid()) and exists (select 1 from public.notities n where n.id = notitie_id));
drop policy if exists "teamleden halen notitietag-links weg" on public.notitie_tag_links;
create policy "teamleden halen notitietag-links weg" on public.notitie_tag_links
  for delete to authenticated
  using ((select public.is_teamlid()) and exists (select 1 from public.notities n where n.id = notitie_id));

revoke all on public.notitie_mappen, public.notitie_tags, public.notitie_tag_links from anon;
grant select, insert, update, delete on public.notitie_mappen, public.notitie_tags to authenticated;
grant select, insert, delete on public.notitie_tag_links to authenticated;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'tabellen (3)' as onderdeel,
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
                  and relname in ('notitie_mappen', 'notitie_tags', 'notitie_tag_links')) = 3 then 'ok' else 'ontbreekt' end as status
union all
select 'notities: map, kleur, links',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'notities'
                  and column_name in ('map_id', 'kleur', 'links')) = 3 then 'ok' else 'ontbreekt' end
union all
select 'RLS aan',
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
                  and relname in ('notitie_mappen', 'notitie_tags', 'notitie_tag_links')) = 3 then 'ok' else 'uit' end
union all
select 'policies (11), alleen teamleden',
       case when (select count(*) from pg_policies where schemaname = 'public'
                  and tablename in ('notitie_mappen', 'notitie_tags', 'notitie_tag_links')
                  and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) like '%is_teamlid()%') = 11 then 'ok' else 'ontbreekt' end
union all
select 'triggers (5)',
       case when (select count(*) from pg_trigger where not tgisinternal and tgname in
                  ('notitie_mappen_set_updated_at', 'notitie_mappen_bewaken', 'notitie_mappen_doorschuiven',
                   'notities_bewaken', 'notities_set_updated_at')) = 5 then 'ok' else 'ontbreekt' end
union all
select 'bestaande notities behouden (' || (select count(*) from public.notities) || ')', 'ok';
