-- D5 (#403): short redemption codes, business-scoped verification, limited attempts,
-- and the claim-details read. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- Business R (owner: user 6, member: user 7). User 3 works for another business.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2db00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'D5 Code Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2db00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2db00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2db00000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
update public.pets set primary_photo_path = 'pets/demo-a.jpg' where id = '30000000-0000-0000-0000-000000000001';
create temp table t_ids(k text primary key, v uuid);
create temp table t_claims(k text primary key, claim_id uuid, code text, r jsonb);
grant all on t_ids, t_claims to authenticated;

create function pg_temp.publish(p_k text, p_draft jsonb) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('2db00000-0000-4000-8000-000000000001', 'pets',
    jsonb_build_object('summary', 'S', 'terms', 'T', 'redemption_instructions', 'Say the code',
      'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                     'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))) || p_draft);
  insert into t_ids values (p_k, (select offer_id from public.offer_versions where id = v));
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
create function pg_temp.claim(p_k text, p_offer text, p_pet uuid default null) returns void language sql as $$
  insert into t_claims select p_k, c.claim_id, c.redeem_code, to_jsonb(c)
  from public.claim_structured_offer((select v from t_ids where k = p_offer), p_pet) c
$$;
create function pg_temp.code(p_k text) returns text language sql as $$ select code from t_claims where k = p_k $$;
create function pg_temp.validated(p_code text) returns integer language sql as $$
  select count(*)::integer from public.validate_redemption_code(p_code)
$$;
grant execute on function pg_temp.publish(text, jsonb), pg_temp.claim(text, text, uuid), pg_temp.code(text),
  pg_temp.validated(text) to authenticated;

-- Code helpers
select ok((select bool_and(c ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$')
           from (select private.d5_new_redeem_code() c from generate_series(1, 1000)) g),
  'new codes are 8 characters from the unambiguous alphabet');
select is((select count(distinct ch)::integer
           from (select private.d5_new_redeem_code() c from generate_series(1, 1000)) g,
                regexp_split_to_table(g.c, '') ch), 31, 'every alphabet character is used');
select is(private.d5_redeem_digest(' abcd-efgh '), encode(extensions.digest('ABCDEFGH', 'sha256'), 'hex'),
  'codes are case-insensitive and the hyphen and spaces are optional');
select is(private.d5_redeem_digest('ABCD-EF0H'), null, 'a code with an ambiguous character is not a code');
select is(private.d5_redeem_digest(upper(repeat('ab12', 16))), encode(extensions.digest(repeat('ab12', 16), 'sha256'), 'hex'),
  'legacy 64-hex codes keep their digest in any case');

-- Guardian A claims: one open-ended offer and one dated offer, both for a pet.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select pg_temp.publish('main', '{"title":"Open bath","open_ended":true}');
select pg_temp.publish('dated', '{"title":"Dated bath","ends_at":"2099-06-01T00:00:00Z"}');
select pg_temp.publish('legacy', '{"title":"Legacy bath","open_ended":true}');
select pg_temp.publish('limit', '{"title":"Limit bath","open_ended":true}');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select pg_temp.claim('main', 'main', '30000000-0000-0000-0000-000000000001');
select pg_temp.claim('dated', 'dated', '30000000-0000-0000-0000-000000000001');
select pg_temp.claim('limit', 'limit', '30000000-0000-0000-0000-000000000001');
select ok(pg_temp.code('main') ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$',
  'the claim returns the code as XXXX-XXXX');
select results_eq($$select r->>'pet_name', r->>'pet_photo_path', (r->>'offer_open_ended')::boolean, r->>'offer_ends_at'
                    from t_claims where k = 'main'$$,
  $$values ('Demo Pet A'::text, 'pets/demo-a.jpg'::text, true, null::text)$$,
  'the claim result names the pet, its photo and the No expiration choice');
select results_eq($$select r->>'pet_name', (r->>'offer_open_ended')::boolean, (r->>'offer_ends_at')::timestamptz
                    from t_claims where k = 'dated'$$,
  $$values ('Demo Pet A'::text, false, '2099-06-01T00:00:00Z'::timestamptz)$$, 'the claim result gives the offer''s end date');

set local role postgres;
select is((select t.token_digest from private.secure_tokens t join public.offer_claims c on c.token_id = t.id
           where c.id = (select claim_id from t_claims where k = 'main')),
  encode(extensions.digest(replace(pg_temp.code('main'), '-', ''), 'sha256'), 'hex'), 'only the digest of the code is stored');

-- Claim details for the claim's Guardian only.
set local role authenticated;
select results_eq($$select pet_name, pet_photo_path, offer_open_ended, offer_ends_at, offer_title, business_name, redemption_instructions
                    from public.offer_claim_details((select claim_id from t_claims where k = 'main'))$$,
  $$values ('Demo Pet A'::text, 'pets/demo-a.jpg'::text, true, null::timestamptz, 'Open bath'::text, 'D5 Code Shop'::text, 'Say the code'::text)$$,
  'the Guardian reads the claim details');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.offer_claim_details((select claim_id from t_claims where k = 'main'))), 0,
  'another Guardian reads nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.offer_claim_details((select claim_id from t_claims where k = 'main'))), 0,
  'the business does not read Guardian claim details');
