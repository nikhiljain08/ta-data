-- Release registry for the layered installer (D67). Read only through the check-update edge function (service role).
create schema if not exists releases;

create table releases.components (
  id text primary key check (id ~ '^[a-z][a-z0-9_-]{1,31}$'),
  description text not null default ''
);
insert into releases.components (id, description) values
  ('runtime', 'Electron, the launcher and installer logic'),
  ('agent', 'Sync, Tally reads, local database, data API, PIN'),
  ('web', 'The website (Next.js)');

create table releases.releases (
  id uuid primary key default gen_random_uuid(),
  component text not null references releases.components (id),
  version text not null check (version ~ '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$'),
  channel text not null default 'stable' check (channel ~ '^[a-z][a-z0-9_-]{1,31}$'),
  platform text not null default 'win-x64' check (platform ~ '^[a-z0-9_-]{1,32}$'),
  storage_path text not null check (storage_path !~ '\.\.' and storage_path !~ '^/'),
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  signature text not null,
  key_id text not null,
  requires jsonb not null default '{}'::jsonb,
  provides jsonb not null default '{}'::jsonb,
  notes text not null default '',
  yanked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (component, version, channel, platform)
);
create index releases_lookup on releases.releases (component, channel, platform) where not yanked;

-- Nothing here is readable with the public keys; the edge function reads with the service role.
alter table releases.components enable row level security;
alter table releases.releases enable row level security;
revoke all on schema releases from anon, authenticated;
revoke all on all tables in schema releases from anon, authenticated;
grant usage on schema releases to service_role;
grant select on all tables in schema releases to service_role;
