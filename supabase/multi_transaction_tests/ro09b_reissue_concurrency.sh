#!/usr/bin/env bash
# RO-09 part 2 (#582, #607): the one new code of an older claim racing with redemption and with itself, which
# pgTAP (one transaction) cannot test. Run ONLY against a disposable local
# database after migrations and seed; it commits synthetic rows.
# usage: PSQL="docker exec -i <db-container> psql -U postgres -X -q -At" ./ro09b_reissue_concurrency.sh
set -uo pipefail
PSQL=${PSQL:?set PSQL to a psql command for a disposable database}
OWNER=10000000-0000-0000-0000-000000000006
A=10000000-0000-0000-0000-000000000001
ORG=$($PSQL -c "select gen_random_uuid()")
pass=0; fail=0
check() { if [ "$1" = "$2" ]; then echo "ok - $3"; pass=$((pass+1)); else echo "not ok - $3 (got '$1', want '$2')"; fail=$((fail+1)); fi; }
q() { $PSQL -c "$1" 2>&1 | grep -v '^$' | tail -1; }
as() { echo "set role authenticated; select set_config('request.jwt.claim.sub', '$1', false);"; }

$PSQL <<SQL >/dev/null
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values ('$ORG', '$OWNER', 'pet_business', 'pet_business', 'RO09b Concurrency Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values ('$ORG', '$OWNER', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values ('$ORG', 'people', 'active', '$OWNER', '$OWNER');
SQL
V=$(q "$(as $OWNER) select offer_version_id from public.create_structured_offer('$ORG', 'people', '{\"title\":\"RO09b\",\"summary\":\"S\",\"terms\":\"T\",
  \"redemption_instructions\":\"Ask\",\"open_ended\":true,\"standard_price_minor\":5000,\"scope\":{\"kind\":\"all\"},\"reward_form\":\"greater_value\",
  \"benefits\":{\"standard\":{\"kind\":\"percent_off\",\"percent_bps\":1000},\"certified\":{\"kind\":\"percent_off\",\"percent_bps\":2000}}}')")
$PSQL -c "$(as $OWNER) select public.acknowledge_structured_offer_terms('$V', (select draft_revision from public.offer_versions where id = '$V'));" \
      -c "$(as $OWNER) select public.publish_structured_offer('$V', (select draft_revision from public.offer_versions where id = '$V'));" >/dev/null
O=$(q "select offer_id from public.offer_versions where id = '$V'")
# An older claim: its code was stored only as a digest.
claim() {
  local r; r=$(q "$(as $A) select claim_id || ' ' || redeem_code from public.claim_structured_offer('$O')")
  q "update private.secure_tokens set sealed_code = null where target_id = '${r%% *}'" >/dev/null
  echo "$r"
}
live() { q "select count(*) from private.secure_tokens where target_id = '$1' and revoked_at is null and used_at is null"; }
redemptions() { q "select count(*) from public.redemptions where claim_id = '$1'"; }

# The counter confirms first; the Guardian's new code must be refused.
read -r C CODE <<<"$(claim)"
$PSQL -c "begin; $(as $OWNER) select 1 from public.validate_redemption_code('$CODE'); select public.confirm_redemption('$CODE'); select pg_sleep(2); commit;" >/dev/null 2>&1 &
check "$($PSQL -c "select pg_sleep(0.7); $(as $A) select 1 from public.reissue_claim_code('$C');" 2>&1 | grep -oE 'no longer open|deadlock' | head -1)" "no longer open" "a code being redeemed is not replaced"
wait
check "$(redemptions "$C") $(live "$C")" "1 0" "one redemption, no live code"

# The Guardian replaces it first; the old code must not redeem.
read -r C CODE <<<"$(claim)"
$PSQL -c "$(as $OWNER) select 1 from public.validate_redemption_code('$CODE');" >/dev/null
$PSQL -c "begin; $(as $A) select 1 from public.reissue_claim_code('$C'); select pg_sleep(2); commit;" >/dev/null 2>&1 &
check "$($PSQL -c "select pg_sleep(0.7); $(as $OWNER) select public.confirm_redemption('$CODE');" 2>&1 | grep -oE 'Code is invalid|deadlock' | head -1)" "Code is invalid" "a replaced code cannot be confirmed, even after it was checked"
wait
check "$(redemptions "$C") $(live "$C")" "0 1" "no redemption, one live code"

# Two devices ask at once: one new code, and the second is told to open it.
read -r C CODE <<<"$(claim)"
$PSQL -c "begin; $(as $A) select 1 from public.reissue_claim_code('$C'); select pg_sleep(2); commit;" >/dev/null 2>&1 &
check "$($PSQL -c "select pg_sleep(0.7); $(as $A) select 1 from public.reissue_claim_code('$C');" 2>&1 | grep -oE 'can be opened any time|deadlock' | head -1)" "can be opened any time" "the second request gets no second code"
wait
check "$(live "$C")" "1" "one live code"

echo "passed $pass, failed $fail"
[ "$fail" -eq 0 ]