select ok(not has_function_privilege('anon', 'public.offer_claim_details(uuid)', 'EXECUTE'), 'anonymous callers cannot read claim details');

-- Pet fields follow current guardianship.
set local role postgres;
update public.guardianships set status = 'ended', ended_at = now()
where pet_id = '30000000-0000-0000-0000-000000000001' and guardian_id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select pet_name, pet_photo_path, offer_title from public.offer_claim_details((select claim_id from t_claims where k = 'main'))$$,
  $$values (null::text, null::text, 'Open bath'::text)$$, 'a former Guardian no longer sees the pet');

-- The business validates, then confirms.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is(pg_temp.validated(pg_temp.code('main')), 0, 'another business cannot validate the code');
select throws_ok($$select public.confirm_redemption(pg_temp.code('main'))$$,
  'P0001', 'Code is invalid, expired, or already used', 'another business cannot confirm it, and learns nothing');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select public.confirm_redemption(pg_temp.code('main'))$$,
  'P0001', 'Code is invalid, expired, or already used', 'a code must be validated before it is confirmed');
select is(pg_temp.validated(lower(replace(pg_temp.code('main'), '-', ''))), 1, 'the business validates the code in lower case without the hyphen');
select lives_ok($$select public.confirm_redemption(lower(pg_temp.code('main')))$$, 'the business confirms the validated code');
select is((select status from public.offer_claims where id = (select claim_id from t_claims where k = 'main')), 'utilized',
  'the claim is utilized');
select is(pg_temp.validated(pg_temp.code('main')), 0, 'a used code no longer validates');

-- A member validated code does not let another user confirm it.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select is(pg_temp.validated(pg_temp.code('dated')), 1, 'a business member validates a code');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select public.confirm_redemption(pg_temp.code('dated'))$$,
  'P0001', 'Code is invalid, expired, or already used', 'confirmation needs the confirming user''s own validation');

-- Legacy 64-hex codes keep working until used or expired.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select pg_temp.claim('legacy', 'legacy', '30000000-0000-0000-0000-000000000002');
set local role postgres;
update private.secure_tokens set token_digest = encode(extensions.digest(repeat('ab12', 16), 'sha256'), 'hex')
where id = (select token_id from public.offer_claims where id = (select claim_id from t_claims where k = 'legacy'));
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is(pg_temp.validated(upper(repeat('ab12', 16))), 1, 'a legacy code still validates');
select lives_ok($$select public.confirm_redemption(repeat('ab12', 16))$$, 'a legacy code still confirms');

-- Audit trail
set local role postgres;
select is((select count(*)::integer from private.audit_events
           where action = 'redemption.code_checked' and target_id = (select claim_id from t_claims where k = 'main')
             and actor_id = '10000000-0000-0000-0000-000000000006'), 1, 'a validated code is recorded');
select ok((select context->'organization_ids' ? '20000000-0000-0000-0000-000000000001' and context->>'format' = 'short'
           from private.audit_events where action = 'redemption.code_rejected'
             and actor_id = '10000000-0000-0000-0000-000000000003' order by id limit 1),
  'a rejected code is recorded with the businesses of the person who entered it');

-- Limited attempts: 10 rejections per user in 15 minutes.
insert into private.audit_events(actor_id, action, target_type, outcome, context, created_at)
select '10000000-0000-0000-0000-000000000002', 'redemption.code_rejected', 'redemption_code', 'rejected', '{}', now() - interval '16 minutes'
from generate_series(1, 10);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is(pg_temp.validated('ZZZZ-ZZZZ'), 0, 'rejections older than the window do not count');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select sum(pg_temp.validated('ZZZZ-ZZZ' || n))::integer from generate_series(3, 9) n), 0, 'wrong codes return nothing (the used code above was the first)');
select is(pg_temp.validated('wrong'), 0, 'a malformed code returns nothing');
select is(pg_temp.validated('ZZZZ-ZZZZ'), 0, 'the tenth wrong code returns nothing');
select throws_ok($$select pg_temp.validated(pg_temp.code('limit'))$$,
  'P0001', 'Too many incorrect codes. Wait a few minutes and try again.', 'after 10 wrong codes even a valid code is refused');
select throws_ok($$select public.confirm_redemption(pg_temp.code('limit'))$$,
  'P0001', 'Too many incorrect codes. Wait a few minutes and try again.', 'and confirmation is refused too');

-- 30 rejections per business in an hour, across its staff (user 6 already has 10).
set local role postgres;
insert into private.audit_events(actor_id, action, target_type, outcome, context)
select null, 'redemption.code_rejected', 'redemption_code', 'rejected',
       jsonb_build_object('organization_ids', jsonb_build_array('2db00000-0000-4000-8000-000000000001'))
from generate_series(1, 19);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select is(pg_temp.validated('ZZZZ-ZZZZ'), 0, 'the business''s 30th wrong code returns nothing');
select throws_ok($$select pg_temp.validated(pg_temp.code('limit'))$$,
  'P0001', 'Too many incorrect codes. Wait a few minutes and try again.', 'then every member of the business is paused');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is(pg_temp.validated('ZZZZ-ZZZZ'), 0, 'other businesses are not affected');

select * from finish();
rollback;
