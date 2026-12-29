-- ShelterCARD pet page, public layer (#610 P1b; owner decisions D6, D7).
--
-- public_sheltercard(p_ref) is the only read behind the public pet page. p_ref
-- is the SC code printed on the card (what the QR opens) or a pet id (the
-- /pets/:petId/card address). It returns the adoption check plus the pet's
-- name, species and breed, and nothing else: never the Guardian, a photo path,
-- location, identifiers, health records or offer activity.
--
-- Additive: verify_pawsport_certificate stays for the app version already live.
-- Attempt limits are shared with it (P1c): every ref that finds no card counts.
create function public.public_sheltercard(p_ref text)
returns table(status text, certificate_code text, shelter_name text, issued_on date,
              pet_name text, species text, breed text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_key text := private.p1c_verify_caller_key();
  v_ref text := btrim(coalesce(left(p_ref, 40), ''));
  v_norm text := upper(regexp_replace(v_ref, '[^A-Za-z0-9]', '', 'g'));
  v_cert public.pawsport_certificates;
  v_pet public.pets;
  v_valid boolean;
begin
  perform private.p1c_assert_verify_allowed(v_key);
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4)
      and not c.is_demo;
  elsif v_ref ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    -- A pet adopted more than once: the card that stands, else the latest.
    select c.* into v_cert from public.pawsport_certificates c
    left join public.pet_adoption_records r on r.id = c.adoption_record_id and r.record_status = 'verified'
    where c.pet_id = v_ref::uuid and not c.is_demo
    order by (c.status = 'active' and r.id is not null) desc, c.issued_at desc
    limit 1;
  end if;
  if v_cert.id is null then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'pawsport.verify_rejected', 'pawsport_certificate', null, 'rejected',
            jsonb_build_object('caller', v_key));
    return query select 'unknown'::text, null::text, null::text, null::date, null::text, null::text, null::text;
    return;
  end if;
  v_valid := v_cert.status = 'active' and exists (
    select 1 from public.pet_adoption_records r where r.id = v_cert.adoption_record_id and r.record_status = 'verified');
  -- Pet details only on a card that stands, for a pet whose record is in use.
  if v_valid then
    select p.* into v_pet from public.pets p
    where p.id = v_cert.pet_id and p.record_status = 'active' and p.life_status = 'living' and not p.is_demo;
  end if;
  return query select case when v_valid then 'certified' else 'withdrawn' end,
    v_cert.certificate_code, v_cert.shelter_name, (v_cert.issued_at at time zone 'UTC')::date,
    v_pet.name, v_pet.species, v_pet.breed;
end $$;
revoke all on function public.public_sheltercard(text) from public;
grant execute on function public.public_sheltercard(text) to anon, authenticated;
comment on function public.public_sheltercard(text) is
  'ShelterCARD public pet page (#610 P1b): adoption check plus pet name, species and breed. Never Guardian, photo, location, identifiers, health or offer activity. Attempt-limited.';
