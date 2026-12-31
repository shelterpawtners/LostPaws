-- #607, owner rules of 2026-12-30 (D-059 rows 14 and 22).
--
--   * Where an offer covers both, the shelter pet reward is at least double the
--     standard one. New and edited offers must comply. Offers published before
--     this migration have 30 days; after that they are not listed and give out no
--     new codes until the business publishes a change. Codes already given out
--     still work. Demo offers are exempt from the pause.
--   * check_offer_wording tells a business, while it types, what would send the
--     offer to review. It runs the same checks as publishing.

-------------------------------------------------------------------------------
-- 1. The double rule
-------------------------------------------------------------------------------
create table private.offer_rule_dates (
  rule text primary key,
  -- Offers that were live before the rule keep running until this moment.
  existing_offers_until timestamptz not null
);
alter table private.offer_rule_dates enable row level security;
revoke all on private.offer_rule_dates from public, anon, authenticated;
insert into private.offer_rule_dates(rule, existing_offers_until)
values ('shelter_reward_double', now() + interval '30 days');

-- Quantity rewards for both ("doubled") are already exactly twice the standard
-- one, and a shelter-pet-only offer has no standard reward to compare with.
create function private.shelter_reward_is_double(p_offer_version_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select not exists (
    select 1 from public.offer_version_benefits s
    join public.offer_version_benefits c on c.offer_version_id = s.offer_version_id and c.tier = 'certified'
    where s.offer_version_id = p_offer_version_id and s.tier = 'standard'
      and s.benefit_kind in ('percent_off', 'amount_off')
      and coalesce(c.percent_bps, c.amount_minor) < 2 * coalesce(s.percent_bps, s.amount_minor))
$$;
revoke all on function private.shelter_reward_is_double(uuid) from public, anon, authenticated;

create or replace function private.db1a_offer_issues(p_offer_version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_issues text[] := private.pc_offer_issues_d6(p_offer_version_id);
begin
  if exists (select 1 from public.offer_versions v
             where v.id = p_offer_version_id and v.standard_price_minor is null) then
    v_issues := array_append(v_issues, 'standard_price_missing');
  end if;
  if not private.shelter_reward_is_double(p_offer_version_id) then
    v_issues := array_append(v_issues, 'shelter_reward_not_double');
  end if;
  return v_issues;
end $$;
revoke all on function private.db1a_offer_issues(uuid) from public, anon, authenticated;

create function private.reward_rule_paused(p_offer public.offers, p_version public.offer_versions) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.offer_rule_dates d
                 where d.rule = 'shelter_reward_double' and d.existing_offers_until <= now())
    and not private.shelter_reward_is_double(p_version.id)
    and not private.m1_offer_demo_state(p_offer.id)
$$;
revoke all on function private.reward_rule_paused(public.offers, public.offer_versions) from public, anon, authenticated;

create or replace function private.if05_offer_open(p_offer public.offers, p_version public.offer_versions) returns boolean
language sql stable set search_path = '' as $$
  select p_offer.id is not null and p_version.id is not null and p_offer.market_side is not null
    and p_offer.status = 'active'
    and p_version.status in ('published', 'scheduled') and p_version.published_at is not null
    and (p_version.starts_at is null or p_version.starts_at <= now())
    and (p_version.ends_at is null or p_version.ends_at > now())
    and exists (select 1 from public.organizations g where g.id = p_offer.organization_id and g.status = 'active')
    and private.organization_market_side_is_active(p_offer.organization_id, p_offer.market_side)
    and private.offer_has_required_pledge(p_offer)
    and not private.reward_rule_paused(p_offer, p_version)
    and coalesce((select s.scope_kind <> 'group' or private.m1_group_scope_state(p_version.id) = 'connected'
                  from public.offer_version_scopes s where s.offer_version_id = p_version.id), false)
$$;
revoke all on function private.if05_offer_open(public.offers, public.offer_versions) from public, anon, authenticated;

create or replace function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null,
  p_event_id uuid default null,
  p_community_id uuid default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean, business_logo_path text,
  remaining_quantity integer)
language sql stable security definer set search_path = '' as $$
  select p.*, private.public_business_logo_path(g.id, g.logo_path),
         private.ro09_remaining(o.id, v.availability_limit)
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(o.organization_id, o.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and private.offer_has_required_pledge(o)
    and not private.reward_rule_paused(o, v)
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or o.market_side = p_market_side)
    and (p_event_id is null or v.event_id = p_event_id)
    and (p_community_id is null or private.is_active_community_participant(o.organization_id, p_community_id))
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid, text, uuid, uuid) from public;
grant execute on function public.public_structured_offers(uuid, text, uuid, uuid) to anon, authenticated;

