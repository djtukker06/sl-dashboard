-- ============================================================================
-- Studio Levant-backoffice — Planning: strokenplanning per project (migratie 0053)
-- ============================================================================
--
-- ALLEEN TOEVOEGEND: er verandert niets aan bestaande klanten, projecten of taken.
--
--   planning_rijen    een regel in de planning. Hoort bij één project (en via dat project bij de
--                     klant); een project staat er hooguit één keer in. Zonder project (net
--                     geïmporteerd, of het project is weg) draagt de rij zijn eigen naam. eigen_naam:
--                     die naam blijft ook mét project staan (geïmporteerd of zelf getypt).
--   planning_stroken  een strook (van t/m, hele dagen) of mijlpaal (één dag) op een rij, met wie,
--                     voorlopig/definitief, klaar en een notitie.
--   planning_dicht    weken of dagen dat we dicht zijn (vakantie, bouwvak): tellen niet als werkweek.
--
--   planning_wijzigen(jsonb)     slaat een reeks wijzigingen in één keer op, of helemaal niet
--                                (bv. een strook verschuiven met alles wat erna komt). Draait met de
--                                rechten van de gebruiker, dus de RLS hieronder geldt gewoon.
--   planning_importeren(jsonb)   zet eenmalig een bestaande planning over en zoekt bij elke rij het
--                                project op naam. Twijfelt hij, dan koppelt hij NIET: dat doe je in de
--                                app met één klik. Alleen vanuit de SQL Editor, niet via de API.
--
-- RLS: alles is van het hele team. Veilig om opnieuw uit te voeren. Eerst 0022 en 0023 uitvoeren.

