-- Run with psql -v ON_ERROR_STOP=1 after applying the migration to a test database.
begin;

insert into auth.users (id) values
  ('eada0000-0000-0000-0000-000000000001'),
  ('eada0000-0000-0000-0000-000000000002'),
  ('eada0000-0000-0000-0000-000000000003');

set local role anon;
do $$
begin
  assert not has_function_privilege('public.get_asset_leaderboard()', 'EXECUTE');
  assert not has_function_privilege('public.publish_asset_total(bigint)', 'EXECUTE');
  assert not has_function_privilege('public.withdraw_asset_total()', 'EXECUTE');
  assert not has_schema_privilege('life_bank_rank_private', 'USAGE');
end;
$$;
reset role;

set local role authenticated;
set local "request.jwt.claim.sub" = 'eada0000-0000-0000-0000-000000000001';
select public.publish_asset_total(1200);
select public.publish_asset_total(1800);
do $$
begin
  assert (select count(*) from public.get_asset_leaderboard()) = 1;
  assert (select total_assets from public.get_asset_leaderboard() where is_me) = 1800;
  begin
    perform public.publish_asset_total(-1);
    raise exception 'Accepted negative total';
  exception when check_violation then null;
  end;
end;
$$;

set local "request.jwt.claim.sub" = 'eada0000-0000-0000-0000-000000000002';
select public.publish_asset_total(1800);
do $$
begin
  assert (select count(*) from public.get_asset_leaderboard() where rank_position = 1) = 2;
  assert (select count(*) from public.get_asset_leaderboard() where is_me) = 1;
  assert (select count(owner_id) from life_bank_rank_private.asset_entries) = 1;
  assert not exists (select 1 from life_bank_rank_private.asset_entries where owner_id = 'eada0000-0000-0000-0000-000000000001');
  delete from life_bank_rank_private.asset_entries where owner_id = 'eada0000-0000-0000-0000-000000000001';
  assert not found;
  perform public.withdraw_asset_total();
  assert (select count(*) from public.get_asset_leaderboard()) = 1;
  assert not exists (select 1 from public.get_asset_leaderboard() where is_me);
end;
$$;
reset role;

insert into auth.users (id)
select ('eada1000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 52) as g(n);
insert into life_bank_rank_private.asset_entries (owner_id, total_assets)
select id, 2000 from auth.users where id::text like 'eada1000-%';

set local role authenticated;
set local "request.jwt.claim.sub" = 'eada0000-0000-0000-0000-000000000003';
select public.publish_asset_total(100);
do $$
begin
  assert (select count(*) from public.get_asset_leaderboard()) = 51;
  assert (select count(*) from public.get_asset_leaderboard() where rank_position = 1) = 50;
  assert (select rank_position from public.get_asset_leaderboard() where is_me) = 54;
  assert (select count(*) from public.get_asset_leaderboard() where participant !~ '^[0-9]+$') = 0;
end;
$$;

set local "request.jwt.claim.sub" = '';
do $$
begin
  perform public.get_asset_leaderboard();
  raise exception 'Returned leaderboard without a user';
exception when insufficient_privilege then null;
end;
$$;

rollback;
