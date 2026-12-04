begin;

create table public.el_accounts (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0
);

create table public.el_entries (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('phrase','inbox','review','session','creator','material','note','prefs','plan','usage')),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 96000),
  created bigint not null check (created between 0 and 8640000000000000),
  updated bigint not null check (updated between 0 and 8640000000000000),
  deleted boolean not null default false,
  revision bigint not null check (revision > 0),
  primary key (owner, id),
  check ((kind = 'prefs') = (id = '00000000-0000-4000-8000-000000000001'::uuid))
);

create unique index el_entries_delta on public.el_entries(owner, revision);
create index el_entries_kind on public.el_entries(owner, kind) where deleted = false;

create table public.el_receipts (
  owner uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  entry_id uuid not null,
  revision bigint not null,
  primary key (owner, operation_id)
);

alter table public.el_entries enable row level security;
alter table public.el_accounts enable row level security;
alter table public.el_receipts enable row level security;

revoke all on public.el_entries, public.el_accounts, public.el_receipts from public, anon, authenticated;
grant select on public.el_entries to authenticated;
create policy el_read_own on public.el_entries for select to authenticated using ((select auth.uid()) = owner);
-- Writes are RPC-only. No direct write rights or write policies are granted.

create function public.el_push(operations jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  command jsonb;
  result jsonb := '[]'::jsonb;
  item public.el_entries%rowtype;
  operation uuid;
  item_id uuid;
  item_kind text;
  item_body jsonb;
  expected bigint;
  written bigint;
begin
  if caller is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if jsonb_typeof(operations) is distinct from 'array'
     or jsonb_array_length(operations) not between 1 and 32
     or octet_length(operations::text) > 3200000 then
    raise exception 'Invalid operation batch' using errcode = '22023';
  end if;

  insert into public.el_accounts(owner) values(caller) on conflict do nothing;
  -- Serialize commits per account so a pull cursor cannot skip a late commit.
  perform 1 from public.el_accounts where owner = caller for update;

  for command in select value from jsonb_array_elements(operations) loop
    operation := (command->>'operation')::uuid;
    item_id := (command->'entry'->>'id')::uuid;
    item_kind := command->'entry'->>'kind';
    item_body := command->'entry'->'body';
    expected := (command->>'expected')::bigint;
    if operation is null or item_id is null or item_kind is null or expected is null or expected < 0 or
       jsonb_typeof(item_body) is distinct from 'object' or octet_length(item_body::text) > 96000 then
      raise exception 'Invalid record' using errcode = '22023';
    end if;
    select r.revision into written from public.el_receipts r
      where r.owner = caller and r.operation_id = operation and r.entry_id = item_id;
    if found then
      result := result || jsonb_build_array(jsonb_build_object('operation', operation, 'revision', written));
      continue;
    end if;

    select * into item from public.el_entries where owner = caller and id = item_id;
    if expected <> coalesce(item.revision, 0) or (item.kind is not null and item.kind <> item_kind) then
      result := result || jsonb_build_array(jsonb_build_object('operation', operation, 'conflict', to_jsonb(item) - 'owner'));
      continue;
    end if;

    update public.el_accounts set revision = revision + 1 where owner = caller returning revision into written;
    insert into public.el_entries as existing(owner, id, kind, body, created, updated, deleted, revision)
    values(caller, item_id, item_kind, item_body, (command->'entry'->>'created')::bigint,
      (command->'entry'->>'updated')::bigint, (command->'entry'->>'deleted')::boolean, written)
    on conflict(owner, id) do update set body = excluded.body, updated = excluded.updated, deleted = excluded.deleted, revision = excluded.revision;
    insert into public.el_receipts(owner, operation_id, entry_id, revision) values(caller, operation, item_id, written);
    result := result || jsonb_build_array(jsonb_build_object('operation', operation, 'revision', written));
  end loop;
  return result;
end;
$$;

create function public.el_usage()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce((select sum(pg_column_size(e)) from public.el_entries e where e.owner = (select auth.uid())), 0)
       + coalesce((select sum(pg_column_size(r)) from public.el_receipts r where r.owner = (select auth.uid())), 0);
$$;

revoke all on function public.el_push(jsonb), public.el_usage() from public, anon;
grant execute on function public.el_push(jsonb), public.el_usage() to authenticated;
commit;
