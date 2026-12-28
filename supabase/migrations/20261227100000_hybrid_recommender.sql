-- Hybrid recommendations use the existing technologies and technology_opportunities
-- tables as their source of truth.
create extension if not exists vector;

alter table public.profiles
  add column if not exists phone text;

alter table public.technology_opportunities
  add column if not exists patent_no text,
  add column if not exists state text,
  add column if not exists capex_value numeric,
  add column if not exists deal_structure text,
  add column if not exists relevance text;

alter table public.technologies
  add column if not exists patent_no text,
  add column if not exists state text,
  add column if not exists capex_value numeric,
  add column if not exists deal_structure text,
  add column if not exists relevance text,
  add column if not exists source_opportunity_id uuid references public.technology_opportunities(id) on delete set null,
  add column if not exists source_catalog_id text,
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'approved'));

update public.technologies
set status = 'approved'
where verification_status in ('Verified', 'Published')
  and status = 'pending';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.technologies'::regclass
      and conname = 'technologies_source_opportunity_id_key'
  ) then
    alter table public.technologies
      add constraint technologies_source_opportunity_id_key unique (source_opportunity_id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.technologies'::regclass
      and conname = 'technologies_source_catalog_id_key'
  ) then
    alter table public.technologies
      add constraint technologies_source_catalog_id_key unique (source_catalog_id);
  end if;
end;
$$;

create table if not exists public.technology_embeddings (
  technology_id uuid primary key references public.technologies(id) on delete cascade,
  content_embedding vector(768) not null,
  updated_at timestamptz not null default now()
);

alter table public.technology_embeddings enable row level security;
revoke all on public.technology_embeddings from anon, authenticated;
grant select, insert, update, delete on public.technology_embeddings to service_role;
grant select, insert, update on public.technologies to service_role;
grant select, update on public.technology_opportunities to service_role;

create index if not exists technology_embeddings_content_hnsw
  on public.technology_embeddings using hnsw (content_embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);

create table if not exists public.user_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  portal_role text not null check (portal_role in ('user', 'researcher', 'investor', 'fabricator')),
  sectors text[] not null default '{}',
  feedstock_states text[] not null default '{}',
  deal_structures text[] not null default '{}',
  capex_min numeric,
  capex_max numeric,
  alert_channels text[] not null default '{}'
    check (alert_channels <@ array['email', 'whatsapp']::text[]),
  interest_embedding vector(768),
  updated_at timestamptz not null default now(),
  primary key (user_id, portal_role),
  check (capex_min is null or capex_min >= 0),
  check (capex_max is null or capex_max >= 0),
  check (capex_min is null or capex_max is null or capex_min <= capex_max)
);

alter table public.user_preferences enable row level security;
drop policy if exists "Users read own recommender preferences" on public.user_preferences;
create policy "Users read own recommender preferences"
  on public.user_preferences for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Users insert own recommender preferences" on public.user_preferences;
create policy "Users insert own recommender preferences"
  on public.user_preferences for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "Users update own recommender preferences" on public.user_preferences;
create policy "Users update own recommender preferences"
  on public.user_preferences for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
revoke all on public.user_preferences from anon, authenticated;
grant select on public.user_preferences to authenticated;
grant insert (user_id, portal_role, sectors, feedstock_states, deal_structures, capex_min, capex_max, alert_channels)
  on public.user_preferences to authenticated;
grant update (sectors, feedstock_states, deal_structures, capex_min, capex_max, alert_channels, updated_at)
  on public.user_preferences to authenticated;
revoke delete on public.user_preferences from authenticated;

create index if not exists user_preferences_interest_hnsw
  on public.user_preferences using hnsw (interest_embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64)
  where interest_embedding is not null;

do $$
begin
  if to_regclass('public.research_subscribers') is not null then
    alter table public.research_subscribers
      add column if not exists phone text;
  end if;
end;
$$;

create or replace function public.sync_recommender_profile_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if to_regclass('public.research_subscribers') is not null then
    update public.research_subscribers
    set phone = new.phone,
        updated_at = now()
    where profile_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_recommender_profile_phone on public.profiles;
create trigger sync_recommender_profile_phone
  after insert or update of phone on public.profiles
  for each row execute function public.sync_recommender_profile_phone();

revoke all on function public.sync_recommender_profile_phone() from public, anon, authenticated;