-- The offers a business has to change, and when each one pauses.
create function public.offer_reward_rule_notices(p_organization_id uuid)
returns table(offer_id uuid, title text, pauses_at timestamptz, is_paused boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher', 'member']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
  select o.id, v.title, d.existing_offers_until, d.existing_offers_until <= now()
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id and v.published_at is not null
  join private.offer_rule_dates d on d.rule = 'shelter_reward_double'
  where o.organization_id = p_organization_id and o.status in ('active', 'suspended')
    and (v.ends_at is null or v.ends_at > now())
    and not private.m1_offer_demo_state(o.id)
    and not private.shelter_reward_is_double(v.id)
  order by v.title, o.id;
end $$;
revoke all on function public.offer_reward_rule_notices(uuid) from public, anon;
grant execute on function public.offer_reward_rule_notices(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 2. The review checks, for saved offers and for text still being typed
-------------------------------------------------------------------------------
-- p_offer has the projection's columns, with both rewards as JSON.
create function private.offer_review_flags(p_offer jsonb) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_headline text := private.ba1_plain_text(concat_ws(E'\n', p_offer->>'title', p_offer->>'summary'));
  v_conditions text := private.ba1_plain_text(concat_ws(E'\n', p_offer->>'details', p_offer->>'terms',
                                              p_offer->>'redemption_instructions', p_offer->>'disclosure'));
  v_all text;
  v_flags text[];
  v_free_or_buy constant text := '(with|when|if|after|minimum|min\.?|must|requires?|on orders?|spend|buy|purchase)';
begin
  v_all := concat_ws(E'\n', v_headline, v_conditions, private.ba1_plain_text(concat_ws(E'\n', p_offer->>'scope_group_name',
    (select string_agg(n, E'\n' order by i) from jsonb_array_elements_text(
       case when jsonb_typeof(p_offer->'scope_item_names') = 'array' then p_offer->'scope_item_names' else '[]'::jsonb end)
       with ordinality x(n, i)),
    p_offer->>'event_title', p_offer->'standard_benefit'->>'free_item_label', p_offer->'certified_benefit'->>'free_item_label')));
  v_flags := private.ba1_rule_flags(v_headline, v_all);

  -- "Free" in the headline while a purchase condition appears only below it.
  if regexp_replace(v_headline, '(gluten|grain|cruelty|fragrance|cage|sugar|dairy|scent|stress|hassle)[ -]free|free[ -](range|roaming)|feel free', ' ', 'g') ~ '\mfree\M'
     and v_headline !~ ('\m' || v_free_or_buy || '\M')
     and v_conditions ~ '\m(with|requires?|after|minimum|min\.?|must|spend)\M[^.\n]{0,40}\m(purchase|order|spend|buy|visit|\$?[0-9]+)\M' then
    v_flags := v_flags || 'claim_free: "Free" needs its condition in the title or summary, not only in the terms.'::text;
  end if;
  if exists (select 1 from (values (p_offer->'standard_benefit'), (p_offer->'certified_benefit')) t(b)
             where (b->>'percent_bps')::numeric > 7500 or (b->>'get_discount_bps')::numeric > 10000
                or (b->>'amount_minor')::numeric > 50000 or (b->>'buy_quantity')::numeric > 20
                or (b->>'reward_quantity')::numeric > 10) then
    v_flags := v_flags || 'implausible_value: The reward is unusually large. We check it before it goes live.'::text;
  end if;
  if p_offer->>'destination_url' is not null and p_offer->>'destination_url' !~* '^https://[^/@\s]+(/|\?|$)' then
    v_flags := v_flags || 'unsafe_link: The offer link must be a normal https web address.'::text;
  end if;
  return v_flags;
end $$;
revoke all on function private.offer_review_flags(jsonb) from public, anon, authenticated;

create or replace function private.screen_offer_version(p_offer_version_id uuid) returns text[]
language sql stable set search_path = '' as $$
  select private.offer_review_flags(to_jsonb(x)) || private.offer_screening_extra_flags(p_offer_version_id)
  from private.db1a_offer_projection(p_offer_version_id) x
$$;
revoke all on function private.screen_offer_version(uuid) from public, anon, authenticated;

-- Saves nothing. Publishing decides on its own; this is a warning.
create function public.check_offer_wording(p_organization_id uuid, p_offer jsonb) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_offer is null or jsonb_typeof(p_offer) <> 'object' or length(p_offer::text) > 20000 then
    raise exception 'The offer text is too long to check' using errcode = '22023';
  end if;
  return array(select regexp_replace(f, '^[a-z_]+: ', '') from unnest(private.offer_review_flags(p_offer)) f);
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'The reward values must be numbers' using errcode = '22023';
end $$;
revoke all on function public.check_offer_wording(uuid, jsonb) from public, anon;
grant execute on function public.check_offer_wording(uuid, jsonb) to authenticated;
