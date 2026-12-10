-- R5 CB13 (#442): CL-05 community programs need their own legacy organization
-- kind, so a program can never pass the business checks that key off
-- `organizations.organization_type` (marketplace sides allow only
-- `pet_business` and `rave_vendor`).
--
-- Its own file: a new enum value cannot be used in the transaction that adds
-- it. 20261208170100 uses it.
alter type public.organization_type add value if not exists 'community_program';
