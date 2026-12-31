-- #607 packet S6: the public "I'm adoptable" view of a shelter pet's card.
--
-- public_adoptable_pet(p_ref) takes the same reference as public_sheltercard
-- (the SC code, or a pet id). It returns one row only while the shelter is
-- offering the pet for adoption and its current facts are certified, and
-- nothing otherwise. The facts are the certified copy. It never returns the
-- full birth date, microchip, source ids, health facts, report card, staff or
-- Guardian data, or any contact detail.
--
-- Additive: no table or existing function changes.
create function public.public_adoptable_pet(p_ref text)
returns table(shelter_name text, pet_name text, species text, breed text, sex text, birth_year integer)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_key text := private.p1c_verify_caller_key();
  v_ref text := btrim(coalesce(left(p_ref, 40), ''));
  v_norm text := upper(regexp_replace(v_ref, '[^A-Za-z0-9]', '', 'g'));
  v_cert public.pawsport_certificates;
begin
  -- The caller's own limit comes first, as for every code check.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p1c_verify:' || v_key, 0));
  if (select count(*) from private.audit_events a
      where a.action = 'pawsport.verify_rejected' and a.created_at > now() - interval '15 minutes'
        and a.context ->> 'caller' = v_key) >= 10 then
    raise exception 'Too many incorrect codes. Wait a few minutes and try again.' using errcode = 'P0001',
      hint = 'too_many_attempts';
  end if;
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4)
      and not c.is_demo;
  elsif v_ref ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select c.* into v_cert from public.pawsport_certificates c
    where c.pet_id = v_ref::uuid and not c.is_demo
    order by private.s1_certificate_stands(c) desc, c.issued_at desc
    limit 1;
  end if;
  -- The site-wide limit applies only to a reference that finds no card, so
  -- other people's wrong codes never block a real one.
  if v_cert.id is null then
    perform private.p1c_assert_verify_allowed(v_key);
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'pawsport.verify_rejected', 'pawsport_certificate', null, 'rejected',
            jsonb_build_object('caller', v_key));
    return;
  end if;
  if not private.s1_certificate_stands(v_cert) then
    return;
  end if;
  return query
  select v_cert.shelter_name, x.pet_facts ->> 'pet_name', x.pet_facts ->> 'species', x.pet_facts ->> 'breed',
         x.pet_facts ->> 'sex', extract(year from (x.pet_facts ->> 'approximate_birth_date')::date)::integer
  from private.shelter_pets s
  join public.organizations o on o.id = s.shelter_organization_id
  join public.pets p on p.id = s.pet_id
  -- Certified as the facts stand now.
  join lateral (select c.pet_facts from private.shelter_pet_certifications c
                where c.shelter_pet_id = s.id and c.facts_revision = s.facts_revision
                order by c.certified_at desc limit 1) x on true
  where s.id = v_cert.shelter_pet_id and s.custody_status = 'in_care' and s.adoptable_at is not null
    and not s.is_demo and not p.is_demo and p.record_status = 'active' and p.life_status = 'living'
    and o.status = 'active' and o.verified_at is not null and not coalesce(o.is_demo, false)
    and o.organization_type_code in ('shelter', 'rescue')
    -- A named Guardian takes the pet off the list until the invitation ends.
    and not exists (select 1 from private.adoption_activations a
                    where a.shelter_pet_id = s.id
                      and (a.status in ('staged', 'conflict', 'accepted')
                           or (a.status = 'invited' and coalesce(a.expires_at > now(), true))));
end $$;
revoke all on function public.public_adoptable_pet(text) from public;
grant execute on function public.public_adoptable_pet(text) to anon, authenticated;
comment on function public.public_adoptable_pet(text) is
  '#607 S6: certified facts of a shelter pet currently offered for adoption, else no row. Never the full birth date, identifiers, health, report card, contact or Guardian data. Attempt-limited.';
