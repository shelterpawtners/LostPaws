-- R5 CB20 (#442): database advisor findings on the integration schema.
-- Lints run on a local stack with every migration applied (security and
-- performance, the Supabase advisor set). Fixed here:
--   1. function_search_path_mutable: private.all_https gets a fixed, empty
--      search_path (its body references nothing outside pg_catalog).
--   2. duplicate_index: offer_versions_offer_idx duplicates the unique key
--      offer_versions(offer_id, version_number); a b-tree scans either way.
--   3. unindexed_foreign_keys: every relationship foreign key gets a covering
--      index. Left unindexed on purpose: actor columns (*_by), which are
--      audit facts never joined on in hot paths, and the append-only
--      offer_claim_evidence_snapshots, read by id by the service role.
-- Reviewed and left as they are (recorded on #442):
--   * multiple_permissive_policies on 12 tables: merging RLS policies is a
--     security change and needs its own reviewed packet.
--   * rls_enabled_no_policy on offer_claim_evidence_snapshots: deny-all for
--     clients is intended (service role only).
--   * anon-executable security definer reads: the intended public surface.

alter function private.all_https(text[]) set search_path = '';

drop index if exists public.offer_versions_offer_idx;

create index if not exists adoption_evidence_reviews_adoption_record_id_fk_idx on public.adoption_evidence_reviews(adoption_record_id);
create index if not exists adoption_evidence_reviews_shelter_organization_id_fk_idx on public.adoption_evidence_reviews(shelter_organization_id);
create index if not exists adoption_evidence_reviews_submitter_guardianship_id_fk_idx on public.adoption_evidence_reviews(submitter_guardianship_id);
create index if not exists approved_shelter_contacts_shelter_organization_id_fk_idx on public.approved_shelter_contacts(shelter_organization_id);
create index if not exists catalog_item_group_revisions_market_side_group_id_orga_241b51d8 on public.catalog_item_group_revisions(market_side,group_id,organization_id);
create index if not exists catalog_item_groups_taxonomy_category_id_fk_idx on public.catalog_item_groups(taxonomy_category_id);
create index if not exists catalog_item_revisions_item_id_organization_id_market__da6a5c5d on public.catalog_item_revisions(item_id,organization_id,market_side);
create index if not exists catalog_items_taxonomy_category_id_fk_idx on public.catalog_items(taxonomy_category_id);
create index if not exists community_program_stewardships_steward_organization_id_fk_idx on public.community_program_stewardships(steward_organization_id);
create index if not exists donation_intents_designated_recipient_organization_id_fk_idx on public.donation_intents(designated_recipient_organization_id);
create index if not exists donation_intents_economic_event_id_fk_idx on public.donation_intents(economic_event_id);
create index if not exists event_attendees_user_id_fk_idx on public.event_attendees(user_id);
create index if not exists guardianship_invitations_resulting_guardianship_id_fk_idx on public.guardianship_invitations(resulting_guardianship_id);
create index if not exists guardianships_invitation_id_fk_idx on public.guardianships(invitation_id);
create index if not exists offer_version_benefit_policies_offer_version_id_offer_id_fk_idx on public.offer_version_benefit_policies(offer_version_id,offer_id);
create index if not exists offer_version_benefit_policies_organization_id_offer_i_8b63db6d on public.offer_version_benefit_policies(organization_id,offer_id,market_side);
create index if not exists offer_version_benefits_free_item_id_free_item_revision_fk_idx on public.offer_version_benefits(free_item_id,free_item_revision);
create index if not exists offer_version_benefits_free_item_id_market_side_organi_71e5e3a8 on public.offer_version_benefits(free_item_id,market_side,organization_id);
create index if not exists offer_version_benefits_organization_id_offer_version_i_8d9b05e7 on public.offer_version_benefits(organization_id,offer_version_id,market_side);
create index if not exists offer_version_scope_group_confirmations_item_group_id__1a0214c2 on public.offer_version_scope_group_confirmations(item_group_id,group_revision);
create index if not exists offer_version_scope_group_confirmations_market_side_it_6037c855 on public.offer_version_scope_group_confirmations(market_side,item_group_id,organization_id);
create index if not exists offer_version_scope_group_confirmations_offer_version__37d5f7bf on public.offer_version_scope_group_confirmations(offer_version_id,item_group_id);
create index if not exists offer_version_scope_items_item_revision_item_id_fk_idx on public.offer_version_scope_items(item_revision,item_id);
create index if not exists offer_version_scope_items_market_side_scope_kind_offer_644a54cc on public.offer_version_scope_items(market_side,scope_kind,offer_version_id,organization_id);
create index if not exists offer_version_scope_items_organization_id_item_id_mark_d9e619fd on public.offer_version_scope_items(organization_id,item_id,market_side);
create index if not exists offer_version_scopes_item_group_revision_item_group_id_fk_idx on public.offer_version_scopes(item_group_revision,item_group_id);
create index if not exists offer_version_scopes_market_side_organization_id_item__a01031d1 on public.offer_version_scopes(market_side,organization_id,item_group_id);
create index if not exists offer_version_scopes_offer_id_market_side_organization_42a1e4cd on public.offer_version_scopes(offer_id,market_side,organization_id);
create index if not exists offer_version_scopes_offer_id_offer_version_id_fk_idx on public.offer_version_scopes(offer_id,offer_version_id);
create index if not exists organization_candidate_dismissals_organization_id_fk_idx on public.organization_candidate_dismissals(organization_id);
create index if not exists organization_categories_market_side_fk_idx on public.organization_categories(market_side);
create index if not exists organization_directory_listings_category_code_fk_idx on public.organization_directory_listings(category_code);
create index if not exists organization_directory_listings_import_job_id_fk_idx on public.organization_directory_listings(import_job_id);
create index if not exists organization_directory_listings_merged_into_listing_id_fk_idx on public.organization_directory_listings(merged_into_listing_id);
create index if not exists organization_directory_listings_organization_type_code_fk_idx on public.organization_directory_listings(organization_type_code);
create index if not exists organization_directory_listings_provenance_code_fk_idx on public.organization_directory_listings(provenance_code);
create index if not exists organization_duplicate_review_cases_possible_duplicate_b064d764 on public.organization_duplicate_review_cases(possible_duplicate_organization_id);
create index if not exists organization_duplicate_review_cases_primary_organizati_dfbabb32 on public.organization_duplicate_review_cases(primary_organization_id);
create index if not exists organization_market_side_events_actor_id_fk_idx on public.organization_market_side_events(actor_id);
create index if not exists organization_onboarding_drafts_resolved_organization_id_fk_idx on public.organization_onboarding_drafts(resolved_organization_id);
create index if not exists partner_categories_replaced_by_id_fk_idx on public.partner_categories(replaced_by_id);
create index if not exists partner_contribution_commitments_designated_recipient__0d869d07 on public.partner_contribution_commitments(designated_recipient_organization_id);
create index if not exists partner_contribution_settlement_evidence_commitment_id_fk_idx on public.partner_contribution_settlement_evidence(commitment_id);
create index if not exists partner_contribution_settlement_evidence_recipient_org_8654d07e on public.partner_contribution_settlement_evidence(recipient_organization_id);
create index if not exists pet_adoption_record_sources_pet_id_fk_idx on public.pet_adoption_record_sources(pet_id);
create index if not exists pet_adoption_record_sources_provenance_code_fk_idx on public.pet_adoption_record_sources(provenance_code);
create index if not exists pet_adoption_records_date_provenance_code_fk_idx on public.pet_adoption_records(date_provenance_code);
create index if not exists pet_adoption_records_shelter_organization_id_fk_idx on public.pet_adoption_records(shelter_organization_id);
create index if not exists pet_allergies_provenance_code_fk_idx on public.pet_allergies(provenance_code);
create index if not exists pet_care_records_encounter_id_pet_id_fk_idx on public.pet_care_records(encounter_id,pet_id);
create index if not exists pet_care_records_provenance_code_fk_idx on public.pet_care_records(provenance_code);
create index if not exists pet_clinical_encounters_provenance_code_fk_idx on public.pet_clinical_encounters(provenance_code);
create index if not exists pet_compassionate_transitions_guardianship_id_fk_idx on public.pet_compassionate_transitions(guardianship_id);
create index if not exists pet_conditions_encounter_id_pet_id_fk_idx on public.pet_conditions(encounter_id,pet_id);
create index if not exists pet_conditions_provenance_code_fk_idx on public.pet_conditions(provenance_code);
create index if not exists pet_death_records_provenance_code_fk_idx on public.pet_death_records(provenance_code);
create index if not exists pet_death_records_reporter_guardianship_id_fk_idx on public.pet_death_records(reporter_guardianship_id);
create index if not exists pet_health_documents_pet_id_encounter_id_fk_idx on public.pet_health_documents(pet_id,encounter_id);
create index if not exists pet_health_documents_provenance_code_fk_idx on public.pet_health_documents(provenance_code);
create index if not exists pet_measurements_pet_id_encounter_id_fk_idx on public.pet_measurements(pet_id,encounter_id);
create index if not exists pet_measurements_provenance_code_fk_idx on public.pet_measurements(provenance_code);
create index if not exists pet_media_provenance_code_fk_idx on public.pet_media(provenance_code);
create index if not exists pet_medications_encounter_id_pet_id_fk_idx on public.pet_medications(encounter_id,pet_id);
create index if not exists pet_medications_provenance_code_fk_idx on public.pet_medications(provenance_code);
create index if not exists pet_vaccinations_encounter_id_pet_id_fk_idx on public.pet_vaccinations(encounter_id,pet_id);
create index if not exists pet_vaccinations_provenance_code_fk_idx on public.pet_vaccinations(provenance_code);
create index if not exists redemption_events_actor_id_fk_idx on public.redemption_events(actor_id);
create index if not exists redemption_events_redemption_id_fk_idx on public.redemption_events(redemption_id);
create index if not exists shelter_confirmation_reviews_adoption_record_id_fk_idx on public.shelter_confirmation_reviews(adoption_record_id);
create index if not exists shelter_confirmation_reviews_approved_contact_id_fk_idx on public.shelter_confirmation_reviews(approved_contact_id);
create index if not exists store_requests_requester_id_fk_idx on public.store_requests(requester_id);
create index if not exists support_ticket_events_actor_id_fk_idx on public.support_ticket_events(actor_id);
create index if not exists support_ticket_messages_author_id_fk_idx on public.support_ticket_messages(author_id);
create index if not exists support_tickets_related_claim_id_fk_idx on public.support_tickets(related_claim_id);
create index if not exists support_tickets_related_offer_id_fk_idx on public.support_tickets(related_offer_id);
create index if not exists support_tickets_related_organization_id_fk_idx on public.support_tickets(related_organization_id);
create index if not exists support_tickets_related_pet_id_fk_idx on public.support_tickets(related_pet_id);
