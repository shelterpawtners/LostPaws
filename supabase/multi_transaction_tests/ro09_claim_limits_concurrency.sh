#!/usr/bin/env bash
# RO-09 (#582, #607): simultaneous claims and redemptions, which pgTAP (one transaction) cannot test.
# Run ONLY against a disposable local database after migrations and seed; it
# commits synthetic rows. usage: PSQL="docker exec -i <db-container> psql -U postgres -X -q -At" ./ro09_claim_limits_concurrency.sh
set -uo pipefail
PSQL=${PSQL:?set PSQL to a psql command for a disposable database}
OWNER=10000000-0000-0000-0000-000000000006
A=10000000-0000-0000-0000-000000000001
B=10000000-0000-0000-0000-000000000002
ORG=$($PSQL -c "select gen_random_uuid()")
pass=0; fail=0
check() { if [ "$1" = "$2" ]; then echo "ok - $3"; pass=$((pass+1)); else echo "not ok - $3 (got '$1', want '$2')"; fail=$((fail+1)); fi; }
q() { $PSQL -c "$1" 2>&1 | grep -v '^$' | tail -1; }
as() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false);"; }
new_pet() { q "with p as (insert into public.pets(id, created_by, name, species) values (gen_random_uuid(), '$1', 'RO09 pet', 'dog') returning id)
  insert into public.guardianships(pet_id, guardian_id, relationship, status, start_reason) select id, '$1', 'primary', 'active', 'onboarding' from p returning pet_id"; }

$PSQL <<SQL >/dev/null
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values ('$ORG', '$OWNER', 'pet_business', 'pet_business', 'RO09 Concurrency Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values ('$ORG', '$OWNER', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select '$ORG', s, 'active', '$OWNER', '$OWNER' from unnest(array['pets', 'people']) s;
SQL
publish() { # side, limits json -> offer id
  local v
  v=$(q "$(as $OWNER) select offer_version_id from public.create_structured_offer('$ORG', '$1', '{\"title\":\"RO09\",\"summary\":\"S\",\"terms\":\"T\",
    \"redemption_instructions\":\"Ask\",\"open_ended\":true,\"standard_price_minor\":5000,\"scope\":{\"kind\":\"all\"},\"reward_form\":\"greater_value\",
    \"benefits\":{\"standard\":{\"kind\":\"percent_off\",\"percent_bps\":1000},\"certified\":{\"kind\":\"percent_off\",\"percent_bps\":2000}}}'::jsonb || '$2')")
  publish_version "$v"
  q "select offer_id from public.offer_versions where id = '$v'"
}
publish_version() {
  $PSQL -c "$(as $OWNER) select public.acknowledge_structured_offer_terms('$1', (select draft_revision from public.offer_versions where id = '$1'));" \
        -c "$(as $OWNER) select public.publish_structured_offer('$1', (select draft_revision from public.offer_versions where id = '$1'));" >/dev/null
}
# race <offer> <user1> <pet1> <user2> <pet2>: prints the second claim's error
race() {
  $PSQL -c "begin; $(as "$2") select 1 from public.claim_structured_offer('$1', $3); select pg_sleep(2); commit;" >/dev/null 2>&1 &
  local first=$!
  $PSQL -c "select pg_sleep(0.7); $(as "$4") select 1 from public.claim_structured_offer('$1', $5);" 2>&1 |
    grep -oE 'no longer available|Per-user claim limit reached|Per-pet claim limit reached' | head -1
  wait $first
}
claims() { q "select count(*) from public.offer_claims where offer_id = '$1'"; }

PA=$(new_pet $A); PA2=$(new_pet $A); PB=$(new_pet $B)
q "insert into public.guardianships(pet_id, guardian_id, relationship, status, start_reason) values ('$PA', '$B', 'co_guardian', 'active', 'invitation')" >/dev/null

# The total limit counts redemptions: both claim, the first counter wins.
code() { q "$(as "$2") select redeem_code from public.claim_structured_offer('$1', '$3')"; }
redemptions() { q "select count(*) from public.redemptions where offer_id = '$1'"; }
O=$(publish pets '{"availability_limit":1}')
C1=$(code "$O" $A "$PA"); C2=$(code "$O" $B "$PB")
$PSQL -c "$(as $OWNER) select 1 from public.validate_redemption_code('$C1'); select 1 from public.validate_redemption_code('$C2');" >/dev/null
$PSQL -c "begin; $(as $OWNER) select public.confirm_redemption('$C1'); select pg_sleep(2); commit;" >/dev/null 2>&1 &
first=$!
check "$($PSQL -c "select pg_sleep(0.7); $(as $OWNER) select public.confirm_redemption('$C2');" 2>&1 | grep -oE 'Every use of this offer is gone|deadlock' | head -1)" "Every use of this offer is gone" "two counters race for the last use: the second is refused"
wait $first
check "$(claims "$O") $(redemptions "$O")" "2 1" "two claims, one redemption"

O=$(publish pets '{"per_guardian_limit":1}')
check "$(race "$O" $A "'$PA'" $A "'$PA2'")" "Per-user claim limit reached" "one account races with two pets: the account limit holds"
check "$(claims "$O")" "1" "only one claim is stored"

O=$(publish pets '{"per_pet_limit":1}')
check "$(race "$O" $A "'$PA'" $B "'$PA'")" "Per-pet claim limit reached" "two Guardians race for the same pet: the pet limit holds"
check "$(claims "$O")" "1" "only one claim is stored"

O=$(publish people '{"per_guardian_limit":1}')
check "$(race "$O" $A null $A null)" "Per-user claim limit reached" "one account races on a People offer: the account limit holds"
check "$(claims "$O")" "1" "only one claim is stored"

# A redemption on the old version commits while a new version is being published.
O=$(publish pets '{"availability_limit":1}')
C1=$(code "$O" $A "$PA")
V=$(q "$(as $OWNER) select offer_version_id from public.start_structured_offer_revision('$O')")
$PSQL -c "begin; $(as $OWNER) select 1 from public.validate_redemption_code('$C1'); select public.confirm_redemption('$C1'); select pg_sleep(2); commit;" >/dev/null 2>&1 &
first=$!
sleep 0.7; publish_version "$V"; wait $first
check "$(q "select current_version_id = '$V' from public.offers where id = '$O'")" "t" "the revision is live after the redemption"
check "$($PSQL -c "$(as $B) select 1 from public.claim_structured_offer('$O', '$PB')" 2>&1 | grep -oE 'no longer available' | head -1)" "no longer available" "the use made during the revision still counts"

echo "# multi-session: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
