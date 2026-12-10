-- 0095: a counter for cancelled quick-match searches.
--
-- About a third of quick-match stakes since 15 Nov were refunded because the
-- player cancelled the search, with a median of 5.4 s from stake to refund.
-- That is right where the client's bot-fill request fires (3 to 6 s), so the
-- question is whether players leave before it fires, while it is in flight,
-- or after an error. Nothing records that today.
--
-- One row per cancelled search, written by the game function after a
-- successful cancel. No user id, no device, no IP: only the shape of the
-- cancel. Old apps send no phase or search time; their rows still carry the
-- server's own room age and seat count.
--
-- No existing table or function is changed.
--
-- ROLLBACK: nothing to switch off. Dropping the table needs the deploy that
-- writes it rolled back first; a missing table only makes the write fail
-- silently, after the response.

create table if not exists public.search_cancels (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  -- Since the quick room was created (server clock). A player who joined an
  -- existing room waited less than this.
  room_age_ms  int  not null check (room_age_ms >= 0),
  -- Since this player tapped Quick match (client clock); null from old apps.
  search_ms    int  check (search_ms is null or search_ms between 0 and 3600000),
  -- What the search screen was doing: waiting for the fill timer, a fill
  -- request in flight, or showing an error. Null from old apps.
  phase        text check (phase is null or phase in ('waiting', 'filling', 'error')),
  size         int  not null check (size in (2, 4)),
  mode         text not null,
  seated       int  not null check (seated between 0 and 4),
  stake        int  not null check (stake >= 0),
  app_version  text check (app_version is null or length(app_version) <= 32)
);

create index if not exists search_cancels_created_idx on public.search_cancels (created_at);

-- Service role writes, the owner reads in the dashboard. No client access.
alter table public.search_cancels enable row level security;
