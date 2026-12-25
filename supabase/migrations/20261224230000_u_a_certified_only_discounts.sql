-- Issue 582, certified-only discounts: a percentage or amount off may be offered
-- to verified shelter pets only. This removes one refusal from the tier check
-- (latest body: 20261205131000). A certified-only offer still has no standard
-- tier, and the column and kind-shape checks still bound every value: 1 to 10000
-- basis points, or a positive minor-unit amount with a currency.
-- Forward only. Grants, search_path and security mode are unchanged.

create or replace function private.m1_assert_benefit_tiers(p_offer_version_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_form text;
  v_std public.offer_version_benefits;
  v_cert public.offer_version_benefits;
begin
  select p.reward_form into v_form from public.offer_version_benefit_policies p
  where p.offer_version_id = p_offer_version_id;
  if v_form is null then
    return;
  end if;
  select b.* into v_std from public.offer_version_benefits b
  where b.offer_version_id = p_offer_version_id and b.tier = 'standard';
  select b.* into v_cert from public.offer_version_benefits b
  where b.offer_version_id = p_offer_version_id and b.tier = 'certified';

  if v_form = 'certified_only' then
    if v_std.id is not null then
      raise exception 'A certified-only benefit has no standard tier' using errcode = '23514';
    end if;
  elsif v_form = 'doubled' then
    if (v_std.id is not null and v_std.benefit_kind not in ('free_item','buy_x_get_y'))
       or (v_cert.id is not null and v_cert.benefit_kind not in ('free_item','buy_x_get_y')) then
      raise exception 'A doubled benefit is a free-item or buy-one deal' using errcode = '23514';
    end if;
    if v_std.id is not null and v_cert.id is not null then
      if v_std.benefit_kind <> v_cert.benefit_kind then
        raise exception 'Doubled tiers use the same kind of deal' using errcode = '23514';
      end if;
      if v_cert.reward_quantity::bigint <> 2 * v_std.reward_quantity::bigint then
        raise exception 'The certified free quantity is exactly twice the standard quantity' using errcode = '23514';
      end if;
      if v_cert.buy_quantity is distinct from v_std.buy_quantity then
        raise exception 'The required purchase quantity is the same for both tiers' using errcode = '23514';
      end if;
      if v_cert.get_discount_bps is distinct from v_std.get_discount_bps then
        raise exception 'The discount on the free items is the same for both tiers' using errcode = '23514';
      end if;
      if v_cert.free_item_id is distinct from v_std.free_item_id
         or v_cert.free_item_revision is distinct from v_std.free_item_revision
         or v_cert.free_item_label is distinct from v_std.free_item_label then
        raise exception 'Both tiers name the same free item (same revision)' using errcode = '23514';
      end if;
    end if;
  elsif v_form = 'greater_value' then
    if (v_std.id is not null and v_std.benefit_kind not in ('percent_off','amount_off'))
       or (v_cert.id is not null and v_cert.benefit_kind not in ('percent_off','amount_off')) then
      raise exception 'A greater-value benefit is a percentage or amount off' using errcode = '23514';
    end if;
    if v_std.id is not null and v_cert.id is not null then
      if v_std.benefit_kind <> v_cert.benefit_kind then
        raise exception 'Tiers are compared only within the same kind of deal' using errcode = '23514';
      end if;
      if v_cert.benefit_kind = 'percent_off' and v_cert.percent_bps <= v_std.percent_bps then
        raise exception 'The certified percentage is greater than the standard one' using errcode = '23514';
      end if;
      if v_cert.benefit_kind = 'amount_off' then
        if v_cert.currency_code <> v_std.currency_code then
          raise exception 'Tiers use the same currency' using errcode = '23514';
        end if;
        if v_cert.amount_minor <= v_std.amount_minor then
          raise exception 'The certified amount is greater than the standard one' using errcode = '23514';
        end if;
      end if;
    end if;
  end if;
end $$;
