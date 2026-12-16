-- #252 P3: shelter and rescue registration in one transaction. The sign-up
-- form inserted the organization and then the owner membership in two client
-- calls, so a failed second call left an organization nobody could manage.
--
-- register_shelter_organization(...): SECURITY INVOKER, so the existing
-- org_add and member_add RLS policies still decide what the caller may write.
-- Both rows commit together or not at all. The organization starts
-- 'submitted' (private until platform review), exactly as before.
create function public.register_shelter_organization(
  p_name text,
  p_kind text,
  p_email text default null,
  p_phone text default null,
  p_website text default null,
  p_instagram text default null
) returns table(organization_id uuid, public_name text)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_org public.organizations;
begin
  if v_uid is null then
    raise exception 'Please sign in before registering.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('shelter', 'rescue') then
    raise exception 'Choose shelter or rescue.' using errcode = '22023';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'Enter the public name of your shelter or rescue.' using errcode = '22023';
  end if;
  insert into public.organizations(created_by, organization_type, organization_type_code, public_name, public_email,
                                   public_phone, website_url, instagram_handle, status)
  values (v_uid, p_kind::public.organization_type, p_kind, btrim(p_name), nullif(btrim(p_email), ''),
          nullif(btrim(p_phone), ''), nullif(btrim(p_website), ''), nullif(btrim(p_instagram), ''), 'submitted')
  returning * into v_org;
  insert into public.organization_memberships(organization_id, user_id, role)
  values (v_org.id, v_uid, 'owner');
  return query select v_org.id, v_org.public_name;
end $$;
revoke all on function public.register_shelter_organization(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_shelter_organization(text, text, text, text, text, text) to authenticated;
