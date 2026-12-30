-- RO-09 part 2 (#582): lost codes, what the counter sees, and reversals.
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): Guardian A 10..01, Guardian B 10..02, business owner 10..06,
-- counter staff (member) 10..07, another business's owner 10..03.
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d0b0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'RO09b Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d0b0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2d0b0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d0b0000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
update public.profiles set full_name = 'Casey Counter' where id = '10000000-0000-0000-0000-000000000007';
create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.code(p_k text) returns text language sql as $$ select code from t where k = p_k $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
insert into t(k, id) select 'v1', offer_version_id from public.create_structured_offer('2d0b0000-0000-4000-8000-000000000001', 'people',
  '{"title":"Family dinner","summary":"S","terms":"Dine in only.","redemption_instructions":"Take it off the bill.","disclosure":"One per table.",
    "open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value","per_guardian_limit":1,"availability_limit":5,
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
insert into t(k, id) select 'offer', offer_id from public.offer_versions where id = pg_temp.id('v1');
select public.acknowledge_structured_offer_terms(pg_temp.id('v1'), (select draft_revision from public.offer_versions where id = pg_temp.id('v1')));
select public.publish_structured_offer(pg_temp.id('v1'), (select draft_revision from public.offer_versions where id = pg_temp.id('v1')));

-- A new code ---------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.reissue_claim_code(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.business_redemptions(integer)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.validate_redemption_code(text)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.reverse_redemption(uuid,text)', 'EXECUTE'), 'anonymous callers can use none of these');
select pg_temp.act(1);
insert into t select 'first', claim_id, redeem_code from public.claim_structured_offer(pg_temp.id('offer'));
select is((select redeem_code from public.guardian_claim_code(pg_temp.id('first'))), pg_temp.code('first'), 'the Guardian can open the code again');
select is((select redeem_code from public.guardian_claim_code(pg_temp.id('first'))), pg_temp.code('first'), 'any number of times');
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('first'))$$, '23514', 'This code can be opened any time, so it is not replaced', 'so it is never replaced');
select pg_temp.act(2);
select throws_ok($$select * from public.guardian_claim_code(pg_temp.id('first'))$$, '42501', 'Claim not found', 'another Guardian cannot open it');
select pg_temp.act(6);
select throws_ok($$select * from public.guardian_claim_code(pg_temp.id('first'))$$, '42501', 'Claim not found', 'nor can the business');
select results_eq($$select claim_id, display_state, redeem_code from public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001')$$,
  $$select pg_temp.id('first'), 'claimed'::text, null::text$$, 'which sees the claim but not its code');

-- How the code is kept.
set local role postgres;
select ok((select t.sealed_code is not null and position(replace(pg_temp.code('first'), '-', '')::bytea in t.sealed_code) = 0
  from private.secure_tokens t where t.target_id = pg_temp.id('first')), 'the code is stored encrypted');
select ok(not exists (
  select 1 from unnest(array['private.offer_code_key()', 'private.ensure_offer_code_key()', 'private.seal_offer_code(uuid,text)', 'private.open_offer_code(uuid)',
      'private.claim_code_row(uuid,uuid,text)', 'private.short_guardian_name(text,text,text)']) f
  cross join unnest(array['anon', 'authenticated']) r where has_function_privilege(r, f, 'EXECUTE')), 'no API role can run the code helpers');
select ok(not has_table_privilege('authenticated', 'private.secure_tokens', 'SELECT') and not has_table_privilege('authenticated', 'vault.decrypted_secrets', 'SELECT')
  and not has_table_privilege('anon', 'vault.decrypted_secrets', 'SELECT'), 'or read the stored codes or the key');
insert into t(k, id) values ('copied', gen_random_uuid());
insert into private.secure_tokens(id, purpose, token_digest, sealed_code, target_type, target_id, expires_at)
select pg_temp.id('copied'), 'guardian_redemption', 'ro09b-copied', private.seal_offer_code(gen_random_uuid(), 'AAAA2222'), 'offer_claim', pg_temp.id('first'), now() + interval '1 day';
insert into t(k, id) select 'own_token', token_id from public.offer_claims where id = pg_temp.id('first');
update public.offer_claims set token_id = pg_temp.id('copied') where id = pg_temp.id('first');
select is(private.open_offer_code(pg_temp.id('first')), null, 'a code sealed for another claim does not open');
update public.offer_claims set token_id = pg_temp.id('own_token') where id = pg_temp.id('first');
delete from private.secure_tokens where id = pg_temp.id('copied');