create or replace function public.save_recommender_delivery_preferences(
  p_phone text default null,
  p_email_enabled boolean default true,
  p_whatsapp_enabled boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  account_email text;
  account_name text;
  normalized_phone text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.'
      using errcode = '42501';
  end if;

  normalized_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if p_whatsapp_enabled and (
    normalized_phone is null or normalized_phone !~ '^\+[1-9][0-9]{7,14}$'
  ) then
    raise exception 'A valid international WhatsApp number is required.';
  end if;

  update public.profiles
  set phone = normalized_phone
  where id = auth.uid();

  if to_regclass('public.research_subscribers') is not null then
    select lower(trim(u.email)), coalesce(u.raw_user_meta_data->>'full_name', u.email)
    into account_email, account_name
    from auth.users u
    where u.id = auth.uid();

    if account_email is not null then
      insert into public.research_subscribers (
        profile_id, full_name, email, phone, is_active,
        email_notifications, admin_email_enabled, whatsapp_alerts
      ) values (
        auth.uid(), coalesce(account_name, account_email), account_email, normalized_phone,
        true, p_email_enabled, true, p_whatsapp_enabled
      )
      on conflict (email) do update
        set profile_id = auth.uid(),
            phone = excluded.phone,
            email_notifications = excluded.email_notifications,
            whatsapp_alerts = excluded.whatsapp_alerts,
            is_active = true,
            updated_at = now();
    end if;
  end if;
end;
$$;

revoke all on function public.save_recommender_delivery_preferences(text, boolean, boolean) from public, anon;
grant execute on function public.save_recommender_delivery_preferences(text, boolean, boolean) to authenticated;

create table if not exists public.user_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  technology_id uuid not null references public.technologies(id) on delete cascade,
  event_type text not null check (event_type in ('view', 'open_data_room', 'bookmark', 'ask_librarian', 'bid_interest')),
  weight integer not null default 1 check (weight between 1 and 5),
  created_at timestamptz not null default now()
);

create index if not exists user_events_user_created_idx
  on public.user_events (user_id, created_at desc);
create index if not exists user_events_technology_event_idx
  on public.user_events (technology_id, event_type);

alter table public.user_events enable row level security;
drop policy if exists "Users read own recommender events" on public.user_events;
create policy "Users read own recommender events"
  on public.user_events for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Users insert own recommender events" on public.user_events;
create policy "Users insert own recommender events"
  on public.user_events for insert to authenticated
  with check (auth.uid() = user_id);
revoke all on public.user_events from anon, authenticated;
grant select on public.user_events to authenticated;
grant insert (user_id, technology_id, event_type) on public.user_events to authenticated;
revoke update, delete on public.user_events from authenticated;

create or replace function public.set_recommender_event_weight()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.weight := case new.event_type
    when 'view' then 1
    when 'open_data_room' then 4
    when 'bookmark' then 3
    when 'ask_librarian' then 3
    when 'bid_interest' then 5
  end;
  return new;
end;
$$;

drop trigger if exists set_recommender_event_weight on public.user_events;
create trigger set_recommender_event_weight
  before insert on public.user_events
  for each row execute function public.set_recommender_event_weight();

