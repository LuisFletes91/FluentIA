-- FluentAI M0 schema.
-- All user-owned tables carry user_id, have RLS enabled with owner-only
-- policies for select/insert/update/delete, and cascade on user deletion.
-- Child rows reference their parent through composite (id, user_id) foreign
-- keys, so a row can never point at another user's parent row.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Private allowlist (managed by the owner via SQL editor / service role only).
-- RLS is enabled with no policies: clients can never read or write it.
-- ---------------------------------------------------------------------------
create table public.allowed_emails (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  native_language text not null default 'es' check (native_language = 'es'),
  target_level text not null default 'C1' check (target_level in ('B2+', 'C1')),
  daily_minutes integer not null default 60 check (daily_minutes between 10 and 60),
  session_minutes integer not null default 20 check (session_minutes between 5 and 30),
  voice_preferences jsonb not null default '{"accent":"en-US","speechRate":1}'::jsonb
    check (jsonb_typeof(voice_preferences) = 'object'),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- scenarios: seeded, read-only catalog
-- ---------------------------------------------------------------------------
create table public.scenarios (
  id uuid primary key,
  slug text not null unique,
  title text not null,
  mode text not null check (mode in ('casual', 'business', 'travel', 'food')),
  difficulty smallint not null check (difficulty between 1 and 3),
  instructions text not null
);

-- ---------------------------------------------------------------------------
-- sessions / turns / reports
-- ---------------------------------------------------------------------------
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  scenario_id uuid not null references public.scenarios (id),
  mode text not null check (mode in ('conversation', 'think')),
  status text not null default 'created'
    check (status in ('created', 'active', 'ending', 'analyzing', 'completed', 'recoverable_error')),
  duration_limit_minutes integer not null default 20 check (duration_limit_minutes between 5 and 30),
  started_at timestamptz,
  ended_at timestamptz,
  active_seconds integer not null default 0 check (active_seconds >= 0),
  transcript_complete boolean not null default false,
  model_version text,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  check (ended_at is null or started_at is null or ended_at >= started_at)
);
create index sessions_user_created_idx on public.sessions (user_id, created_at desc);

create table public.turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 200),
  role text not null check (role in ('user', 'assistant')),
  text text not null check (char_length(text) between 1 and 4000),
  start_ms integer check (start_ms >= 0),
  end_ms integer check (end_ms >= 0),
  flagged_incorrect boolean not null default false,
  created_at timestamptz not null default now(),
  unique (session_id, provider_event_id),
  unique (id, user_id),
  foreign key (session_id, user_id) references public.sessions (id, user_id) on delete cascade,
  check (end_ms is null or start_ms is null or end_ms >= start_ms)
);
create index turns_user_idx on public.turns (user_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  schema_version integer not null,
  prompt_version text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.sessions (id, user_id) on delete cascade
);
create index reports_user_idx on public.reports (user_id);

-- ---------------------------------------------------------------------------
-- error memory
-- ---------------------------------------------------------------------------
create table public.error_patterns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('grammar', 'vocabulary', 'word_order', 'preposition', 'other')),
  pattern_key text not null check (char_length(pattern_key) between 1 and 120),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  occurrence_count integer not null default 0 check (occurrence_count >= 0),
  status text not null default 'active' check (status in ('active', 'mastered', 'dismissed')),
  unique (user_id, pattern_key),
  unique (id, user_id)
);

create table public.error_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pattern_id uuid not null,
  session_id uuid not null,
  turn_id uuid not null,
  original text not null check (char_length(original) between 1 and 500),
  corrected text not null check (char_length(corrected) between 1 and 500),
  confidence_label text not null check (confidence_label in ('high', 'medium', 'low')),
  dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (pattern_id, turn_id, original),
  foreign key (pattern_id, user_id) references public.error_patterns (id, user_id) on delete cascade,
  foreign key (session_id, user_id) references public.sessions (id, user_id) on delete cascade,
  foreign key (turn_id, user_id) references public.turns (id, user_id) on delete cascade
);
create index error_occurrences_user_idx on public.error_occurrences (user_id);
create index error_occurrences_session_idx on public.error_occurrences (session_id);
create index error_occurrences_turn_idx on public.error_occurrences (turn_id);