-- A code from before #607 has only its digest: one new code, once.
update private.secure_tokens set sealed_code = null where target_id = pg_temp.id('first');
set local role authenticated;
select pg_temp.act(1);
select results_eq($$select claim_id, redeem_code from public.guardian_claim_code(pg_temp.id('first'))$$,
  $$select pg_temp.id('first'), null::text$$, 'an older code cannot be shown');
insert into t select 'second', claim_id, redeem_code from public.reissue_claim_code(pg_temp.id('first'));
select is((select redeem_code from public.guardian_claim_code(pg_temp.id('first'))), pg_temp.code('second'), 'its one new code can be opened any time');
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('first'))$$, '23514', 'This code can be opened any time, so it is not replaced', 'and is not replaced again');
select is(pg_temp.id('second'), pg_temp.id('first'), 'the new code belongs to the same claim');
select isnt(pg_temp.code('second'), pg_temp.code('first'), 'and is a different code');
select matches(pg_temp.code('second'), '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$', 'in the short format');
select is((select count(*)::integer from public.offer_claims where offer_id = pg_temp.id('offer')), 1, 'no second claim is made');
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.id('offer')), 5, 'a claim holds none of the quantity');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.id('offer'))$$, '23514', 'Per-user claim limit reached', 'the limit still holds');
select results_eq($$select expires_at, status from public.offer_claims where id = pg_temp.id('first')$$,
  $$select expires_at, 'claimed'::text from public.offer_claim_details(pg_temp.id('first'))$$, 'the claim keeps its expiry and state');
select pg_temp.act(2);
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('first'))$$, '42501', 'Claim not found', 'another Guardian cannot replace the code');
select pg_temp.act(6);
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('first'))$$, '42501', 'Claim not found', 'nor can the business');
select throws_ok($$select * from public.reissue_claim_code(gen_random_uuid())$$, '42501', 'Claim not found', 'an unknown claim gets the same answer');

-- The counter --------------------------------------------------------------------------------------
select pg_temp.act(7);
select is_empty($$select * from public.validate_redemption_code(pg_temp.code('first'))$$, 'the old code stops working');
select results_eq($$select claim_id, offer_title, offer_terms, redemption_instructions, offer_disclosure, scope_kind, tier_applied, benefit->>'percent_bps'
    from public.validate_redemption_code(pg_temp.code('second'))$$,
  $$select pg_temp.id('first'), 'Family dinner'::text, 'Dine in only.'::text, 'Take it off the bill.'::text, 'One per table.'::text, 'all'::text,
      'standard'::text, '1000'::text$$, 'the new code shows the staff the terms and benefit as claimed');
select ok(true
  and pg_get_function_result('public.validate_redemption_code(text)'::regprocedure) !~* 'guardian|pet_name|pet_id|adoption|email',
  'the counter read names no Guardian, pet or adoption');

-- The business edits the offer; the counter still sees the claimed words.
select pg_temp.act(6);
insert into t(k, id) select 'v2', offer_version_id from public.start_structured_offer_revision(pg_temp.id('offer'));
select public.save_structured_offer_draft(pg_temp.id('v2'), (select draft_revision from public.offer_versions where id = pg_temp.id('v2')), '{"terms":"Weekdays only."}');
select public.acknowledge_structured_offer_terms(pg_temp.id('v2'), (select draft_revision from public.offer_versions where id = pg_temp.id('v2')));
select public.publish_structured_offer(pg_temp.id('v2'), (select draft_revision from public.offer_versions where id = pg_temp.id('v2')));
select pg_temp.act(7);
select is((select offer_terms from public.validate_redemption_code(pg_temp.code('second'))), 'Dine in only.', 'a later edit does not change a claim''s terms');
select throws_ok($$select * from public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001')$$, '42501', 'Not authorized', 'counter staff get no list of claims');
insert into t(k, id) select 'redemption', public.confirm_redemption(pg_temp.code('second'));
select throws_ok($$select public.confirm_redemption(pg_temp.code('second'))$$, 'P0001', 'Code is invalid, expired, or already used', 'a code is used once');
select pg_temp.act(1);
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('first'))$$, '23514', 'This claim is no longer open', 'a used claim gets no new code');
select is((select redeem_code from public.guardian_claim_code(pg_temp.id('first'))), pg_temp.code('second'), 'the Guardian can still open a used code');
set local role postgres;
update public.profiles set full_name = 'Jamie Lee Rivera', first_name = null, last_name = null where id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.act(6);
select results_eq($$select guardian_name, pet_name, offer_title, display_state, redeem_code, redeemed_at is not null
    from public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001')$$,
  $$select 'Jamie R.'::text, null::text, 'Family dinner'::text, 'redeemed'::text, pg_temp.code('second'), true$$,
  'once used, the business sees the code, a first name and a last initial');