-- ---------- tabellen ----------
create table if not exists public.planning_rijen (
  id uuid primary key default gen_random_uuid(),
  project_id uuid unique references public.projects (id) on delete set null,
  client_id uuid references public.clients (id) on delete set null,
  naam text not null check (length(btrim(naam)) between 1 and 120),
  eigen_naam boolean not null default false,
  kleur text not null default 'groen' check (kleur in ('groen', 'turkoois', 'blauw', 'paars', 'roze', 'rood', 'oranje', 'geel', 'bruin', 'grijs')),
  positie double precision not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists planning_rijen_klant_idx on public.planning_rijen (client_id) where client_id is not null;

create table if not exists public.planning_stroken (
  id uuid primary key default gen_random_uuid(),
  rij_id uuid not null references public.planning_rijen (id) on delete cascade,
  soort text not null default 'strook' check (soort in ('strook', 'mijlpaal')),
  titel text not null default '' check (length(titel) <= 120),
  van date not null check (van between '2000-01-01' and '2100-12-31'),
  tot date not null check (tot between '2000-01-01' and '2100-12-31'),
  voorlopig boolean not null default false,
  klaar boolean not null default false,
  personen uuid[] not null default '{}' check (cardinality(personen) <= 30),
  notitie text not null default '' check (length(notitie) <= 2000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint planning_stroken_periode check (tot >= van and (soort = 'strook' or tot = van))
);
create index if not exists planning_stroken_rij_idx on public.planning_stroken (rij_id, van);
create index if not exists planning_stroken_tot_idx on public.planning_stroken (tot, van);

create table if not exists public.planning_dicht (
  id uuid primary key default gen_random_uuid(),
  van date not null check (van between '2000-01-01' and '2100-12-31'),
  tot date not null check (tot between '2000-01-01' and '2100-12-31'),
  reden text not null default '' check (length(reden) <= 80),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint planning_dicht_periode check (tot >= van)
);

-- ---------- triggers: laatst gewijzigd, en de maker blijft de maker (functies uit 0018/0021) ----------
do $$
declare t text;
begin
  foreach t in array array['planning_rijen', 'planning_stroken', 'planning_dicht'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
    execute format('drop trigger if exists %I on public.%I', t || '_behoud_created_by', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.behoud_created_by()', t || '_behoud_created_by', t);
  end loop;
end
$$;

-- ---------- RLS ----------
alter table public.planning_rijen enable row level security;
alter table public.planning_stroken enable row level security;
alter table public.planning_dicht enable row level security;

do $$
declare t text;
begin
  foreach t in array array['planning_rijen', 'planning_stroken', 'planning_dicht'] loop
    execute format('drop policy if exists "teamleden lezen planning" on public.%I', t);
    execute format('create policy "teamleden lezen planning" on public.%I for select to authenticated using ((select public.is_teamlid()))', t);
    execute format('drop policy if exists "teamleden maken planning" on public.%I', t);
    execute format('create policy "teamleden maken planning" on public.%I for insert to authenticated with check ((select public.is_teamlid()) and created_by = (select auth.uid()))', t);
    execute format('drop policy if exists "teamleden wijzigen planning" on public.%I', t);
    execute format('create policy "teamleden wijzigen planning" on public.%I for update to authenticated using ((select public.is_teamlid())) with check ((select public.is_teamlid()))', t);
    execute format('drop policy if exists "teamleden verwijderen planning" on public.%I', t);
    execute format('create policy "teamleden verwijderen planning" on public.%I for delete to authenticated using ((select public.is_teamlid()))', t);
  end loop;
end
$$;

revoke all on public.planning_rijen, public.planning_stroken, public.planning_dicht from anon;
grant select, insert, update, delete on public.planning_rijen, public.planning_stroken, public.planning_dicht to authenticated;

-- ---------- opslaan ----------
-- p = { rijen: {maak, wijzig, weg}, stroken: {maak, wijzig, weg}, dicht: {maak, wijzig, weg} }
--   maak    hele rijen met id (bestaat het id al, dan gebeurt er niets: opnieuw proberen mag)
--   wijzig  { id, … } met alleen de velden die veranderen
--   weg     id's
-- Geeft het aantal wijzigingen op iets dat niet meer bestaat (een ander verwijderde het net).
create or replace function public.planning_wijzigen(p jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r jsonb;
  gemist integer := 0;
  n integer;
begin
  for r in select * from jsonb_array_elements(coalesce(p #> '{rijen,maak}', '[]')) loop
    insert into public.planning_rijen (id, project_id, client_id, naam, eigen_naam, kleur, positie)
    values ((r->>'id')::uuid, (r->>'project_id')::uuid, (r->>'client_id')::uuid, r->>'naam', coalesce((r->>'eigen_naam')::boolean, false), r->>'kleur', (r->>'positie')::double precision)
    on conflict (id) do nothing;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p #> '{rijen,wijzig}', '[]')) loop
    update public.planning_rijen x set
      project_id = case when r ? 'project_id' then (r->>'project_id')::uuid else x.project_id end,
      client_id = case when r ? 'client_id' then (r->>'client_id')::uuid else x.client_id end,
      naam = coalesce(r->>'naam', x.naam),
      eigen_naam = coalesce((r->>'eigen_naam')::boolean, x.eigen_naam),
      kleur = coalesce(r->>'kleur', x.kleur),
      positie = coalesce((r->>'positie')::double precision, x.positie)
    where x.id = (r->>'id')::uuid;
    get diagnostics n = row_count;
    if n = 0 then gemist := gemist + 1; end if;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p #> '{stroken,maak}', '[]')) loop
    insert into public.planning_stroken (id, rij_id, soort, titel, van, tot, voorlopig, klaar, personen, notitie)
    values ((r->>'id')::uuid, (r->>'rij_id')::uuid, r->>'soort', r->>'titel', (r->>'van')::date, (r->>'tot')::date,
            (r->>'voorlopig')::boolean, (r->>'klaar')::boolean,
            array(select e::uuid from jsonb_array_elements_text(r->'personen') e), r->>'notitie')
    on conflict (id) do nothing;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p #> '{stroken,wijzig}', '[]')) loop
    update public.planning_stroken x set
      rij_id = coalesce((r->>'rij_id')::uuid, x.rij_id),
      soort = coalesce(r->>'soort', x.soort),
      titel = coalesce(r->>'titel', x.titel),
      van = coalesce((r->>'van')::date, x.van),
      tot = coalesce((r->>'tot')::date, x.tot),
      voorlopig = coalesce((r->>'voorlopig')::boolean, x.voorlopig),
      klaar = coalesce((r->>'klaar')::boolean, x.klaar),
      personen = case when r ? 'personen' then array(select e::uuid from jsonb_array_elements_text(r->'personen') e) else x.personen end,
      notitie = coalesce(r->>'notitie', x.notitie)
    where x.id = (r->>'id')::uuid;
    get diagnostics n = row_count;
    if n = 0 then gemist := gemist + 1; end if;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p #> '{dicht,maak}', '[]')) loop
    insert into public.planning_dicht (id, van, tot, reden)
    values ((r->>'id')::uuid, (r->>'van')::date, (r->>'tot')::date, r->>'reden')
    on conflict (id) do nothing;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p #> '{dicht,wijzig}', '[]')) loop
    update public.planning_dicht x set
      van = coalesce((r->>'van')::date, x.van),
      tot = coalesce((r->>'tot')::date, x.tot),
      reden = coalesce(r->>'reden', x.reden)
    where x.id = (r->>'id')::uuid;
    get diagnostics n = row_count;
    if n = 0 then gemist := gemist + 1; end if;
  end loop;

  delete from public.planning_stroken where id in (select e::uuid from jsonb_array_elements_text(coalesce(p #> '{stroken,weg}', '[]')) e);
  delete from public.planning_rijen where id in (select e::uuid from jsonb_array_elements_text(coalesce(p #> '{rijen,weg}', '[]')) e);
  delete from public.planning_dicht where id in (select e::uuid from jsonb_array_elements_text(coalesce(p #> '{dicht,weg}', '[]')) e);
  return gemist;
end;
$$;
revoke all on function public.planning_wijzigen(jsonb) from public, anon;
grant execute on function public.planning_wijzigen(jsonb) to authenticated, service_role;

-- ---------- een bestaande planning overzetten ----------
-- Namen vergelijken zonder hoofdletters, spaties en leestekens; "&" is "en".
create or replace function public.planning_naamsleutel(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(replace(lower(coalesce(p, '')), '&', 'en'), '[^a-z0-9à-ÿ]', '', 'g');
$$;
revoke all on function public.planning_naamsleutel(text) from public, anon, authenticated;

-- p = [{ naam, kleur, positie, stroken: [{ titel, van, tot, voorlopig, notitie }] }, …]
-- Alleen in een lege planning (dus nooit dubbel). Zoekt per rij het lopende project:
--   3  het project heet zo            2  de klant heet zo (en heeft één lopend project)
--   1  de naam zit in de project- of klantnaam, of andersom (min. 5 tekens), of is de contactpersoon
-- Alleen bij precies één beste kandidaat, die nog niet aan een andere rij hangt, wordt gekoppeld.
create or replace function public.planning_importeren(p jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r jsonb;
  s jsonb;
  k text;
  rij uuid;
  proj uuid;
  klant uuid;
  aantal integer := 0;
begin
  if exists (select 1 from public.planning_rijen) then return 0; end if;
  for r in select * from jsonb_array_elements(p) loop
    k := public.planning_naamsleutel(r->>'naam');
    proj := null;
    klant := null;

    with kandidaten as (
      select pr.id, pr.client_id,
             case
               when x.pn = k then 3
               when x.kn = k then 2
               when (length(k) >= 5 and (position(k in x.pn) > 0 or position(k in x.kn) > 0))
                 or (length(x.pn) >= 5 and position(x.pn in k) > 0)
                 or (length(x.kn) >= 5 and position(x.kn in k) > 0)
                 or x.cn = k then 1
               else 0
             end as score
      from public.projects pr
      left join public.clients c on c.id = pr.client_id
      cross join lateral (select public.planning_naamsleutel(pr.naam) as pn,
                                 public.planning_naamsleutel(c.company_name) as kn,
                                 public.planning_naamsleutel(c.contact_name) as cn) x
      where pr.status not in ('afgerond', 'gearchiveerd')
    ), beste as (
      select * from kandidaten where score > 0 and score = (select max(score) from kandidaten)
    )
    select case when count(*) = 1 then (array_agg(id))[1] end into proj from beste;
    if proj is not null and exists (select 1 from public.planning_rijen where project_id = proj) then proj := null; end if;

    if proj is not null then
      select client_id into klant from public.projects where id = proj;
    else
      -- Geen (eenduidig) project: wel vast de klant onthouden, als die eenduidig is.
      with kandidaten as (
        select c.id,
               case
                 when x.kn = k then 2
                 when (length(k) >= 5 and position(k in x.kn) > 0) or (length(x.kn) >= 5 and position(x.kn in k) > 0) or x.cn = k then 1
                 else 0
               end as score
        from public.clients c
        cross join lateral (select public.planning_naamsleutel(c.company_name) as kn, public.planning_naamsleutel(c.contact_name) as cn) x
      ), beste as (
        select * from kandidaten where score > 0 and score = (select max(score) from kandidaten)
      )
      select case when count(*) = 1 then (array_agg(id))[1] end into klant from beste;
    end if;

    insert into public.planning_rijen (project_id, client_id, naam, eigen_naam, kleur, positie)
    values (proj, klant, r->>'naam', true, coalesce(r->>'kleur', 'groen'), coalesce((r->>'positie')::double precision, 0))
    returning id into rij;
    for s in select * from jsonb_array_elements(coalesce(r->'stroken', '[]')) loop
      insert into public.planning_stroken (rij_id, titel, van, tot, voorlopig, notitie)
      values (rij, coalesce(s->>'titel', ''), (s->>'van')::date, (s->>'tot')::date, coalesce((s->>'voorlopig')::boolean, false), coalesce(s->>'notitie', ''));
      aantal := aantal + 1;
    end loop;
  end loop;
  return aantal;
end;
$$;
revoke all on function public.planning_importeren(jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Controle: elke regel moet "ok" zijn.
select 'tabellen (3), RLS aan' as onderdeel,
       case when (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
                  and relname in ('planning_rijen', 'planning_stroken', 'planning_dicht')) = 3 then 'ok' else 'ontbreekt' end as status
union all
select 'policies (12), alleen teamleden',
       case when (select count(*) from pg_policies where schemaname = 'public'
                  and tablename in ('planning_rijen', 'planning_stroken', 'planning_dicht')
                  and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) like '%is_teamlid()%') = 12 then 'ok' else 'ontbreekt' end
union all
select 'triggers (6)',
       case when (select count(*) from pg_trigger where not tgisinternal
                  and (tgname like 'planning\_%\_set\_updated\_at' or tgname like 'planning\_%\_behoud\_created\_by')) = 6 then 'ok' else 'ontbreekt' end
union all
select 'opslaan alleen voor ingelogd team, importeren alleen hier',
       case when has_function_privilege('authenticated', 'public.planning_wijzigen(jsonb)', 'execute')
                  and not has_function_privilege('anon', 'public.planning_wijzigen(jsonb)', 'execute')
                  and not has_function_privilege('authenticated', 'public.planning_importeren(jsonb)', 'execute') then 'ok' else 'fout' end;
