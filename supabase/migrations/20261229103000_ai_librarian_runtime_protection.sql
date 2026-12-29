create table if not exists public.ai_librarian_rate_limits (
  identifier_hash text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  expires_at timestamptz not null
);

create index if not exists ai_librarian_rate_limits_expiry_idx
  on public.ai_librarian_rate_limits (expires_at);

alter table public.ai_librarian_rate_limits enable row level security;
revoke all on public.ai_librarian_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.ai_librarian_rate_limits to service_role;

create table if not exists public.ai_librarian_response_cache (
  cache_key text primary key check (cache_key ~ '^[a-f0-9]{64}$'),
  response_body text not null,
  sources jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists ai_librarian_response_cache_expiry_idx
  on public.ai_librarian_response_cache (expires_at);

alter table public.ai_librarian_response_cache enable row level security;
revoke all on public.ai_librarian_response_cache from public, anon, authenticated;
grant select, insert, update, delete on public.ai_librarian_response_cache to service_role;

create or replace function public.consume_ai_librarian_rate_limit(
  p_identifier_hash text,
  p_limit integer default 15,
  p_window_seconds integer default 3600
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_time_value timestamptz := clock_timestamp();
  limit_row public.ai_librarian_rate_limits%rowtype;
  window_end timestamptz;
begin
  if p_identifier_hash !~ '^[a-f0-9]{64}$'
     or p_limit < 1 or p_limit > 100
     or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'Invalid AI Librarian rate-limit arguments';
  end if;

  if random() < 0.01 then
    delete from public.ai_librarian_rate_limits
    where expires_at < current_time_value - interval '24 hours';
    delete from public.ai_librarian_response_cache
    where expires_at < current_time_value;
  end if;

  insert into public.ai_librarian_rate_limits as current_limit (
    identifier_hash, window_started_at, request_count, expires_at
  )
  values (
    p_identifier_hash,
    current_time_value,
    1,
    current_time_value + make_interval(secs => p_window_seconds)
  )
  on conflict (identifier_hash) do update
  set
    window_started_at = case
      when current_limit.window_started_at + make_interval(secs => p_window_seconds) <= current_time_value
        then current_time_value
      else current_limit.window_started_at
    end,
    request_count = case
      when current_limit.window_started_at + make_interval(secs => p_window_seconds) <= current_time_value
        then 1
      else least(current_limit.request_count + 1, p_limit + 1)
    end,
    expires_at = case
      when current_limit.window_started_at + make_interval(secs => p_window_seconds) <= current_time_value
        then current_time_value + make_interval(secs => p_window_seconds)
      else current_limit.expires_at
    end
  returning * into limit_row;

  window_end := limit_row.window_started_at + make_interval(secs => p_window_seconds);
  return query
    select limit_row.request_count <= p_limit,
           greatest(0, ceil(extract(epoch from (window_end - current_time_value)))::integer);
end;
$$;

revoke all on function public.consume_ai_librarian_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_ai_librarian_rate_limit(text, integer, integer)
  to service_role;
