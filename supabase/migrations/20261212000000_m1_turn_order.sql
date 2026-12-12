-- FluentAI M1: stable transcript ordering.
-- created_at can tie when several final events arrive in the same millisecond,
-- so turns get a monotonically increasing sequence used for display and for
-- building the analysis transcript. RLS policies from M0 already cover the new
-- column (they are row-level, owner-only).
-- Rate limits need no new table: daily sessions are counted from public.sessions
-- and realtime secret issuances from public.usage_events (provider 'openai',
-- operation 'realtime_client_secret'), both owner-scoped by RLS.

alter table public.turns add column seq bigint generated always as identity;
create index turns_session_seq_idx on public.turns (session_id, seq);
create index usage_events_operation_idx on public.usage_events (user_id, operation, created_at desc);
