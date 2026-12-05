#!/usr/bin/env bash
# N1 L3 successor (#253): multi-session checks that pgTAP (one transaction) cannot do.
# Run ONLY against a disposable local database after migrations; it commits
# synthetic rows. usage: PSQL="docker exec -i <db-container> psql -U postgres -X -q -At" ./n1_l3_concurrency.sh
set -uo pipefail
PSQL=${PSQL:?set PSQL to a psql command for a disposable database}
ORG=3f000000-0000-4000-8000-0000000000c1
OWNER=10000000-0000-0000-0000-000000000006
AS_OWNER="set role authenticated; select set_config('request.jwt.claim.sub', '$OWNER', false);"
# Since the R1 cutover (20261205170000) clients cannot write the profile tables
# directly; the remaining direct writers are server-side, so C2 and C3 use service_role.
AS_SERVER="set role service_role;"
pass=0; fail=0
check() { if [ "$1" = "$2" ]; then echo "ok - $3"; pass=$((pass+1)); else echo "not ok - $3 (got '$1', want '$2')"; fail=$((fail+1)); fi; }
q() { $PSQL -c "$1" 2>&1 | grep -v '^$' | tail -1; }
qerr() { $PSQL -c "$1" 2>&1 | grep -oE 'changed since it was read|states the revision it read' | head -1; }
rev() { q "select updated_at from public.organization_partner_profiles where organization_id = '$ORG'"; }

$PSQL <<SQL >/dev/null
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values ('$ORG', '$OWNER', 'pet_business', 'pet_business', 'N1 Concurrency Biz', 'active', false) on conflict do nothing;
insert into public.organization_memberships(organization_id, user_id, role, status)
values ('$ORG', '$OWNER', 'owner', 'active') on conflict do nothing;
SQL
q "$AS_OWNER select profile_updated_at from public.save_partner_profile('$ORG', '{\"public_description\":\"Concurrency\"}', null)" >/dev/null
T0=$(rev)

# C1: two saves with the same token: exactly one wins, the other is stale.
( $PSQL -c "begin; $AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_about\":\"A\"}', '$T0'); select pg_sleep(2); commit;" >/dev/null 2>&1 ) &
A=$!
B=$($PSQL -c "select pg_sleep(0.7); $AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_about\":\"B\"}', '$T0');" 2>&1 | grep -oE '40001|changed since it was read' | head -1)
wait $A
check "$B" "changed since it was read" "C1: the second concurrent save with the same token waits, then is refused as stale"
check "$(q "select public_about from public.organization_partner_profiles where organization_id = '$ORG'")" "A" "C1: only the first save's change is stored"

# C2: a direct server-side section write during a save waits for it, then makes the token
# that save returned stale (the save's own token, not the one it replaced).
T1=$(rev)
TOKFILE=$(mktemp)
( $PSQL -c "begin; $AS_OWNER select profile_updated_at from public.save_partner_profile('$ORG', '{\"public_about\":\"C2\"}', '$T1'); select pg_sleep(2); commit;" 2>/dev/null | grep -E '^[0-9]{4}-' | head -1 > "$TOKFILE" ) &
A=$!
$PSQL -c "select pg_sleep(0.7)" -c "$AS_SERVER insert into public.organization_social_links(organization_id, platform, url) values ('$ORG', 'instagram', 'https://instagram.com/c2');" >/dev/null 2>&1
wait $A
TRPC=$(cat "$TOKFILE"); rm -f "$TOKFILE"
T2=$(rev)
check "$([ -n "$TRPC" ] && echo yes)" "yes" "C2: the concurrent save returned a token"
check "$(q "select '$T2'::timestamptz > '$TRPC'::timestamptz")" "t" "C2: the legacy write advanced the revision past the save's returned token"
R=$(qerr "$AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_about\":\"stale after legacy write\"}', '$TRPC')")
check "$R" "changed since it was read" "C2: the save's returned token is stale after the legacy write"
check "$(q "select count(*) from public.organization_social_links where organization_id = '$ORG'")" "1" "C2: the legacy write still succeeded after waiting"

# C3: a direct server-side delete during a save waits, then a save from the old token cannot re-create the row.
T3=$(rev)
( $PSQL -c "begin; $AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_about\":\"C3\"}', '$T3'); select pg_sleep(2); commit;" >/dev/null 2>&1 ) &
A=$!
$PSQL -c "select pg_sleep(0.7); $AS_SERVER delete from public.organization_partner_profiles where organization_id = '$ORG';" >/dev/null 2>&1
wait $A
R=$(qerr "$AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_about\":\"stale recreate\"}', '$T3')")
check "$R" "changed since it was read" "C3: a save from a token read before a concurrent delete is refused"
check "$(q "select count(*) from public.organization_partner_profiles where organization_id = '$ORG'")" "0" "C3: the deleted profile was not re-created"

# C4: two concurrent creates (null token): one creates, the other gets L3's stale-for-create error.
( $PSQL -c "begin; $AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_description\":\"first\"}', null); select pg_sleep(2); commit;" >/dev/null 2>&1 ) &
A=$!
B=$($PSQL -c "select pg_sleep(0.7); $AS_OWNER select 1 from public.save_partner_profile('$ORG', '{\"public_description\":\"second\"}', null);" 2>&1 | grep -oE 'states the revision it read' | head -1)
wait $A
check "$B" "states the revision it read" "C4: a concurrent second create gets the error M3 treats as stale"
check "$(q "select public_description from public.organization_partner_profiles where organization_id = '$ORG'")" "first" "C4: only the first create is stored"

echo "# multi-session: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