-- ---------------------------------------------------------------------------
-- review
-- ---------------------------------------------------------------------------
create table public.review_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source_pattern_id uuid,
  expression text not null check (char_length(expression) between 1 and 200),
  meaning_es text not null check (char_length(meaning_es) between 1 and 500),
  example text not null check (char_length(example) between 1 and 500),
  due_at timestamptz not null default now(),
  interval_days integer not null default 0 check (interval_days between 0 and 30),
  streak integer not null default 0 check (streak >= 0),
  status text not null default 'active' check (status in ('active', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (source_pattern_id, user_id) references public.error_patterns (id, user_id)
    on delete set null (source_pattern_id)
);
create index review_cards_user_due_idx on public.review_cards (user_id, due_at);
create index review_cards_pattern_idx on public.review_cards (source_pattern_id);

create table public.review_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null,
  rating text not null check (rating in ('again', 'good', 'easy')),
  attempted_at timestamptz not null default now(),
  foreign key (card_id, user_id) references public.review_cards (id, user_id) on delete cascade
);
create index review_attempts_user_idx on public.review_attempts (user_id, attempted_at desc);
create index review_attempts_card_idx on public.review_attempts (card_id);

-- ---------------------------------------------------------------------------
-- pronunciation (no raw audio stored) and usage
-- ---------------------------------------------------------------------------
create table public.pronunciation_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reference_text text not null check (char_length(reference_text) between 1 and 500),
  provider text not null,
  locale text not null default 'en-US',
  metrics jsonb not null check (jsonb_typeof(metrics) = 'object'),
  created_at timestamptz not null default now()
);
create index pronunciation_attempts_user_idx on public.pronunciation_attempts (user_id, created_at desc);

create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  operation text not null,
  units numeric not null check (units >= 0),
  -- null = unknown cost; cost_is_estimate marks values that are estimates.
  estimated_cost numeric check (estimated_cost >= 0),
  cost_is_estimate boolean not null default true,
  created_at timestamptz not null default now()
);
create index usage_events_user_idx on public.usage_events (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at trigger for profiles
-- ---------------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Sign-up gate: only allowlisted emails can create an account; a profile row
-- is created for them. Defence in depth with the app-level allowlist.
-- ---------------------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null
     or not exists (select 1 from public.allowed_emails a where a.email = lower(new.email)) then
    raise exception 'FluentAI: email is not on the allowlist' using errcode = '42501';
  end if;
  insert into public.profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.scenarios enable row level security;
alter table public.sessions enable row level security;
alter table public.turns enable row level security;
alter table public.reports enable row level security;
alter table public.error_patterns enable row level security;
alter table public.error_occurrences enable row level security;
alter table public.review_cards enable row level security;
alter table public.review_attempts enable row level security;
alter table public.pronunciation_attempts enable row level security;
alter table public.usage_events enable row level security;

create policy "scenarios readable by signed-in users" on public.scenarios
  for select to authenticated using (true);

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'sessions', 'turns', 'reports', 'error_patterns', 'error_occurrences',
    'review_cards', 'review_attempts', 'pronunciation_attempts', 'usage_events'
  ]
  loop
    execute format(
      'create policy "owner select" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "owner insert" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "owner update" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "owner delete" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

revoke all on public.scenarios from anon;
revoke insert, update, delete on public.scenarios from authenticated;
grant select on public.scenarios to authenticated;

-- ---------------------------------------------------------------------------
-- Seed: scenario catalog (kept in sync with src/lib/learning/scenarios.ts)
-- ---------------------------------------------------------------------------
insert into public.scenarios (id, slug, title, mode, difficulty, instructions) values
  ('6a1f0c2e-0001-4000-8000-000000000001', 'weekend', 'Weekend plans', 'casual', 1,
   'Chat about what the learner did or plans to do on the weekend.'),
  ('6a1f0c2e-0002-4000-8000-000000000002', 'restaurants', 'Restaurants', 'food', 1,
   'Order food, discuss dishes and share restaurant experiences.'),
  ('6a1f0c2e-0003-4000-8000-000000000003', 'travel', 'Travel', 'travel', 1,
   'Talk about trips, airports, hotels and asking for directions.'),
  ('6a1f0c2e-0004-4000-8000-000000000004', 'hobbies', 'Hobbies', 'casual', 1,
   'Discuss hobbies, interests and free-time activities.'),
  ('6a1f0c2e-0005-4000-8000-000000000005', 'supplier-meeting', 'Supplier meeting', 'business', 2,
   'Role-play a meeting with a supplier: prices, delivery dates and quality.'),
  ('6a1f0c2e-0006-4000-8000-000000000006', 'sales-forecast', 'Sales forecast', 'business', 3,
   'Present and defend a sales forecast, discussing assumptions and risks.'),
  ('6a1f0c2e-0007-4000-8000-000000000007', 'farm-management', 'Farm management', 'business', 3,
   'Discuss farm operations, planning, staff and production decisions.');