select pg_temp.act(3);
select throws_ok($$select * from public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001')$$, '42501', 'Not authorized', 'another business sees none of it');
select pg_temp.act(1);

-- Reversal -----------------------------------------------------------------------------------------
select throws_ok($$select public.reverse_redemption(pg_temp.id('redemption'), 'Changed my mind')$$, '42501', 'Not authorized', 'the Guardian cannot reverse');
select throws_ok($$select * from public.redemptions where false; select public.reverse_redemption(gen_random_uuid(), 'x')$$, '42501', null, 'an unknown redemption gets the same answer');
select pg_temp.act(3);
select throws_ok($$select public.reverse_redemption(pg_temp.id('redemption'), 'Not mine')$$, '42501', 'Not authorized', 'another business cannot reverse');
select is((select count(*)::integer from public.business_redemptions() where redemption_id = pg_temp.id('redemption')), 0, 'or see it');
select pg_temp.act(7);
select throws_ok($$select public.reverse_redemption(pg_temp.id('redemption'), 'Wrong table')$$, '42501', 'Not authorized', 'counter staff cannot reverse');
select is((select count(*)::integer from public.business_redemptions()), 0, 'and get no list');
select pg_temp.act(6);
select throws_ok($$select * from public.business_redemptions(0)$$, '22023', 'Limit must be between 1 and 100', 'the list has a sane limit');
select throws_ok($$select public.reverse_redemption(pg_temp.id('redemption'), '  ')$$, '22023', 'Give a reason of 3 to 300 characters', 'a reversal needs a reason');
select results_eq($$select status, business_name, offer_title, tier_applied, confirmed_by_name, reversed_at is null from public.business_redemptions()$$,
  $$values ('confirmed'::text, 'RO09b Shop'::text, 'Family dinner'::text, 'standard'::text, 'Casey Counter'::text, true)$$, 'the owner sees who marked it used');
select lives_ok($$select public.reverse_redemption(pg_temp.id('redemption'), ' Wrong table ')$$, 'the owner reverses it');
select results_eq($$select status, reversal_reason, reversed_at is not null from public.business_redemptions()$$,
  $$values ('reversed'::text, 'Wrong table'::text, true)$$, 'the list shows the reversal and its reason');
select throws_ok($$select public.reverse_redemption(pg_temp.id('redemption'), 'Again')$$, 'P0001', 'Only confirmed redemptions can be reversed', 'it is reversed once');
select is_empty($$select * from public.validate_redemption_code(pg_temp.code('second'))$$, 'the used code stays used');
select pg_temp.act(1);
select is((select display_state from public.pawsport_offer_history() where claim_id = pg_temp.id('first')), 'reversed', 'the Guardian sees the reversal');

set local role postgres;
select results_eq($$select actor_id, context->>'claim_id', context->>'organization_id' from private.audit_events
    where action = 'redemption.reverse' and target_id = pg_temp.id('redemption')$$,
  $$select '10000000-0000-0000-0000-000000000006'::uuid, pg_temp.id('first')::text, '2d0b0000-0000-4000-8000-000000000001'::text$$, 'the reversal is audited');
select is((select count(*)::integer from private.audit_events where action = 'offer_claim.code_reissued' and target_id = pg_temp.id('first')), 1, 'the new code is audited');
select results_eq($$select private.short_guardian_name('Ana', 'de Luca', 'x'), private.short_guardian_name(null, null, 'Cher'), private.short_guardian_name('', '', ''),
    private.short_guardian_name(null, null, 'jo@example.invalid'), private.short_guardian_name('Jamie Rivera', 'Rivera', null),
    private.short_guardian_name('Jamie  Rivera', '', 'x'), private.short_guardian_name(null, null, '2485550100')$$,
  $$values ('Ana D.'::text, 'Cher'::text, 'Guardian'::text, 'Guardian'::text, 'Jamie R.'::text, 'Jamie R.'::text, 'Guardian'::text)$$, 'the short name never shows a full last name or an email');

-- Paging and expired claims ------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act(2);
insert into t select 'b', claim_id, redeem_code from public.claim_structured_offer(pg_temp.id('offer'));
set local role postgres;
update public.offer_claims set claimed_at = now() - interval '1 hour', expires_at = now() - interval '1 minute' where id = pg_temp.id('b');
update private.secure_tokens set sealed_code = null where target_id = pg_temp.id('b');
set local role authenticated;
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('b'))$$, '23514', 'This claim is no longer open', 'an expired claim gets no new code');
select pg_temp.act(6);
select is((select claim_id from public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001', 1)), pg_temp.id('first'), 'the newest claim comes first');
select results_eq($$select n.claim_id, n.display_state, n.redeem_code from public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001', 1) f
    cross join lateral public.business_offer_claims('2d0b0000-0000-4000-8000-000000000001', 5, f.claimed_at, f.claim_id) n$$,
  $$select pg_temp.id('b'), 'expired'::text, null::text$$, 'the next page follows without gaps or repeats');

set local role postgres;
select is(array[private.short_guardian_name('Rivera, Jamie', null, null), private.short_guardian_name(null, null, 'Rivera, Jamie'),
  private.short_guardian_name(null, 'Rivera', 'Rivera'), private.short_guardian_name(null, 'Rivera', 'Jamie Rivera')],
  array['Guardian', 'Guardian', 'Guardian', 'Jamie R.'], 'a last name typed first is never shown');
set local role authenticated;
select pg_temp.act(6);

-- Marking a claim used from the list, without its code ---------------------------------------------
select throws_ok($$select public.mark_claim_redeemed(pg_temp.id('b'))$$, '23514', 'This claim is no longer open', 'an expired claim cannot be marked used');
select throws_ok($$select public.mark_claim_redeemed(gen_random_uuid())$$, '42501', 'Claim not found', 'nor an unknown one');
set local role postgres;
update public.offer_claims set expires_at = now() + interval '5 days' where id = pg_temp.id('b');
update private.secure_tokens set expires_at = now() + interval '5 days' where target_id = pg_temp.id('b');
set local role authenticated;
select pg_temp.act(7);
select throws_ok($$select public.mark_claim_redeemed(pg_temp.id('b'))$$, '42501', 'Claim not found', 'counter staff still need the code');
select pg_temp.act(3);
select throws_ok($$select public.mark_claim_redeemed(pg_temp.id('b'))$$, '42501', 'Claim not found', 'another business cannot mark it');
set local role postgres;
update public.organizations set status = 'suspended' where id = '2d0b0000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act(6);
select throws_like($$select public.mark_claim_redeemed(pg_temp.id('b'))$$, 'This business is paused%', 'a paused business cannot mark it');
set local role postgres;
update public.organizations set status = 'active' where id = '2d0b0000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act(6);
select lives_ok($$select public.mark_claim_redeemed(pg_temp.id('b'))$$, 'the owner marks it used without the code');
select throws_ok($$select public.mark_claim_redeemed(pg_temp.id('b'))$$, '23514', 'This claim is no longer open', 'only once');
set local role postgres;
select is((select verification_method from public.redemptions where claim_id = pg_temp.id('b') and status = 'confirmed'), 'claimed_list', 'the record says how');
select ok((select used_at is not null from private.secure_tokens where target_id = pg_temp.id('b') and revoked_at is null), 'and its code is used');

select * from finish();
rollback;
