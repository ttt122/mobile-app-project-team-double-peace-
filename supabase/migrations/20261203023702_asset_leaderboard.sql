create schema life_bank_rank_private;
revoke all on schema life_bank_rank_private from public, anon, authenticated;
grant usage on schema life_bank_rank_private to authenticated;

-- This stores only opted-in snapshots. The phone's ledger remains the source of its balance.
create table life_bank_rank_private.asset_entries (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  participant_no bigint generated always as identity unique,
  total_assets bigint not null check (total_assets between 0 and 9007199254740991),
  updated_at timestamptz not null default now()
);

create index asset_entries_rank_idx
  on life_bank_rank_private.asset_entries (total_assets desc, participant_no asc);

alter table life_bank_rank_private.asset_entries enable row level security;
create policy manage_own_asset_entry on life_bank_rank_private.asset_entries
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

revoke all on table life_bank_rank_private.asset_entries from public, anon, authenticated;
grant select (owner_id, total_assets), insert (total_assets), update (total_assets, updated_at), delete
  on table life_bank_rank_private.asset_entries to authenticated;

-- Cross-account access is limited to these four display fields in a non-exposed schema.
create function life_bank_rank_private.read_asset_leaderboard()
returns table (rank_position bigint, participant text, total_assets bigint, is_me boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null then
    raise insufficient_privilege using message = 'Sign in to view the asset leaderboard';
  end if;

  return query
    with top_entries as (
      select e.owner_id, e.participant_no, e.total_assets,
             rank() over (order by e.total_assets desc) as place
      from life_bank_rank_private.asset_entries e
      order by e.total_assets desc, e.participant_no
      limit 50
    ), visible_entries as (
      select t.owner_id, t.participant_no, t.total_assets, t.place from top_entries t
      union all
      select e.owner_id, e.participant_no, e.total_assets,
             1 + (select count(*) from life_bank_rank_private.asset_entries ahead where ahead.total_assets > e.total_assets)
      from life_bank_rank_private.asset_entries e
      where e.owner_id = caller_id and not exists (select 1 from top_entries t where t.owner_id = caller_id)
    )
    select v.place, v.participant_no::text, v.total_assets, v.owner_id = caller_id
    from visible_entries v
    order by v.place, v.participant_no;
end;
$$;

create function public.get_asset_leaderboard()
returns table (rank_position bigint, participant text, total_assets bigint, is_me boolean)
language sql stable security invoker set search_path = ''
as $$
  select * from life_bank_rank_private.read_asset_leaderboard();
$$;

create function public.publish_asset_total(p_total_assets bigint)
returns void
language sql security invoker set search_path = ''
as $$
  insert into life_bank_rank_private.asset_entries (total_assets)
  values (p_total_assets)
  on conflict (owner_id) do update set total_assets = excluded.total_assets, updated_at = now();
$$;

create function public.withdraw_asset_total()
returns void
language sql security invoker set search_path = ''
as $$
  delete from life_bank_rank_private.asset_entries where owner_id = (select auth.uid());
$$;

revoke all on function life_bank_rank_private.read_asset_leaderboard() from public, anon, authenticated;
revoke all on function public.get_asset_leaderboard() from public, anon, authenticated;
revoke all on function public.publish_asset_total(bigint) from public, anon, authenticated;
revoke all on function public.withdraw_asset_total() from public, anon, authenticated;

grant execute on function life_bank_rank_private.read_asset_leaderboard() to authenticated;
grant execute on function public.get_asset_leaderboard(), public.publish_asset_total(bigint), public.withdraw_asset_total() to authenticated;

notify pgrst, 'reload schema';
