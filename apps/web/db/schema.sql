-- Usage counters for the demo limits. Keys hold a hash that changes daily, never an address.
create table if not exists counters (
  key text primary key,
  n bigint not null,
  until timestamptz not null
);