create or replace function public.refresh_user_interest_embeddings(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  preference record;
  activity record;
  weighted_embedding vector(768);
  total_weight bigint;
begin
  for preference in
    select portal_role
    from public.user_preferences
    where user_id = p_user_id
  loop
    weighted_embedding := null;
    total_weight := 0;
    for activity in
      select te.content_embedding, max(ue.weight)::bigint as event_weight
      from public.user_events ue
      join public.technology_embeddings te on te.technology_id = ue.technology_id
      where ue.user_id = p_user_id
      group by ue.technology_id, te.content_embedding
    loop
      if weighted_embedding is null then
        weighted_embedding := activity.content_embedding * activity.event_weight::double precision;
      else
        weighted_embedding := weighted_embedding +
          (activity.content_embedding * activity.event_weight::double precision);
      end if;
      total_weight := total_weight + activity.event_weight;
    end loop;

    update public.user_preferences
    set interest_embedding = case
          when total_weight > 0 then weighted_embedding / total_weight::double precision
          else null
        end,
        updated_at = now()
    where user_id = p_user_id
      and portal_role = preference.portal_role;
  end loop;
end;
$$;

create or replace function public.refresh_user_interest_after_event()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.refresh_user_interest_embeddings(new.user_id);
  return new;
end;
$$;

create or replace function public.refresh_user_interest_after_preference()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.refresh_user_interest_embeddings(new.user_id);
  return new;
end;
$$;

drop trigger if exists refresh_user_interest_after_event on public.user_events;
create trigger refresh_user_interest_after_event
  after insert on public.user_events
  for each row execute function public.refresh_user_interest_after_event();

drop trigger if exists refresh_user_interest_after_preference on public.user_preferences;
create trigger refresh_user_interest_after_preference
  after insert on public.user_preferences
  for each row execute function public.refresh_user_interest_after_preference();

create or replace function public.refresh_user_interest_after_embedding()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  affected_user record;
begin
  for affected_user in
    select distinct user_id
    from public.user_events
    where technology_id = new.technology_id
  loop
    perform public.refresh_user_interest_embeddings(affected_user.user_id);
  end loop;
  return new;
end;
$$;

revoke all on function public.refresh_user_interest_embeddings(uuid) from public, anon, authenticated;
revoke all on function public.refresh_user_interest_after_event() from public, anon, authenticated;
revoke all on function public.refresh_user_interest_after_preference() from public, anon, authenticated;
revoke all on function public.refresh_user_interest_after_embedding() from public, anon, authenticated;
revoke all on function public.set_recommender_event_weight() from public, anon, authenticated;

drop trigger if exists refresh_user_interest_after_embedding on public.technology_embeddings;
create trigger refresh_user_interest_after_embedding
  after insert or update of content_embedding on public.technology_embeddings
  for each row execute function public.refresh_user_interest_after_embedding();

create table if not exists public.notifications_feed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  portal_role text not null check (portal_role in ('user', 'researcher', 'investor', 'fabricator')),
  technology_id uuid not null references public.technologies(id) on delete cascade,
  match_score numeric(5, 2) not null check (match_score between 0 and 100),
  match_reason text not null,
  is_read boolean not null default false,
  channel_status jsonb not null default
    '{"in_app":"created","email":"not_requested","whatsapp":"not_requested"}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, portal_role, technology_id)
);

create index if not exists notifications_feed_user_role_created_idx
  on public.notifications_feed (user_id, portal_role, created_at desc);

alter table public.notifications_feed enable row level security;
drop policy if exists "Users read own recommender feed" on public.notifications_feed;
create policy "Users read own recommender feed"
  on public.notifications_feed for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Users update own recommender read state" on public.notifications_feed;
create policy "Users update own recommender read state"
  on public.notifications_feed for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
grant select on public.notifications_feed to authenticated;
grant update (is_read) on public.notifications_feed to authenticated;
revoke insert, delete on public.notifications_feed from anon, authenticated;
grant select, insert, update, delete on public.notifications_feed to service_role;

