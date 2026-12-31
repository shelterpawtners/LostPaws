-- #607 L4: the read the shelter pet page needs to show and end foster care.
-- start_pet_foster and end_pet_foster already exist; nothing returned an open
-- placement's id or name. The name is for that shelter's staff only.
create function public.shelter_pet_fosters(p_shelter_pet_id uuid)
returns table(foster_id uuid, foster_name text, starts_on date, ends_on date, ended_on date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_org uuid;
begin
  select s.shelter_organization_id into v_org from private.shelter_pets s where s.id = p_shelter_pet_id;
  -- An unknown pet has no shelter, so it is refused like anyone else's.
  perform private.s5_assert_staff(v_org);
  return query
  select f.id, f.foster_name, f.starts_on, f.ends_on, f.ended_on
  from private.pet_foster_placements f
  where f.shelter_pet_id = p_shelter_pet_id
  order by f.created_at desc, f.id;
end $$;

revoke all on function public.shelter_pet_fosters(uuid) from public, anon, authenticated;
grant execute on function public.shelter_pet_fosters(uuid) to authenticated;
