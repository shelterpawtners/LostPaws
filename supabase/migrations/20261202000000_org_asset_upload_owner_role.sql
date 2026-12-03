-- Review finding on PR #310: create_partner_organization grants the creator an
-- 'owner' membership, but the organization-assets upload policy predates that
-- role and lists only administrator and publisher, so a new business owner
-- cannot upload a logo. Add 'owner' and nothing else.
drop policy member_org_asset_add on storage.objects;
create policy member_org_asset_add on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'organization-assets'
    and private.is_org_member(
      ((storage.foldername(name))[1])::uuid,
      array['owner', 'administrator', 'publisher']
    )
  );