create or replace function public.get_recommendation_options()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'sectors', coalesce((
      select jsonb_agg(value order by value)
      from (select distinct btrim(sector) as value
            from public.technologies
            where status = 'approved' and nullif(btrim(sector), '') is not null) sectors
    ), '[]'::jsonb),
    'feedstock_states', coalesce((
      select jsonb_agg(value order by value)
      from (
        select distinct btrim(value) as value
        from public.technologies t
        cross join lateral unnest(coalesce(t.locations, '{}'::text[]) || array[coalesce(t.state, '')]) value
        where t.status = 'approved' and nullif(btrim(value), '') is not null
      ) states
    ), '[]'::jsonb),
    'deal_structures', coalesce((
      select jsonb_agg(value order by value)
      from (select distinct btrim(deal_structure) as value
            from public.technologies
            where status = 'approved' and nullif(btrim(deal_structure), '') is not null) structures
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.get_recommendation_options() from public, anon;
grant execute on function public.get_recommendation_options() to authenticated;

create or replace function public.get_recommendations(
  p_user_id uuid,
  p_portal_role text,
  p_limit int default 10
)
returns table (
  id uuid,
  title text,
  patent_no text,
  sector text,
  state text,
  capex_value numeric,
  deal_structure text,
  summary text,
  match_score numeric,
  match_reason text
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  result_limit integer;
begin
  if p_user_id is null then
    raise exception 'A user id is required.';
  end if;
  if p_portal_role not in ('user', 'researcher', 'investor', 'fabricator') then
    raise exception 'Unsupported portal role.';
  end if;
  if auth.role() is distinct from 'service_role' and auth.uid() is distinct from p_user_id then
    raise exception 'You may only request recommendations for your own account.'
      using errcode = '42501';
  end if;

  result_limit := least(greatest(coalesce(p_limit, 10), 1),
    case when auth.role() = 'service_role' then 1000 else 100 end);

  return query
  with preference as (
    select up.sectors, up.feedstock_states, up.deal_structures,
           up.capex_min, up.capex_max, up.interest_embedding
    from public.user_preferences up
    where up.user_id = p_user_id and up.portal_role = p_portal_role
  ),
  active_preference as (
    select * from preference
    union all
    select '{}'::text[], '{}'::text[], '{}'::text[], null::numeric, null::numeric, null::vector(768)
    where not exists (select 1 from preference)
  ),
  similar_users as (
    select other.user_id,
           greatest(0::double precision, 1 - (other.interest_embedding <=> pref.interest_embedding)) as similarity
    from public.user_preferences other
    cross join active_preference pref
    where other.user_id <> p_user_id
      and other.portal_role = p_portal_role
      and other.interest_embedding is not null
      and pref.interest_embedding is not null
    order by other.interest_embedding <=> pref.interest_embedding
    limit 10
  ),
  collaborative as (
    select activity.technology_id,
           least(1::double precision,
             sum(peer.similarity * least(activity.event_weight, 5)::double precision) /
             nullif(sum(peer.similarity * 5), 0)
           ) as score
    from similar_users peer
    join (
      select user_id, technology_id, max(weight) as event_weight
      from public.user_events
      group by user_id, technology_id
    ) activity on activity.user_id = peer.user_id
    group by activity.technology_id
  ),
  components as (
    select technology.id as technology_id,
           technology.title as technology_title,
           technology.patent_no as technology_patent_no,
           technology.sector as technology_sector,
           coalesce(technology.state, array_to_string(technology.locations, ', ')) as technology_state,
           technology.capex_value as technology_capex,
           technology.deal_structure as technology_deal_structure,
           coalesce(technology.relevance, technology.summary) as technology_summary,
           sector_match.matched as sector_matched,
           state_match.matched as state_matched,
           capex_match.matched as capex_matched,
           structure_match.matched as structure_matched,
           (
             (case when cardinality(pref.sectors) > 0 then 0.45 else 0 end) +
             (case when cardinality(pref.feedstock_states) > 0 then 0.25 else 0 end) +
             (case when pref.capex_min is not null or pref.capex_max is not null then 0.20 else 0 end) +
             (case when cardinality(pref.deal_structures) > 0 then 0.10 else 0 end)
           ) as explicit_weight,
           (
             (case when sector_match.matched and cardinality(pref.sectors) > 0 then 0.45 else 0 end) +
             (case when state_match.matched and cardinality(pref.feedstock_states) > 0 then 0.25 else 0 end) +
             (case when capex_match.matched and (pref.capex_min is not null or pref.capex_max is not null) then 0.20 else 0 end) +
             (case when structure_match.matched and cardinality(pref.deal_structures) > 0 then 0.10 else 0 end)
           ) as explicit_match,
           case
             when pref.interest_embedding is not null and embedding.content_embedding is not null
               then greatest(0::double precision, least(1::double precision,
                 1 - (pref.interest_embedding <=> embedding.content_embedding)))
             else 0::double precision
           end as content_match,
           coalesce(collaborative.score, 0::double precision) as collaborative_match
    from public.technologies technology
    cross join active_preference pref
    left join public.technology_embeddings embedding on embedding.technology_id = technology.id
    left join collaborative on collaborative.technology_id = technology.id
    cross join lateral (
      select exists (
        select 1 from unnest(pref.sectors) item
        where lower(btrim(item)) = lower(btrim(technology.sector))
      ) as matched
    ) sector_match
    cross join lateral (
      select exists (
        select 1
        from unnest(pref.feedstock_states) wanted
        cross join lateral unnest(coalesce(technology.locations, '{}'::text[]) ||
          array[coalesce(technology.state, '')]) available
        where lower(btrim(wanted)) = lower(btrim(available))
           or (length(btrim(wanted)) >= 4 and lower(available) like '%' || lower(btrim(wanted)) || '%')
      ) as matched
    ) state_match
    cross join lateral (
      select (pref.capex_min is null or technology.capex_value >= pref.capex_min)
         and (pref.capex_max is null or technology.capex_value <= pref.capex_max)
         and technology.capex_value is not null as matched
    ) capex_match
    cross join lateral (
      select exists (
        select 1 from unnest(pref.deal_structures) item
        where lower(btrim(item)) = lower(btrim(technology.deal_structure))
      ) as matched
    ) structure_match
    where technology.status = 'approved'
  ),
  scores as (
    select components.*,
      round(100 * (
        0.40 * case when explicit_weight > 0 then explicit_match / explicit_weight else 0 end +
        0.35 * content_match +
        0.25 * collaborative_match
      )::numeric, 2) as score
    from components
  )
  select scores.technology_id,
         scores.technology_title,
         scores.technology_patent_no,
         scores.technology_sector,
         scores.technology_state,
         scores.technology_capex,
         scores.technology_deal_structure,
         scores.technology_summary,
         scores.score,
         case p_portal_role
           when 'investor' then case
             when scores.sector_matched and scores.capex_matched
               then 'Matches your ' || coalesce(scores.technology_sector, 'selected sector') || ' and CapEx profile'
             when scores.sector_matched then 'Matches your ' || scores.technology_sector || ' sector interests'
             else 'Relevant to your investment interests and activity'
           end
           when 'fabricator' then case
             when scores.sector_matched then 'Fabrication specification available in your sector'
             else 'Relevant to your fabrication interests and activity'
           end
           when 'researcher' then case
             when scores.sector_matched then 'Related patent in your field'
             else 'Related to your research interests and activity'
           end
           else 'Relevant to your selected interests'
         end
  from scores
  where scores.score > 0
  order by scores.score desc, scores.technology_title
  limit result_limit;
end;
$$;

revoke all on function public.get_recommendations(uuid, text, int) from public, anon;
grant execute on function public.get_recommendations(uuid, text, int) to authenticated, service_role;

create or replace function public.get_recommender_technology_id(p_title text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.technologies
  where status = 'approved'
    and lower(btrim(title)) = lower(btrim(p_title))
  order by created_at desc
  limit 1;
$$;
revoke all on function public.get_recommender_technology_id(text) from public, anon;
grant execute on function public.get_recommender_technology_id(text) to authenticated;

create or replace function public.get_recommender_technology_mention(p_text text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.technologies
  where status = 'approved'
    and length(title) >= 6
    and position(lower(title) in lower(coalesce(p_text, ''))) > 0
  order by length(title) desc
  limit 1;
$$;
revoke all on function public.get_recommender_technology_mention(text) from public, anon;
grant execute on function public.get_recommender_technology_mention(text) to authenticated;

create or replace function public.distribute_technology_recommendations(
  p_technology_id uuid,
  p_match_threshold numeric default 20
)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  recipient record;
  inserted_count integer := 0;
  affected_count integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service-role access is required.'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.technologies
    where id = p_technology_id and status = 'approved'
  ) then
    raise exception 'Only approved technologies can be distributed.';
  end if;

  for recipient in
    select user_id, portal_role, alert_channels
    from public.user_preferences
  loop
    insert into public.notifications_feed (
      user_id, portal_role, technology_id, match_score, match_reason, channel_status
    )
    select recipient.user_id, recipient.portal_role, recommendation.id,
           recommendation.match_score, recommendation.match_reason,
           jsonb_build_object(
             'in_app', 'created',
             'email', case when 'email' = any(recipient.alert_channels) then 'pending' else 'not_requested' end,
             'whatsapp', case when 'whatsapp' = any(recipient.alert_channels) then 'pending' else 'not_requested' end
           )
    from public.get_recommendations(recipient.user_id, recipient.portal_role, 1000) recommendation
    where recommendation.id = p_technology_id
      and recommendation.match_score >= p_match_threshold
    on conflict (user_id, portal_role, technology_id) do update
      set match_score = excluded.match_score,
          match_reason = excluded.match_reason,
          channel_status = jsonb_set(
            jsonb_set(
              excluded.channel_status,
              '{email}',
              case
                when notifications_feed.channel_status->>'email' = 'sent'
                  and excluded.channel_status->>'email' = 'pending'
                  then to_jsonb('sent'::text)
                else excluded.channel_status->'email'
              end
            ),
            '{whatsapp}',
            case
              when notifications_feed.channel_status->>'whatsapp' = 'sent'
                and excluded.channel_status->>'whatsapp' = 'pending'
                then to_jsonb('sent'::text)
              else excluded.channel_status->'whatsapp'
            end
          );

    get diagnostics affected_count = row_count;
    inserted_count := inserted_count + affected_count;
  end loop;
  return inserted_count;
end;
$$;

revoke all on function public.distribute_technology_recommendations(uuid, numeric) from public, anon, authenticated;
grant execute on function public.distribute_technology_recommendations(uuid, numeric) to service_role;

notify pgrst, 'reload schema';
