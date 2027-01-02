export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      adoption_evidence_reviews: {
        Row: {
          adoption_record_id: string | null;
          claimed_adoption_date: string | null;
          created_at: string;
          evidence_kind: string;
          evidence_path: string | null;
          guardian_note: string | null;
          id: string;
          is_demo: boolean;
          pet_id: string;
          review_note: string | null;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          shelter_name: string;
          shelter_organization_id: string | null;
          submitted_by: string | null;
          submitter_guardianship_id: string | null;
          updated_at: string;
          verified_adoption_date: string | null;
        };
        Insert: {
          adoption_record_id?: string | null;
          claimed_adoption_date?: string | null;
          created_at?: string;
          evidence_kind: string;
          evidence_path?: string | null;
          guardian_note?: string | null;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          review_note?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          shelter_name: string;
          shelter_organization_id?: string | null;
          submitted_by?: string | null;
          submitter_guardianship_id?: string | null;
          updated_at?: string;
          verified_adoption_date?: string | null;
        };
        Update: {
          adoption_record_id?: string | null;
          claimed_adoption_date?: string | null;
          created_at?: string;
          evidence_kind?: string;
          evidence_path?: string | null;
          guardian_note?: string | null;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          review_note?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          shelter_name?: string;
          shelter_organization_id?: string | null;
          submitted_by?: string | null;
          submitter_guardianship_id?: string | null;
          updated_at?: string;
          verified_adoption_date?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "adoption_evidence_reviews_adoption_record_id_fkey";
            columns: ["adoption_record_id"];
            isOneToOne: false;
            referencedRelation: "pet_adoption_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_evidence_reviews_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_evidence_reviews_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_evidence_reviews_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_evidence_reviews_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_evidence_reviews_submitter_guardianship_id_fkey";
            columns: ["submitter_guardianship_id"];
            isOneToOne: false;
            referencedRelation: "guardianships";
            referencedColumns: ["id"];
          },
        ];
      };
      adoption_shelter_confirmations: {
        Row: {
          adoption_evidence_review_id: string | null;
          adoption_verification_request_id: string | null;
          confirmation_source: string;
          confirmed_at: string;
          confirmed_by: string | null;
          created_at: string;
          guardian_id: string | null;
          id: string;
          is_demo: boolean;
          method: string | null;
          note: string | null;
          pet_id: string;
          recorded_by: string | null;
          reported_adoption_date: string | null;
          shelter_name: string;
          shelter_organization_id: string | null;
        };
        Insert: {
          adoption_evidence_review_id?: string | null;
          adoption_verification_request_id?: string | null;
          confirmation_source: string;
          confirmed_at: string;
          confirmed_by?: string | null;
          created_at?: string;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          method?: string | null;
          note?: string | null;
          pet_id: string;
          recorded_by?: string | null;
          reported_adoption_date?: string | null;
          shelter_name: string;
          shelter_organization_id?: string | null;
        };
        Update: {
          adoption_evidence_review_id?: string | null;
          adoption_verification_request_id?: string | null;
          confirmation_source?: string;
          confirmed_at?: string;
          confirmed_by?: string | null;
          created_at?: string;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          method?: string | null;
          note?: string | null;
          pet_id?: string;
          recorded_by?: string | null;
          reported_adoption_date?: string | null;
          shelter_name?: string;
          shelter_organization_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "adoption_shelter_confirmation_adoption_verification_reques_fkey";
            columns: ["adoption_verification_request_id"];
            isOneToOne: true;
            referencedRelation: "adoption_verification_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_shelter_confirmations_adoption_evidence_review_id_fkey";
            columns: ["adoption_evidence_review_id"];
            isOneToOne: true;
            referencedRelation: "adoption_evidence_reviews";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_shelter_confirmations_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_shelter_confirmations_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_shelter_confirmations_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_shelter_confirmations_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      adoption_verification_requests: {
        Row: {
          approximate_adoption_date: string | null;
          contact_consent_at: string;
          created_at: string;
          evidence_path: string | null;
          guardian_match_details: string | null;
          id: string;
          next_reminder_at: string | null;
          pet_id: string;
          pet_name_at_adoption: string | null;
          reminder_count: number;
          requested_by: string;
          responded_at: string | null;
          responder_name: string | null;
          responder_notes: string | null;
          responder_role: string | null;
          response_adoption_date: string | null;
          sent_at: string | null;
          shelter_contact_name: string | null;
          shelter_email: string | null;
          shelter_name: string;
          shelter_phone: string | null;
          shelter_website_or_social: string | null;
          status: Database["public"]["Enums"]["verification_status"];
          token_digest: string | null;
          token_expires_at: string | null;
          updated_at: string;
          viewed_at: string | null;
        };
        Insert: {
          approximate_adoption_date?: string | null;
          contact_consent_at: string;
          created_at?: string;
          evidence_path?: string | null;
          guardian_match_details?: string | null;
          id?: string;
          next_reminder_at?: string | null;
          pet_id: string;
          pet_name_at_adoption?: string | null;
          reminder_count?: number;
          requested_by: string;
          responded_at?: string | null;
          responder_name?: string | null;
          responder_notes?: string | null;
          responder_role?: string | null;
          response_adoption_date?: string | null;
          sent_at?: string | null;
          shelter_contact_name?: string | null;
          shelter_email?: string | null;
          shelter_name: string;
          shelter_phone?: string | null;
          shelter_website_or_social?: string | null;
          status?: Database["public"]["Enums"]["verification_status"];
          token_digest?: string | null;
          token_expires_at?: string | null;
          updated_at?: string;
          viewed_at?: string | null;
        };
        Update: {
          approximate_adoption_date?: string | null;
          contact_consent_at?: string;
          created_at?: string;
          evidence_path?: string | null;
          guardian_match_details?: string | null;
          id?: string;
          next_reminder_at?: string | null;
          pet_id?: string;
          pet_name_at_adoption?: string | null;
          reminder_count?: number;
          requested_by?: string;
          responded_at?: string | null;
          responder_name?: string | null;
          responder_notes?: string | null;
          responder_role?: string | null;
          response_adoption_date?: string | null;
          sent_at?: string | null;
          shelter_contact_name?: string | null;
          shelter_email?: string | null;
          shelter_name?: string;
          shelter_phone?: string | null;
          shelter_website_or_social?: string | null;
          status?: Database["public"]["Enums"]["verification_status"];
          token_digest?: string | null;
          token_expires_at?: string | null;
          updated_at?: string;
          viewed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "adoption_verification_requests_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "adoption_verification_requests_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      approved_shelter_contacts: {
        Row: {
          approved_at: string;
          approved_by: string | null;
          created_at: string;
          id: string;
          match_kind: string;
          match_value: string;
          note: string | null;
          revoke_reason: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          shelter_name: string;
          shelter_organization_id: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          approved_at?: string;
          approved_by?: string | null;
          created_at?: string;
          id?: string;
          match_kind: string;
          match_value: string;
          note?: string | null;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          shelter_name: string;
          shelter_organization_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          approved_at?: string;
          approved_by?: string | null;
          created_at?: string;
          id?: string;
          match_kind?: string;
          match_value?: string;
          note?: string | null;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          shelter_name?: string;
          shelter_organization_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approved_shelter_contacts_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approved_shelter_contacts_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approved_shelter_contacts_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      business_report_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          month: string;
          note: string | null;
          organization_id: string;
          redemption_id: string | null;
          seq: number;
          step_day: number | null;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          month: string;
          note?: string | null;
          organization_id: string;
          redemption_id?: string | null;
          seq?: never;
          step_day?: number | null;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          month?: string;
          note?: string | null;
          organization_id?: string;
          redemption_id?: string | null;
          seq?: never;
          step_day?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "business_report_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_report_events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_report_events_redemption_id_fkey";
            columns: ["redemption_id"];
            isOneToOne: false;
            referencedRelation: "redemptions";
            referencedColumns: ["id"];
          },
        ];
      };
      business_statement_details: {
        Row: {
          address_line1: string;
          address_line2: string | null;
          city: string;
          legal_name: string;
          organization_id: string;
          postal_code: string;
          region: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          address_line1: string;
          address_line2?: string | null;
          city: string;
          legal_name: string;
          organization_id: string;
          postal_code: string;
          region: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          address_line1?: string;
          address_line2?: string | null;
          city?: string;
          legal_name?: string;
          organization_id?: string;
          postal_code?: string;
          region?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "business_statement_details_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_statement_details_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      catalog_item_group_revisions: {
        Row: {
          changed_by: string;
          group_id: string;
          is_demo: boolean;
          market_side: string;
          name: string;
          organization_id: string;
          recorded_at: string;
          revision: number;
          sort_order: number;
          status: string;
          taxonomy_category_id: string | null;
        };
        Insert: {
          changed_by: string;
          group_id: string;
          is_demo: boolean;
          market_side: string;
          name: string;
          organization_id: string;
          recorded_at?: string;
          revision: number;
          sort_order: number;
          status: string;
          taxonomy_category_id?: string | null;
        };
        Update: {
          changed_by?: string;
          group_id?: string;
          is_demo?: boolean;
          market_side?: string;
          name?: string;
          organization_id?: string;
          recorded_at?: string;
          revision?: number;
          sort_order?: number;
          status?: string;
          taxonomy_category_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "catalog_item_group_revisions_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_item_group_revisions_group_id_organization_id_mark_fkey";
            columns: ["group_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_item_groups";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
        ];
      };
      catalog_item_groups: {
        Row: {
          client_request_id: string | null;
          created_at: string;
          created_by: string;
          id: string;
          is_demo: boolean;
          market_side: string;
          name: string;
          organization_id: string;
          request_hash: string | null;
          retired_at: string | null;
          retired_by: string | null;
          revision: number;
          sort_order: number;
          status: string;
          taxonomy_category_id: string | null;
          updated_at: string;
          updated_by: string;
        };
        Insert: {
          client_request_id?: string | null;
          created_at?: string;
          created_by: string;
          id?: string;
          is_demo?: boolean;
          market_side: string;
          name: string;
          organization_id: string;
          request_hash?: string | null;
          retired_at?: string | null;
          retired_by?: string | null;
          revision?: number;
          sort_order?: number;
          status?: string;
          taxonomy_category_id?: string | null;
          updated_at?: string;
          updated_by: string;
        };
        Update: {
          client_request_id?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          is_demo?: boolean;
          market_side?: string;
          name?: string;
          organization_id?: string;
          request_hash?: string | null;
          retired_at?: string | null;
          retired_by?: string | null;
          revision?: number;
          sort_order?: number;
          status?: string;
          taxonomy_category_id?: string | null;
          updated_at?: string;
          updated_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "catalog_item_groups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_item_groups_organization_id_market_side_fkey";
            columns: ["organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "organization_market_sides";
            referencedColumns: ["organization_id", "market_side"];
          },
          {
            foreignKeyName: "catalog_item_groups_retired_by_fkey";
            columns: ["retired_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_item_groups_taxonomy_category_id_fkey";
            columns: ["taxonomy_category_id"];
            isOneToOne: false;
            referencedRelation: "partner_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_item_groups_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      catalog_item_revisions: {
        Row: {
          changed_by: string;
          display_name: string;
          is_demo: boolean;
          item_group_id: string | null;
          item_id: string;
          kind: string;
          market_side: string;
          organization_id: string;
          recorded_at: string;
          revision: number;
          status: string;
          taxonomy_category_id: string | null;
        };
        Insert: {
          changed_by: string;
          display_name: string;
          is_demo: boolean;
          item_group_id?: string | null;
          item_id: string;
          kind: string;
          market_side: string;
          organization_id: string;
          recorded_at?: string;
          revision: number;
          status: string;
          taxonomy_category_id?: string | null;
        };
        Update: {
          changed_by?: string;
          display_name?: string;
          is_demo?: boolean;
          item_group_id?: string | null;
          item_id?: string;
          kind?: string;
          market_side?: string;
          organization_id?: string;
          recorded_at?: string;
          revision?: number;
          status?: string;
          taxonomy_category_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "catalog_item_revisions_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_item_revisions_item_id_organization_id_market_side_fkey";
            columns: ["item_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_items";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
        ];
      };
      catalog_items: {
        Row: {
          client_request_id: string | null;
          created_at: string;
          created_by: string;
          display_name: string;
          id: string;
          is_demo: boolean;
          item_group_id: string | null;
          kind: string;
          market_side: string;
          organization_id: string;
          request_hash: string | null;
          retired_at: string | null;
          retired_by: string | null;
          revision: number;
          sort_order: number;
          status: string;
          taxonomy_category_id: string | null;
          updated_at: string;
          updated_by: string;
        };
        Insert: {
          client_request_id?: string | null;
          created_at?: string;
          created_by: string;
          display_name: string;
          id?: string;
          is_demo?: boolean;
          item_group_id?: string | null;
          kind?: string;
          market_side: string;
          organization_id: string;
          request_hash?: string | null;
          retired_at?: string | null;
          retired_by?: string | null;
          revision?: number;
          sort_order?: number;
          status?: string;
          taxonomy_category_id?: string | null;
          updated_at?: string;
          updated_by: string;
        };
        Update: {
          client_request_id?: string | null;
          created_at?: string;
          created_by?: string;
          display_name?: string;
          id?: string;
          is_demo?: boolean;
          item_group_id?: string | null;
          kind?: string;
          market_side?: string;
          organization_id?: string;
          request_hash?: string | null;
          retired_at?: string | null;
          retired_by?: string | null;
          revision?: number;
          sort_order?: number;
          status?: string;
          taxonomy_category_id?: string | null;
          updated_at?: string;
          updated_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "catalog_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_items_item_group_id_organization_id_market_side_fkey";
            columns: ["item_group_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_item_groups";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "catalog_items_organization_id_market_side_fkey";
            columns: ["organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "organization_market_sides";
            referencedColumns: ["organization_id", "market_side"];
          },
          {
            foreignKeyName: "catalog_items_retired_by_fkey";
            columns: ["retired_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_items_taxonomy_category_id_fkey";
            columns: ["taxonomy_category_id"];
            isOneToOne: false;
            referencedRelation: "partner_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "catalog_items_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      community_program_stewardships: {
        Row: {
          created_at: string;
          end_reason: string | null;
          ended_at: string | null;
          ended_by: string | null;
          granted_by: string | null;
          id: string;
          program_organization_id: string;
          public_credit: string;
          starts_at: string;
          status: string;
          steward_organization_id: string | null;
          steward_user_id: string | null;
        };
        Insert: {
          created_at?: string;
          end_reason?: string | null;
          ended_at?: string | null;
          ended_by?: string | null;
          granted_by?: string | null;
          id?: string;
          program_organization_id: string;
          public_credit: string;
          starts_at?: string;
          status?: string;
          steward_organization_id?: string | null;
          steward_user_id?: string | null;
        };
        Update: {
          created_at?: string;
          end_reason?: string | null;
          ended_at?: string | null;
          ended_by?: string | null;
          granted_by?: string | null;
          id?: string;
          program_organization_id?: string;
          public_credit?: string;
          starts_at?: string;
          status?: string;
          steward_organization_id?: string | null;
          steward_user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "community_program_stewardships_ended_by_fkey";
            columns: ["ended_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_program_stewardships_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_program_stewardships_program_organization_id_fkey";
            columns: ["program_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_program_stewardships_steward_organization_id_fkey";
            columns: ["steward_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_program_stewardships_steward_user_id_fkey";
            columns: ["steward_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      community_programs: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          organization_id: string | null;
          service_city: string;
          service_postal_codes: string[];
          service_state: string;
          slug: string;
          status: string;
          summary: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          organization_id?: string | null;
          service_city: string;
          service_postal_codes?: string[];
          service_state: string;
          slug: string;
          status?: string;
          summary: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          organization_id?: string | null;
          service_city?: string;
          service_postal_codes?: string[];
          service_state?: string;
          slug?: string;
          status?: string;
          summary?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "community_programs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      conversation_participants: {
        Row: {
          conversation_id: string;
          joined_at: string;
          left_at: string | null;
          user_id: string;
        };
        Insert: {
          conversation_id: string;
          joined_at?: string;
          left_at?: string | null;
          user_id: string;
        };
        Update: {
          conversation_id?: string;
          joined_at?: string;
          left_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversation_participants_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          subject: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          subject?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          subject?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      directory_listing_page_approvals: {
        Row: {
          approved_at: string;
          approved_by: string;
          content: Json;
          id: string;
          listing_id: string;
          statement: string;
        };
        Insert: {
          approved_at?: string;
          approved_by: string;
          content: Json;
          id?: string;
          listing_id: string;
          statement: string;
        };
        Update: {
          approved_at?: string;
          approved_by?: string;
          content?: Json;
          id?: string;
          listing_id?: string;
          statement?: string;
        };
        Relationships: [
          {
            foreignKeyName: "directory_listing_page_approvals_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "directory_listing_page_approvals_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "organization_directory_listings";
            referencedColumns: ["id"];
          },
        ];
      };
      directory_listing_pages: {
        Row: {
          draft: Json;
          draft_updated_at: string;
          draft_updated_by: string;
          held_at: string | null;
          held_by: string | null;
          listing_id: string;
          published: Json | null;
          published_at: string | null;
          published_by: string | null;
        };
        Insert: {
          draft?: Json;
          draft_updated_at?: string;
          draft_updated_by: string;
          held_at?: string | null;
          held_by?: string | null;
          listing_id: string;
          published?: Json | null;
          published_at?: string | null;
          published_by?: string | null;
        };
        Update: {
          draft?: Json;
          draft_updated_at?: string;
          draft_updated_by?: string;
          held_at?: string | null;
          held_by?: string | null;
          listing_id?: string;
          published?: Json | null;
          published_at?: string | null;
          published_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "directory_listing_pages_draft_updated_by_fkey";
            columns: ["draft_updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "directory_listing_pages_held_by_fkey";
            columns: ["held_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "directory_listing_pages_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: true;
            referencedRelation: "organization_directory_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "directory_listing_pages_published_by_fkey";
            columns: ["published_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      directory_listing_profile_items: {
        Row: {
          checked_at: string;
          created_at: string;
          created_by: string;
          id: string;
          item_kind: string;
          listing_id: string;
          section_code: string;
          sort_order: number;
          source_url: string;
          text_value: string | null;
          url: string | null;
        };
        Insert: {
          checked_at: string;
          created_at?: string;
          created_by: string;
          id?: string;
          item_kind: string;
          listing_id: string;
          section_code: string;
          sort_order?: number;
          source_url: string;
          text_value?: string | null;
          url?: string | null;
        };
        Update: {
          checked_at?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          item_kind?: string;
          listing_id?: string;
          section_code?: string;
          sort_order?: number;
          source_url?: string;
          text_value?: string | null;
          url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "directory_listing_profile_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "directory_listing_profile_items_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "organization_directory_listings";
            referencedColumns: ["id"];
          },
        ];
      };
      donation_allocations: {
        Row: {
          allocation_type: string;
          amount_minor: number;
          campaign_code: string | null;
          created_at: string;
          currency_code: string;
          donation_transaction_id: string;
          id: string;
          recipient_id: string | null;
        };
        Insert: {
          allocation_type: string;
          amount_minor: number;
          campaign_code?: string | null;
          created_at?: string;
          currency_code?: string;
          donation_transaction_id: string;
          id?: string;
          recipient_id?: string | null;
        };
        Update: {
          allocation_type?: string;
          amount_minor?: number;
          campaign_code?: string | null;
          created_at?: string;
          currency_code?: string;
          donation_transaction_id?: string;
          id?: string;
          recipient_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "donation_allocations_donation_transaction_id_fkey";
            columns: ["donation_transaction_id"];
            isOneToOne: false;
            referencedRelation: "donation_transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_allocations_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "donation_recipients";
            referencedColumns: ["id"];
          },
        ];
      };
      donation_intents: {
        Row: {
          amount_minor: number;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          commitment_id: string | null;
          created_at: string;
          currency_code: string;
          designated_recipient_organization_id: string | null;
          economic_event_id: string | null;
          guardian_id: string | null;
          id: string;
          is_demo: boolean;
          partner_organization_id: string | null;
          recipient_id: string | null;
          redemption_id: string | null;
          source_id: string | null;
          source_type: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          amount_minor: number;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          commitment_id?: string | null;
          created_at?: string;
          currency_code?: string;
          designated_recipient_organization_id?: string | null;
          economic_event_id?: string | null;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          partner_organization_id?: string | null;
          recipient_id?: string | null;
          redemption_id?: string | null;
          source_id?: string | null;
          source_type?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          amount_minor?: number;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          commitment_id?: string | null;
          created_at?: string;
          currency_code?: string;
          designated_recipient_organization_id?: string | null;
          economic_event_id?: string | null;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          partner_organization_id?: string | null;
          recipient_id?: string | null;
          redemption_id?: string | null;
          source_id?: string | null;
          source_type?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "donation_intents_commitment_id_fkey";
            columns: ["commitment_id"];
            isOneToOne: false;
            referencedRelation: "partner_contribution_commitments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_intents_designated_recipient_organization_id_fkey";
            columns: ["designated_recipient_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_intents_economic_event_id_fkey";
            columns: ["economic_event_id"];
            isOneToOne: false;
            referencedRelation: "economic_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_intents_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_intents_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_intents_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "donation_recipients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_intents_redemption_id_fkey";
            columns: ["redemption_id"];
            isOneToOne: false;
            referencedRelation: "redemptions";
            referencedColumns: ["id"];
          },
        ];
      };
      donation_recipients: {
        Row: {
          ag_registration_checked_on: string | null;
          ag_registration_reference: string | null;
          authorization_reference: string | null;
          authorized_at: string | null;
          authorized_by: string | null;
          created_at: string;
          designation: string | null;
          ein: string | null;
          eligibility_status: string;
          eligibility_verified_at: string | null;
          eligibility_verified_by: string | null;
          giving_provider_id: string | null;
          id: string;
          is_demo: boolean;
          organization_id: string | null;
          provider_recipient_id: string | null;
          public_name: string | null;
        };
        Insert: {
          ag_registration_checked_on?: string | null;
          ag_registration_reference?: string | null;
          authorization_reference?: string | null;
          authorized_at?: string | null;
          authorized_by?: string | null;
          created_at?: string;
          designation?: string | null;
          ein?: string | null;
          eligibility_status?: string;
          eligibility_verified_at?: string | null;
          eligibility_verified_by?: string | null;
          giving_provider_id?: string | null;
          id?: string;
          is_demo?: boolean;
          organization_id?: string | null;
          provider_recipient_id?: string | null;
          public_name?: string | null;
        };
        Update: {
          ag_registration_checked_on?: string | null;
          ag_registration_reference?: string | null;
          authorization_reference?: string | null;
          authorized_at?: string | null;
          authorized_by?: string | null;
          created_at?: string;
          designation?: string | null;
          ein?: string | null;
          eligibility_status?: string;
          eligibility_verified_at?: string | null;
          eligibility_verified_by?: string | null;
          giving_provider_id?: string | null;
          id?: string;
          is_demo?: boolean;
          organization_id?: string | null;
          provider_recipient_id?: string | null;
          public_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "donation_recipients_authorized_by_fkey";
            columns: ["authorized_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_recipients_eligibility_verified_by_fkey";
            columns: ["eligibility_verified_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_recipients_giving_provider_id_fkey";
            columns: ["giving_provider_id"];
            isOneToOne: false;
            referencedRelation: "giving_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_recipients_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      donation_transactions: {
        Row: {
          amount_minor: number;
          created_at: string;
          currency_code: string;
          donor_user_id: string | null;
          fair_market_value_minor: number | null;
          finalized_at: string | null;
          giving_provider_id: string;
          goods_or_services_provided: boolean;
          id: string;
          is_demo: boolean;
          payment_method_category: string | null;
          provider_transaction_id: string | null;
          receipt_reference: string | null;
          refund_status: string;
          settlement_status: string;
          status: string;
          tax_year: number | null;
          transaction_at: string | null;
        };
        Insert: {
          amount_minor: number;
          created_at?: string;
          currency_code?: string;
          donor_user_id?: string | null;
          fair_market_value_minor?: number | null;
          finalized_at?: string | null;
          giving_provider_id: string;
          goods_or_services_provided?: boolean;
          id?: string;
          is_demo?: boolean;
          payment_method_category?: string | null;
          provider_transaction_id?: string | null;
          receipt_reference?: string | null;
          refund_status?: string;
          settlement_status?: string;
          status?: string;
          tax_year?: number | null;
          transaction_at?: string | null;
        };
        Update: {
          amount_minor?: number;
          created_at?: string;
          currency_code?: string;
          donor_user_id?: string | null;
          fair_market_value_minor?: number | null;
          finalized_at?: string | null;
          giving_provider_id?: string;
          goods_or_services_provided?: boolean;
          id?: string;
          is_demo?: boolean;
          payment_method_category?: string | null;
          provider_transaction_id?: string | null;
          receipt_reference?: string | null;
          refund_status?: string;
          settlement_status?: string;
          status?: string;
          tax_year?: number | null;
          transaction_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "donation_transactions_donor_user_id_fkey";
            columns: ["donor_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "donation_transactions_giving_provider_id_fkey";
            columns: ["giving_provider_id"];
            isOneToOne: false;
            referencedRelation: "giving_providers";
            referencedColumns: ["id"];
          },
        ];
      };
      economic_event_lines: {
        Row: {
          account_reference: string | null;
          amount_minor: number;
          created_at: string;
          currency_code: string;
          economic_event_id: string;
          id: number;
          line_type: string;
        };
        Insert: {
          account_reference?: string | null;
          amount_minor: number;
          created_at?: string;
          currency_code?: string;
          economic_event_id: string;
          id?: never;
          line_type: string;
        };
        Update: {
          account_reference?: string | null;
          amount_minor?: number;
          created_at?: string;
          currency_code?: string;
          economic_event_id?: string;
          id?: never;
          line_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "economic_event_lines_economic_event_id_fkey";
            columns: ["economic_event_id"];
            isOneToOne: false;
            referencedRelation: "economic_events";
            referencedColumns: ["id"];
          },
        ];
      };
      economic_events: {
        Row: {
          created_at: string;
          created_by: string | null;
          effective_at: string;
          event_type: string;
          finalized_at: string | null;
          id: string;
          is_demo: boolean;
          metadata: Json;
          reverses_event_id: string | null;
          source_id: string | null;
          source_type: string | null;
          status: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          effective_at?: string;
          event_type: string;
          finalized_at?: string | null;
          id?: string;
          is_demo?: boolean;
          metadata?: Json;
          reverses_event_id?: string | null;
          source_id?: string | null;
          source_type?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          effective_at?: string;
          event_type?: string;
          finalized_at?: string | null;
          id?: string;
          is_demo?: boolean;
          metadata?: Json;
          reverses_event_id?: string | null;
          source_id?: string | null;
          source_type?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "economic_events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "economic_events_reverses_event_id_fkey";
            columns: ["reverses_event_id"];
            isOneToOne: false;
            referencedRelation: "economic_events";
            referencedColumns: ["id"];
          },
        ];
      };
      event_attendees: {
        Row: {
          created_at: string;
          event_id: string;
          id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          event_id: string;
          id?: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          event_id?: string;
          id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_attendees_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_attendees_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      event_participants: {
        Row: {
          created_at: string;
          created_by: string;
          event_id: string;
          id: string;
          organization_id: string;
          role: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          event_id: string;
          id?: string;
          organization_id: string;
          role: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          event_id?: string;
          id?: string;
          organization_id?: string;
          role?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "event_participants_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_participants_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_participants_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      events: {
        Row: {
          audience: string;
          category: string;
          created_at: string;
          created_by: string;
          details: string | null;
          directory_listing_id: string | null;
          ends_at: string | null;
          event_url: string | null;
          id: string;
          image_path: string | null;
          import_job_id: string | null;
          is_demo: boolean;
          is_online: boolean;
          organization_id: string | null;
          published_at: string | null;
          service_area: string | null;
          source_kind: string;
          source_observed_at: string | null;
          source_reference: string | null;
          source_system_id: string | null;
          source_url: string | null;
          starts_at: string | null;
          status: Database["public"]["Enums"]["record_status"];
          summary: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          audience: string;
          category: string;
          created_at?: string;
          created_by: string;
          details?: string | null;
          directory_listing_id?: string | null;
          ends_at?: string | null;
          event_url?: string | null;
          id?: string;
          image_path?: string | null;
          import_job_id?: string | null;
          is_demo?: boolean;
          is_online?: boolean;
          organization_id?: string | null;
          published_at?: string | null;
          service_area?: string | null;
          source_kind?: string;
          source_observed_at?: string | null;
          source_reference?: string | null;
          source_system_id?: string | null;
          source_url?: string | null;
          starts_at?: string | null;
          status?: Database["public"]["Enums"]["record_status"];
          summary: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          audience?: string;
          category?: string;
          created_at?: string;
          created_by?: string;
          details?: string | null;
          directory_listing_id?: string | null;
          ends_at?: string | null;
          event_url?: string | null;
          id?: string;
          image_path?: string | null;
          import_job_id?: string | null;
          is_demo?: boolean;
          is_online?: boolean;
          organization_id?: string | null;
          published_at?: string | null;
          service_area?: string | null;
          source_kind?: string;
          source_observed_at?: string | null;
          source_reference?: string | null;
          source_system_id?: string | null;
          source_url?: string | null;
          starts_at?: string | null;
          status?: Database["public"]["Enums"]["record_status"];
          summary?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_directory_listing_id_fkey";
            columns: ["directory_listing_id"];
            isOneToOne: false;
            referencedRelation: "organization_directory_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_import_job_id_fkey";
            columns: ["import_job_id"];
            isOneToOne: false;
            referencedRelation: "import_jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      giving_providers: {
        Row: {
          configuration_reference: string | null;
          created_at: string;
          id: string;
          is_demo: boolean;
          name: string;
          provider_type: string;
          status: string;
        };
        Insert: {
          configuration_reference?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          name: string;
          provider_type: string;
          status?: string;
        };
        Update: {
          configuration_reference?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          name?: string;
          provider_type?: string;
          status?: string;
        };
        Relationships: [];
      };
      guardian_pet_preferences: {
        Row: {
          contact_method: string;
          created_at: string;
          event_invites: string;
          guardian_id: string;
          offer_interests: string[];
          pet_id: string;
          rehoming_wish: string | null;
          sharing_preference: string;
          updated_at: string;
        };
        Insert: {
          contact_method?: string;
          created_at?: string;
          event_invites?: string;
          guardian_id: string;
          offer_interests?: string[];
          pet_id: string;
          rehoming_wish?: string | null;
          sharing_preference?: string;
          updated_at?: string;
        };
        Update: {
          contact_method?: string;
          created_at?: string;
          event_invites?: string;
          guardian_id?: string;
          offer_interests?: string[];
          pet_id?: string;
          rehoming_wish?: string | null;
          sharing_preference?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guardian_pet_preferences_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardian_pet_preferences_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
        ];
      };
      guardian_private_details: {
        Row: {
          city: string | null;
          created_at: string;
          emergency_contact_name: string | null;
          emergency_contact_phone: string | null;
          emergency_contact_relationship: string | null;
          guardian_id: string;
          offer_interests: string[];
          postal_code: string | null;
          state_province: string | null;
          street_address_1: string | null;
          street_address_2: string | null;
          updated_at: string;
        };
        Insert: {
          city?: string | null;
          created_at?: string;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          emergency_contact_relationship?: string | null;
          guardian_id: string;
          offer_interests?: string[];
          postal_code?: string | null;
          state_province?: string | null;
          street_address_1?: string | null;
          street_address_2?: string | null;
          updated_at?: string;
        };
        Update: {
          city?: string | null;
          created_at?: string;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          emergency_contact_relationship?: string | null;
          guardian_id?: string;
          offer_interests?: string[];
          postal_code?: string | null;
          state_province?: string | null;
          street_address_1?: string | null;
          street_address_2?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guardian_private_details_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      guardianship_invitations: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          invitation_kind: string;
          invited_by: string | null;
          inviter_guardianship_id: string;
          is_demo: boolean;
          pet_id: string;
          responded_at: string | null;
          responded_by: string | null;
          resulting_guardianship_id: string | null;
          status: string;
          status_reason: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          invitation_kind: string;
          invited_by?: string | null;
          inviter_guardianship_id: string;
          is_demo?: boolean;
          pet_id: string;
          responded_at?: string | null;
          responded_by?: string | null;
          resulting_guardianship_id?: string | null;
          status?: string;
          status_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          invitation_kind?: string;
          invited_by?: string | null;
          inviter_guardianship_id?: string;
          is_demo?: boolean;
          pet_id?: string;
          responded_at?: string | null;
          responded_by?: string | null;
          resulting_guardianship_id?: string | null;
          status?: string;
          status_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guardianship_invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianship_invitations_inviter_guardianship_id_fkey";
            columns: ["inviter_guardianship_id"];
            isOneToOne: false;
            referencedRelation: "guardianships";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianship_invitations_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianship_invitations_responded_by_fkey";
            columns: ["responded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianship_invitations_resulting_guardianship_id_fkey";
            columns: ["resulting_guardianship_id"];
            isOneToOne: false;
            referencedRelation: "guardianships";
            referencedColumns: ["id"];
          },
        ];
      };
      guardianships: {
        Row: {
          end_reason: string | null;
          ended_at: string | null;
          ended_by: string | null;
          guardian_id: string;
          id: string;
          invitation_id: string | null;
          pet_id: string;
          relationship: string;
          start_reason: string;
          started_at: string;
          started_by: string | null;
          status: string;
        };
        Insert: {
          end_reason?: string | null;
          ended_at?: string | null;
          ended_by?: string | null;
          guardian_id: string;
          id?: string;
          invitation_id?: string | null;
          pet_id: string;
          relationship?: string;
          start_reason?: string;
          started_at?: string;
          started_by?: string | null;
          status?: string;
        };
        Update: {
          end_reason?: string | null;
          ended_at?: string | null;
          ended_by?: string | null;
          guardian_id?: string;
          id?: string;
          invitation_id?: string | null;
          pet_id?: string;
          relationship?: string;
          start_reason?: string;
          started_at?: string;
          started_by?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guardianships_ended_by_fkey";
            columns: ["ended_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianships_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianships_invitation_fk";
            columns: ["invitation_id"];
            isOneToOne: false;
            referencedRelation: "guardianship_invitations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianships_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guardianships_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      import_jobs: {
        Row: {
          completed_at: string | null;
          created_at: string;
          created_by: string;
          error_summary: string | null;
          id: string;
          import_type: string;
          is_demo: boolean;
          organization_id: string | null;
          records_created: number;
          records_received: number;
          records_rejected: number;
          records_skipped: number;
          records_unchanged: number;
          records_updated: number;
          result_detail: Json | null;
          source_reference: string | null;
          source_system_id: string | null;
          started_at: string | null;
          status: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          created_by: string;
          error_summary?: string | null;
          id?: string;
          import_type: string;
          is_demo?: boolean;
          organization_id?: string | null;
          records_created?: number;
          records_received?: number;
          records_rejected?: number;
          records_skipped?: number;
          records_unchanged?: number;
          records_updated?: number;
          result_detail?: Json | null;
          source_reference?: string | null;
          source_system_id?: string | null;
          started_at?: string | null;
          status?: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          created_by?: string;
          error_summary?: string | null;
          id?: string;
          import_type?: string;
          is_demo?: boolean;
          organization_id?: string | null;
          records_created?: number;
          records_received?: number;
          records_rejected?: number;
          records_skipped?: number;
          records_unchanged?: number;
          records_updated?: number;
          result_detail?: Json | null;
          source_reference?: string | null;
          source_system_id?: string | null;
          started_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_jobs_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_jobs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_jobs_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      lifecycle_event_types: {
        Row: {
          code: string;
          is_active: boolean;
          is_live_outcome: boolean | null;
          label: string;
          shelter_animals_count_category: string | null;
        };
        Insert: {
          code: string;
          is_active?: boolean;
          is_live_outcome?: boolean | null;
          label: string;
          shelter_animals_count_category?: string | null;
        };
        Update: {
          code?: string;
          is_active?: boolean;
          is_live_outcome?: boolean | null;
          label?: string;
          shelter_animals_count_category?: string | null;
        };
        Relationships: [];
      };
      market_sides: {
        Row: {
          code: string;
          created_at: string;
          label: string;
          sort_order: number;
        };
        Insert: {
          code: string;
          created_at?: string;
          label: string;
          sort_order: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          label?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          body: string;
          conversation_id: string;
          created_at: string;
          id: string;
          sender_id: string;
        };
        Insert: {
          body: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          sender_id: string;
        };
        Update: {
          body?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_claim_evidence_snapshots: {
        Row: {
          adoption_record_id: string | null;
          benefit_id: string;
          claim_id: string;
          eligibility_basis: string;
          evaluated_item_id: string | null;
          evaluated_item_revision: number | null;
          is_demo: boolean;
          item_group_id: string | null;
          item_group_revision: number | null;
          market_side: string;
          member_group_id: string | null;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          recorded_at: string;
          scope_item_id: string | null;
          scope_kind: string;
          tier_applied: string;
          transition_id: string | null;
        };
        Insert: {
          adoption_record_id?: string | null;
          benefit_id: string;
          claim_id: string;
          eligibility_basis?: string;
          evaluated_item_id?: string | null;
          evaluated_item_revision?: number | null;
          is_demo?: boolean;
          item_group_id?: string | null;
          item_group_revision?: number | null;
          market_side: string;
          member_group_id?: string | null;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          recorded_at?: string;
          scope_item_id?: string | null;
          scope_kind: string;
          tier_applied: string;
          transition_id?: string | null;
        };
        Update: {
          adoption_record_id?: string | null;
          benefit_id?: string;
          claim_id?: string;
          eligibility_basis?: string;
          evaluated_item_id?: string | null;
          evaluated_item_revision?: number | null;
          is_demo?: boolean;
          item_group_id?: string | null;
          item_group_revision?: number | null;
          market_side?: string;
          member_group_id?: string | null;
          offer_id?: string;
          offer_version_id?: string;
          organization_id?: string;
          recorded_at?: string;
          scope_item_id?: string | null;
          scope_kind?: string;
          tier_applied?: string;
          transition_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "offer_claim_evidence_snapsho_evaluated_item_id_evaluated__fkey1";
            columns: [
              "evaluated_item_id",
              "evaluated_item_revision",
              "member_group_id",
            ];
            isOneToOne: false;
            referencedRelation: "catalog_item_revisions";
            referencedColumns: ["item_id", "revision", "item_group_id"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshot_benefit_id_offer_version_id__fkey";
            columns: ["benefit_id", "offer_version_id", "tier_applied"];
            isOneToOne: false;
            referencedRelation: "offer_version_benefits";
            referencedColumns: ["id", "offer_version_id", "tier"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshot_claim_id_offer_id_offer_vers_fkey";
            columns: ["claim_id", "offer_id", "offer_version_id"];
            isOneToOne: false;
            referencedRelation: "offer_claims";
            referencedColumns: ["id", "offer_id", "offer_version_id"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshot_evaluated_item_id_evaluated__fkey";
            columns: [
              "evaluated_item_id",
              "evaluated_item_revision",
              "organization_id",
              "market_side",
            ];
            isOneToOne: false;
            referencedRelation: "catalog_item_revisions";
            referencedColumns: [
              "item_id",
              "revision",
              "organization_id",
              "market_side",
            ];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshot_item_group_id_item_group_rev_fkey";
            columns: ["item_group_id", "item_group_revision"];
            isOneToOne: false;
            referencedRelation: "catalog_item_group_revisions";
            referencedColumns: ["group_id", "revision"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshot_offer_version_id_item_group__fkey";
            columns: ["offer_version_id", "item_group_id"];
            isOneToOne: false;
            referencedRelation: "offer_version_scopes";
            referencedColumns: ["offer_version_id", "item_group_id"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshot_offer_version_id_scope_item__fkey";
            columns: ["offer_version_id", "scope_item_id"];
            isOneToOne: false;
            referencedRelation: "offer_version_scope_items";
            referencedColumns: ["offer_version_id", "item_id"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshots_adoption_record_id_fkey";
            columns: ["adoption_record_id"];
            isOneToOne: false;
            referencedRelation: "pet_adoption_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshots_offer_side_fkey";
            columns: ["offer_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshots_offer_version_id_offer_id_fkey";
            columns: ["offer_version_id", "offer_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id", "offer_id"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshots_offer_version_id_scope_kind_fkey";
            columns: ["offer_version_id", "scope_kind"];
            isOneToOne: false;
            referencedRelation: "offer_version_scopes";
            referencedColumns: ["offer_version_id", "scope_kind"];
          },
          {
            foreignKeyName: "offer_claim_evidence_snapshots_transition_id_fkey";
            columns: ["transition_id"];
            isOneToOne: false;
            referencedRelation: "pet_compassionate_transitions";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_claims: {
        Row: {
          cancelled_at: string | null;
          claim_code: string;
          claimed_at: string;
          expires_at: string | null;
          guardian_id: string | null;
          id: string;
          is_demo: boolean;
          offer_id: string;
          offer_version_id: string;
          pet_id: string | null;
          shelter_organization_id: string | null;
          status: string;
          token_id: string | null;
        };
        Insert: {
          cancelled_at?: string | null;
          claim_code: string;
          claimed_at?: string;
          expires_at?: string | null;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          offer_id: string;
          offer_version_id: string;
          pet_id?: string | null;
          shelter_organization_id?: string | null;
          status?: string;
          token_id?: string | null;
        };
        Update: {
          cancelled_at?: string | null;
          claim_code?: string;
          claimed_at?: string;
          expires_at?: string | null;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          offer_id?: string;
          offer_version_id?: string;
          pet_id?: string | null;
          shelter_organization_id?: string | null;
          status?: string;
          token_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "offer_claims_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_claims_offer_id_fkey";
            columns: ["offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_claims_offer_version_id_fkey";
            columns: ["offer_version_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_claims_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_claims_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_comments: {
        Row: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          offer_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          author_id: string;
          body: string;
          created_at?: string;
          id?: string;
          offer_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          offer_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offer_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_comments_offer_id_fkey";
            columns: ["offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_eligibility_rules: {
        Row: {
          created_at: string;
          id: string;
          offer_version_id: string;
          operator: string;
          rule_type: string;
          rule_value: Json;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          offer_version_id: string;
          operator?: string;
          rule_type: string;
          rule_value: Json;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          offer_version_id?: string;
          operator?: string;
          rule_type?: string;
          rule_value?: Json;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "offer_eligibility_rules_offer_version_id_fkey";
            columns: ["offer_version_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_locations: {
        Row: {
          applicability: string;
          id: string;
          offer_version_id: string;
          organization_location_id: string | null;
        };
        Insert: {
          applicability: string;
          id?: string;
          offer_version_id: string;
          organization_location_id?: string | null;
        };
        Update: {
          applicability?: string;
          id?: string;
          offer_version_id?: string;
          organization_location_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "offer_locations_offer_version_id_fkey";
            columns: ["offer_version_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_locations_organization_location_id_fkey";
            columns: ["organization_location_id"];
            isOneToOne: false;
            referencedRelation: "organization_locations";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_version_benefit_policies: {
        Row: {
          created_at: string;
          created_by: string;
          is_demo: boolean;
          market_side: string;
          merchant_terms_acknowledged_at: string | null;
          merchant_terms_acknowledged_by: string | null;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          reward_form: string;
          updated_at: string;
          updated_by: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          is_demo?: boolean;
          market_side: string;
          merchant_terms_acknowledged_at?: string | null;
          merchant_terms_acknowledged_by?: string | null;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          reward_form: string;
          updated_at?: string;
          updated_by: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          is_demo?: boolean;
          market_side?: string;
          merchant_terms_acknowledged_at?: string | null;
          merchant_terms_acknowledged_by?: string | null;
          offer_id?: string;
          offer_version_id?: string;
          organization_id?: string;
          reward_form?: string;
          updated_at?: string;
          updated_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offer_version_benefit_policie_merchant_terms_acknowledged__fkey";
            columns: ["merchant_terms_acknowledged_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_version_benefit_policies_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_version_benefit_policies_offer_side_fkey";
            columns: ["offer_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_version_benefit_policies_offer_version_id_offer_id_fkey";
            columns: ["offer_version_id", "offer_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id", "offer_id"];
          },
          {
            foreignKeyName: "offer_version_benefit_policies_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_version_benefits: {
        Row: {
          amount_minor: number | null;
          benefit_kind: string;
          buy_quantity: number | null;
          created_at: string;
          created_by: string;
          currency_code: string | null;
          free_item_id: string | null;
          free_item_label: string | null;
          free_item_revision: number | null;
          get_discount_bps: number | null;
          id: string;
          is_demo: boolean;
          market_side: string;
          offer_version_id: string;
          organization_id: string;
          percent_bps: number | null;
          reward_quantity: number | null;
          tier: string;
          updated_at: string;
          updated_by: string;
        };
        Insert: {
          amount_minor?: number | null;
          benefit_kind: string;
          buy_quantity?: number | null;
          created_at?: string;
          created_by: string;
          currency_code?: string | null;
          free_item_id?: string | null;
          free_item_label?: string | null;
          free_item_revision?: number | null;
          get_discount_bps?: number | null;
          id?: string;
          is_demo?: boolean;
          market_side: string;
          offer_version_id: string;
          organization_id: string;
          percent_bps?: number | null;
          reward_quantity?: number | null;
          tier: string;
          updated_at?: string;
          updated_by: string;
        };
        Update: {
          amount_minor?: number | null;
          benefit_kind?: string;
          buy_quantity?: number | null;
          created_at?: string;
          created_by?: string;
          currency_code?: string | null;
          free_item_id?: string | null;
          free_item_label?: string | null;
          free_item_revision?: number | null;
          get_discount_bps?: number | null;
          id?: string;
          is_demo?: boolean;
          market_side?: string;
          offer_version_id?: string;
          organization_id?: string;
          percent_bps?: number | null;
          reward_quantity?: number | null;
          tier?: string;
          updated_at?: string;
          updated_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offer_version_benefits_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_version_benefits_free_item_id_free_item_revision_fkey";
            columns: ["free_item_id", "free_item_revision"];
            isOneToOne: false;
            referencedRelation: "catalog_item_revisions";
            referencedColumns: ["item_id", "revision"];
          },
          {
            foreignKeyName: "offer_version_benefits_free_item_id_organization_id_market_fkey";
            columns: ["free_item_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_items";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_version_benefits_offer_version_id_organization_id_ma_fkey";
            columns: ["offer_version_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "offer_version_benefit_policies";
            referencedColumns: [
              "offer_version_id",
              "organization_id",
              "market_side",
            ];
          },
          {
            foreignKeyName: "offer_version_benefits_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_version_scope_group_confirmations: {
        Row: {
          confirmed_by: string;
          created_at: string;
          group_revision: number;
          id: number;
          is_demo: boolean;
          item_group_id: string;
          market_side: string;
          offer_version_id: string;
          organization_id: string;
          reason: string | null;
        };
        Insert: {
          confirmed_by: string;
          created_at?: string;
          group_revision: number;
          id?: never;
          is_demo?: boolean;
          item_group_id: string;
          market_side: string;
          offer_version_id: string;
          organization_id: string;
          reason?: string | null;
        };
        Update: {
          confirmed_by?: string;
          created_at?: string;
          group_revision?: number;
          id?: never;
          is_demo?: boolean;
          item_group_id?: string;
          market_side?: string;
          offer_version_id?: string;
          organization_id?: string;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "offer_version_scope_group_con_item_group_id_group_revision_fkey";
            columns: ["item_group_id", "group_revision"];
            isOneToOne: false;
            referencedRelation: "catalog_item_group_revisions";
            referencedColumns: ["group_id", "revision"];
          },
          {
            foreignKeyName: "offer_version_scope_group_con_item_group_id_organization_i_fkey";
            columns: ["item_group_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_item_groups";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_version_scope_group_con_offer_version_id_item_group__fkey";
            columns: ["offer_version_id", "item_group_id"];
            isOneToOne: false;
            referencedRelation: "offer_version_scopes";
            referencedColumns: ["offer_version_id", "item_group_id"];
          },
          {
            foreignKeyName: "offer_version_scope_group_confirmations_confirmed_by_fkey";
            columns: ["confirmed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_version_scope_items: {
        Row: {
          created_at: string;
          created_by: string;
          is_demo: boolean;
          item_id: string;
          item_revision: number;
          market_side: string;
          offer_version_id: string;
          organization_id: string;
          scope_kind: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          is_demo?: boolean;
          item_id: string;
          item_revision: number;
          market_side: string;
          offer_version_id: string;
          organization_id: string;
          scope_kind?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          is_demo?: boolean;
          item_id?: string;
          item_revision?: number;
          market_side?: string;
          offer_version_id?: string;
          organization_id?: string;
          scope_kind?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offer_version_scope_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_version_scope_items_item_id_item_revision_fkey";
            columns: ["item_id", "item_revision"];
            isOneToOne: false;
            referencedRelation: "catalog_item_revisions";
            referencedColumns: ["item_id", "revision"];
          },
          {
            foreignKeyName: "offer_version_scope_items_item_id_organization_id_market_s_fkey";
            columns: ["item_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_items";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_version_scope_items_offer_version_id_organization_id_fkey";
            columns: [
              "offer_version_id",
              "organization_id",
              "market_side",
              "scope_kind",
            ];
            isOneToOne: false;
            referencedRelation: "offer_version_scopes";
            referencedColumns: [
              "offer_version_id",
              "organization_id",
              "market_side",
              "scope_kind",
            ];
          },
        ];
      };
      offer_version_scopes: {
        Row: {
          created_at: string;
          created_by: string;
          is_demo: boolean;
          item_group_id: string | null;
          item_group_revision: number | null;
          market_side: string;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          scope_kind: string;
          updated_at: string;
          updated_by: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          is_demo?: boolean;
          item_group_id?: string | null;
          item_group_revision?: number | null;
          market_side: string;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          scope_kind: string;
          updated_at?: string;
          updated_by: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          is_demo?: boolean;
          item_group_id?: string | null;
          item_group_revision?: number | null;
          market_side?: string;
          offer_id?: string;
          offer_version_id?: string;
          organization_id?: string;
          scope_kind?: string;
          updated_at?: string;
          updated_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offer_version_scopes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_version_scopes_item_group_id_item_group_revision_fkey";
            columns: ["item_group_id", "item_group_revision"];
            isOneToOne: false;
            referencedRelation: "catalog_item_group_revisions";
            referencedColumns: ["group_id", "revision"];
          },
          {
            foreignKeyName: "offer_version_scopes_item_group_id_organization_id_market__fkey";
            columns: ["item_group_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "catalog_item_groups";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_version_scopes_offer_side_fkey";
            columns: ["offer_id", "organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id", "organization_id", "market_side"];
          },
          {
            foreignKeyName: "offer_version_scopes_offer_version_id_offer_id_fkey";
            columns: ["offer_version_id", "offer_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id", "offer_id"];
          },
          {
            foreignKeyName: "offer_version_scopes_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      offer_versions: {
        Row: {
          availability_limit: number | null;
          claim_window_days: number;
          created_at: string;
          created_by: string;
          details: string | null;
          disclosure: string | null;
          draft_revision: number;
          eligibility_kind: string;
          ends_at: string | null;
          event_id: string | null;
          id: string;
          offer_id: string;
          open_ended: boolean;
          per_pet_limit: number | null;
          per_user_limit: number | null;
          published_at: string | null;
          redemption_instructions: string | null;
          source_url: string | null;
          standard_price_minor: number | null;
          starts_at: string | null;
          status: string;
          summary: string;
          terms: string | null;
          title: string;
          version_number: number;
        };
        Insert: {
          availability_limit?: number | null;
          claim_window_days?: number;
          created_at?: string;
          created_by: string;
          details?: string | null;
          disclosure?: string | null;
          draft_revision?: number;
          eligibility_kind?: string;
          ends_at?: string | null;
          event_id?: string | null;
          id?: string;
          offer_id: string;
          open_ended?: boolean;
          per_pet_limit?: number | null;
          per_user_limit?: number | null;
          published_at?: string | null;
          redemption_instructions?: string | null;
          source_url?: string | null;
          standard_price_minor?: number | null;
          starts_at?: string | null;
          status?: string;
          summary: string;
          terms?: string | null;
          title: string;
          version_number: number;
        };
        Update: {
          availability_limit?: number | null;
          claim_window_days?: number;
          created_at?: string;
          created_by?: string;
          details?: string | null;
          disclosure?: string | null;
          draft_revision?: number;
          eligibility_kind?: string;
          ends_at?: string | null;
          event_id?: string | null;
          id?: string;
          offer_id?: string;
          open_ended?: boolean;
          per_pet_limit?: number | null;
          per_user_limit?: number | null;
          published_at?: string | null;
          redemption_instructions?: string | null;
          source_url?: string | null;
          standard_price_minor?: number | null;
          starts_at?: string | null;
          status?: string;
          summary?: string;
          terms?: string | null;
          title?: string;
          version_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "offer_versions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_versions_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offer_versions_offer_id_fkey";
            columns: ["offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
        ];
      };
      offers: {
        Row: {
          category: string;
          classification: string;
          client_request_id: string | null;
          created_at: string;
          created_by: string;
          cta_label: string | null;
          current_version_id: string | null;
          destination_url: string | null;
          details: string | null;
          eligibility: string | null;
          event_id: string | null;
          expires_at: string | null;
          id: string;
          image_confirmed_at: string | null;
          image_confirmed_by: string | null;
          image_path: string | null;
          image_source_url: string | null;
          image_url: string | null;
          image_urls: string[];
          is_demo: boolean;
          last_verified_at: string | null;
          market_side: string;
          organization_id: string | null;
          product_label: string | null;
          published_at: string | null;
          redemption_instructions: string | null;
          request_hash: string | null;
          starts_at: string | null;
          status: Database["public"]["Enums"]["record_status"];
          summary: string;
          suspended_at: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          category: string;
          classification?: string;
          client_request_id?: string | null;
          created_at?: string;
          created_by: string;
          cta_label?: string | null;
          current_version_id?: string | null;
          destination_url?: string | null;
          details?: string | null;
          eligibility?: string | null;
          event_id?: string | null;
          expires_at?: string | null;
          id?: string;
          image_confirmed_at?: string | null;
          image_confirmed_by?: string | null;
          image_path?: string | null;
          image_source_url?: string | null;
          image_url?: string | null;
          image_urls?: string[];
          is_demo?: boolean;
          last_verified_at?: string | null;
          market_side: string;
          organization_id?: string | null;
          product_label?: string | null;
          published_at?: string | null;
          redemption_instructions?: string | null;
          request_hash?: string | null;
          starts_at?: string | null;
          status?: Database["public"]["Enums"]["record_status"];
          summary: string;
          suspended_at?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          category?: string;
          classification?: string;
          client_request_id?: string | null;
          created_at?: string;
          created_by?: string;
          cta_label?: string | null;
          current_version_id?: string | null;
          destination_url?: string | null;
          details?: string | null;
          eligibility?: string | null;
          event_id?: string | null;
          expires_at?: string | null;
          id?: string;
          image_confirmed_at?: string | null;
          image_confirmed_by?: string | null;
          image_path?: string | null;
          image_source_url?: string | null;
          image_url?: string | null;
          image_urls?: string[];
          is_demo?: boolean;
          last_verified_at?: string | null;
          market_side?: string;
          organization_id?: string | null;
          product_label?: string | null;
          published_at?: string | null;
          redemption_instructions?: string | null;
          request_hash?: string | null;
          starts_at?: string | null;
          status?: Database["public"]["Enums"]["record_status"];
          summary?: string;
          suspended_at?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "offers_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offers_current_version_fk";
            columns: ["current_version_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offers_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offers_image_confirmed_by_fkey";
            columns: ["image_confirmed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offers_market_side_fkey";
            columns: ["market_side"];
            isOneToOne: false;
            referencedRelation: "market_sides";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "offers_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_access_requests: {
        Row: {
          claimant_role_title: string | null;
          created_at: string;
          directory_listing_id: string | null;
          id: string;
          organization_id: string | null;
          reason: string | null;
          request_type: string;
          requester_id: string;
          requester_snapshot: Json;
          resolution_reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
          verification_method: string | null;
        };
        Insert: {
          claimant_role_title?: string | null;
          created_at?: string;
          directory_listing_id?: string | null;
          id?: string;
          organization_id?: string | null;
          reason?: string | null;
          request_type: string;
          requester_id: string;
          requester_snapshot?: Json;
          resolution_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          verification_method?: string | null;
        };
        Update: {
          claimant_role_title?: string | null;
          created_at?: string;
          directory_listing_id?: string | null;
          id?: string;
          organization_id?: string | null;
          reason?: string | null;
          request_type?: string;
          requester_id?: string;
          requester_snapshot?: Json;
          resolution_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          verification_method?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organization_access_requests_directory_listing_id_fkey";
            columns: ["directory_listing_id"];
            isOneToOne: false;
            referencedRelation: "organization_directory_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_access_requests_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_access_requests_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_access_requests_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_business_hours: {
        Row: {
          closes_at: string | null;
          day_of_week: number;
          is_closed: boolean;
          opens_at: string | null;
          organization_id: string;
        };
        Insert: {
          closes_at?: string | null;
          day_of_week: number;
          is_closed?: boolean;
          opens_at?: string | null;
          organization_id: string;
        };
        Update: {
          closes_at?: string | null;
          day_of_week?: number;
          is_closed?: boolean;
          opens_at?: string | null;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_business_hours_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_candidate_dismissals: {
        Row: {
          created_at: string;
          dismissed_by: string;
          draft_id: string;
          organization_id: string;
          reason: string | null;
        };
        Insert: {
          created_at?: string;
          dismissed_by: string;
          draft_id: string;
          organization_id: string;
          reason?: string | null;
        };
        Update: {
          created_at?: string;
          dismissed_by?: string;
          draft_id?: string;
          organization_id?: string;
          reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organization_candidate_dismissals_dismissed_by_fkey";
            columns: ["dismissed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_candidate_dismissals_draft_id_fkey";
            columns: ["draft_id"];
            isOneToOne: false;
            referencedRelation: "organization_onboarding_drafts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_candidate_dismissals_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_categories: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          category_id: string;
          is_primary: boolean;
          market_side: string | null;
          organization_id: string;
        };
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          category_id: string;
          is_primary?: boolean;
          market_side?: string | null;
          organization_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          category_id?: string;
          is_primary?: boolean;
          market_side?: string | null;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_categories_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_categories_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "partner_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_categories_market_side_fkey";
            columns: ["market_side"];
            isOneToOne: false;
            referencedRelation: "market_sides";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organization_categories_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_connections: {
        Row: {
          connection_type: string;
          created_at: string;
          created_by: string;
          id: string;
          recipient_organization_id: string;
          requester_organization_id: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          connection_type: string;
          created_at?: string;
          created_by: string;
          id?: string;
          recipient_organization_id: string;
          requester_organization_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          connection_type?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          recipient_organization_id?: string;
          requester_organization_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_connections_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_connections_recipient_organization_id_fkey";
            columns: ["recipient_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_connections_requester_organization_id_fkey";
            columns: ["requester_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_directory_listings: {
        Row: {
          category_code: string | null;
          city: string | null;
          contact_changed_at: string;
          country_code: string;
          created_at: string;
          created_by: string;
          display_name: string;
          id: string;
          import_job_id: string | null;
          is_demo: boolean;
          latitude: number | null;
          listing_status: string;
          longitude: number | null;
          merged_into_listing_id: string | null;
          normalized_name: string | null;
          organization_id: string | null;
          organization_type_code: string;
          postal_code: string | null;
          provenance_code: string;
          public_email: string | null;
          public_phone: string | null;
          public_phone_e164: string | null;
          source_observed_at: string | null;
          source_reference: string | null;
          source_system_id: string;
          source_url: string | null;
          state_province: string | null;
          status_reason: string | null;
          street_address_1: string | null;
          updated_at: string;
          website_domain: string | null;
          website_url: string | null;
        };
        Insert: {
          category_code?: string | null;
          city?: string | null;
          contact_changed_at: string;
          country_code?: string;
          created_at?: string;
          created_by: string;
          display_name: string;
          id?: string;
          import_job_id?: string | null;
          is_demo?: boolean;
          latitude?: number | null;
          listing_status?: string;
          longitude?: number | null;
          merged_into_listing_id?: string | null;
          normalized_name?: string | null;
          organization_id?: string | null;
          organization_type_code: string;
          postal_code?: string | null;
          provenance_code: string;
          public_email?: string | null;
          public_phone?: string | null;
          public_phone_e164?: string | null;
          source_observed_at?: string | null;
          source_reference?: string | null;
          source_system_id: string;
          source_url?: string | null;
          state_province?: string | null;
          status_reason?: string | null;
          street_address_1?: string | null;
          updated_at?: string;
          website_domain?: string | null;
          website_url?: string | null;
        };
        Update: {
          category_code?: string | null;
          city?: string | null;
          contact_changed_at?: string;
          country_code?: string;
          created_at?: string;
          created_by?: string;
          display_name?: string;
          id?: string;
          import_job_id?: string | null;
          is_demo?: boolean;
          latitude?: number | null;
          listing_status?: string;
          longitude?: number | null;
          merged_into_listing_id?: string | null;
          normalized_name?: string | null;
          organization_id?: string | null;
          organization_type_code?: string;
          postal_code?: string | null;
          provenance_code?: string;
          public_email?: string | null;
          public_phone?: string | null;
          public_phone_e164?: string | null;
          source_observed_at?: string | null;
          source_reference?: string | null;
          source_system_id?: string;
          source_url?: string | null;
          state_province?: string | null;
          status_reason?: string | null;
          street_address_1?: string | null;
          updated_at?: string;
          website_domain?: string | null;
          website_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organization_directory_listings_category_code_fkey";
            columns: ["category_code"];
            isOneToOne: false;
            referencedRelation: "partner_categories";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organization_directory_listings_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_directory_listings_import_job_id_fkey";
            columns: ["import_job_id"];
            isOneToOne: false;
            referencedRelation: "import_jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_directory_listings_merged_into_listing_id_fkey";
            columns: ["merged_into_listing_id"];
            isOneToOne: false;
            referencedRelation: "organization_directory_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_directory_listings_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_directory_listings_organization_type_code_fkey";
            columns: ["organization_type_code"];
            isOneToOne: false;
            referencedRelation: "organization_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organization_directory_listings_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organization_directory_listings_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_duplicate_review_cases: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          possible_duplicate_organization_id: string;
          primary_organization_id: string;
          reason: string | null;
          resolution_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          possible_duplicate_organization_id: string;
          primary_organization_id: string;
          reason?: string | null;
          resolution_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          possible_duplicate_organization_id?: string;
          primary_organization_id?: string;
          reason?: string | null;
          resolution_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_duplicate_review_case_primary_organization_id_fkey";
            columns: ["primary_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_duplicate_review_cases_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_duplicate_review_cases_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_duplicate_review_possible_duplicate_organizat_fkey";
            columns: ["possible_duplicate_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_locations: {
        Row: {
          address_confirmed_at: string | null;
          city: string | null;
          country_code: string;
          created_at: string;
          created_by: string;
          id: string;
          is_demo: boolean;
          is_primary: boolean;
          latitude: number | null;
          location_type: string;
          longitude: number | null;
          name: string | null;
          organization_id: string;
          phone: string | null;
          postal_code: string | null;
          state_province: string | null;
          street_address_1: string | null;
          street_address_2: string | null;
          timezone: string | null;
          updated_at: string;
        };
        Insert: {
          address_confirmed_at?: string | null;
          city?: string | null;
          country_code?: string;
          created_at?: string;
          created_by: string;
          id?: string;
          is_demo?: boolean;
          is_primary?: boolean;
          latitude?: number | null;
          location_type: string;
          longitude?: number | null;
          name?: string | null;
          organization_id: string;
          phone?: string | null;
          postal_code?: string | null;
          state_province?: string | null;
          street_address_1?: string | null;
          street_address_2?: string | null;
          timezone?: string | null;
          updated_at?: string;
        };
        Update: {
          address_confirmed_at?: string | null;
          city?: string | null;
          country_code?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          is_demo?: boolean;
          is_primary?: boolean;
          latitude?: number | null;
          location_type?: string;
          longitude?: number | null;
          name?: string | null;
          organization_id?: string;
          phone?: string | null;
          postal_code?: string | null;
          state_province?: string | null;
          street_address_1?: string | null;
          street_address_2?: string | null;
          timezone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_locations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_locations_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_market_side_events: {
        Row: {
          actor_id: string;
          created_at: string;
          from_status: string | null;
          id: number;
          is_demo: boolean;
          market_side: string;
          organization_id: string;
          reason: string | null;
          revision: number;
          to_status: string;
        };
        Insert: {
          actor_id: string;
          created_at?: string;
          from_status?: string | null;
          id?: never;
          is_demo: boolean;
          market_side: string;
          organization_id: string;
          reason?: string | null;
          revision: number;
          to_status: string;
        };
        Update: {
          actor_id?: string;
          created_at?: string;
          from_status?: string | null;
          id?: never;
          is_demo?: boolean;
          market_side?: string;
          organization_id?: string;
          reason?: string | null;
          revision?: number;
          to_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_market_side_event_organization_id_market_side_fkey";
            columns: ["organization_id", "market_side"];
            isOneToOne: false;
            referencedRelation: "organization_market_sides";
            referencedColumns: ["organization_id", "market_side"];
          },
          {
            foreignKeyName: "organization_market_side_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_market_sides: {
        Row: {
          activated_by: string;
          created_at: string;
          ended_at: string | null;
          first_activated_at: string;
          is_demo: boolean;
          market_side: string;
          organization_id: string;
          paused_at: string | null;
          revision: number;
          status: string;
          status_changed_at: string;
          status_changed_by: string;
          status_reason: string | null;
          updated_at: string;
        };
        Insert: {
          activated_by: string;
          created_at?: string;
          ended_at?: string | null;
          first_activated_at?: string;
          is_demo?: boolean;
          market_side: string;
          organization_id: string;
          paused_at?: string | null;
          revision?: number;
          status: string;
          status_changed_at?: string;
          status_changed_by: string;
          status_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          activated_by?: string;
          created_at?: string;
          ended_at?: string | null;
          first_activated_at?: string;
          is_demo?: boolean;
          market_side?: string;
          organization_id?: string;
          paused_at?: string | null;
          revision?: number;
          status?: string;
          status_changed_at?: string;
          status_changed_by?: string;
          status_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_market_sides_activated_by_fkey";
            columns: ["activated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_market_sides_market_side_fkey";
            columns: ["market_side"];
            isOneToOne: false;
            referencedRelation: "market_sides";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organization_market_sides_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_market_sides_status_changed_by_fkey";
            columns: ["status_changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_memberships: {
        Row: {
          created_at: string;
          organization_id: string;
          role: string;
          status: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          organization_id: string;
          role?: string;
          status?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          organization_id?: string;
          role?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_memberships_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_onboarding_drafts: {
        Row: {
          created_at: string;
          created_by: string;
          form_data: Json;
          id: string;
          partner_kind: string;
          resolution_note: string | null;
          resolved_organization_id: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          form_data?: Json;
          id?: string;
          partner_kind: string;
          resolution_note?: string | null;
          resolved_organization_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          form_data?: Json;
          id?: string;
          partner_kind?: string;
          resolution_note?: string | null;
          resolved_organization_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_onboarding_drafts_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_onboarding_drafts_resolved_organization_id_fkey";
            columns: ["resolved_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_partner_profiles: {
        Row: {
          business_model: string;
          created_at: string;
          moderated_at: string | null;
          moderated_by: string | null;
          organization_id: string;
          participation_state: string;
          public_about: string | null;
          public_booking_url: string | null;
          public_description: string | null;
          public_order_url: string | null;
          public_service_area: string | null;
          publication_reason: string | null;
          publication_status: string;
          published_at: string | null;
          species_served: string[];
          updated_at: string;
        };
        Insert: {
          business_model?: string;
          created_at?: string;
          moderated_at?: string | null;
          moderated_by?: string | null;
          organization_id: string;
          participation_state?: string;
          public_about?: string | null;
          public_booking_url?: string | null;
          public_description?: string | null;
          public_order_url?: string | null;
          public_service_area?: string | null;
          publication_reason?: string | null;
          publication_status?: string;
          published_at?: string | null;
          species_served?: string[];
          updated_at?: string;
        };
        Update: {
          business_model?: string;
          created_at?: string;
          moderated_at?: string | null;
          moderated_by?: string | null;
          organization_id?: string;
          participation_state?: string;
          public_about?: string | null;
          public_booking_url?: string | null;
          public_description?: string | null;
          public_order_url?: string | null;
          public_service_area?: string | null;
          publication_reason?: string | null;
          publication_status?: string;
          published_at?: string | null;
          species_served?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_partner_profiles_moderated_by_fkey";
            columns: ["moderated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_partner_profiles_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_private_contacts: {
        Row: {
          operational_contact_email: string | null;
          operational_contact_name: string | null;
          operational_contact_phone: string | null;
          organization_id: string;
          primary_contact_email: string | null;
          primary_contact_name: string | null;
          primary_contact_phone: string | null;
          updated_at: string;
        };
        Insert: {
          operational_contact_email?: string | null;
          operational_contact_name?: string | null;
          operational_contact_phone?: string | null;
          organization_id: string;
          primary_contact_email?: string | null;
          primary_contact_name?: string | null;
          primary_contact_phone?: string | null;
          updated_at?: string;
        };
        Update: {
          operational_contact_email?: string | null;
          operational_contact_name?: string | null;
          operational_contact_phone?: string | null;
          organization_id?: string;
          primary_contact_email?: string | null;
          primary_contact_name?: string | null;
          primary_contact_phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_private_contacts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_relationship_types: {
        Row: {
          code: string;
          is_active: boolean;
          is_directional: boolean;
          label: string;
        };
        Insert: {
          code: string;
          is_active?: boolean;
          is_directional?: boolean;
          label: string;
        };
        Update: {
          code?: string;
          is_active?: boolean;
          is_directional?: boolean;
          label?: string;
        };
        Relationships: [];
      };
      organization_relationships: {
        Row: {
          created_at: string;
          created_by: string;
          ends_at: string | null;
          id: string;
          initiated_by_side: string | null;
          notes: string | null;
          relationship_type_code: string;
          source_organization_id: string;
          starts_at: string;
          status: string;
          target_organization_id: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          ends_at?: string | null;
          id?: string;
          initiated_by_side?: string | null;
          notes?: string | null;
          relationship_type_code: string;
          source_organization_id: string;
          starts_at?: string;
          status?: string;
          target_organization_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          ends_at?: string | null;
          id?: string;
          initiated_by_side?: string | null;
          notes?: string | null;
          relationship_type_code?: string;
          source_organization_id?: string;
          starts_at?: string;
          status?: string;
          target_organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_relationships_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_relationships_relationship_type_code_fkey";
            columns: ["relationship_type_code"];
            isOneToOne: false;
            referencedRelation: "organization_relationship_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organization_relationships_source_organization_id_fkey";
            columns: ["source_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_relationships_target_organization_id_fkey";
            columns: ["target_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_social_links: {
        Row: {
          label: string | null;
          organization_id: string;
          platform: string;
          url: string;
        };
        Insert: {
          label?: string | null;
          organization_id: string;
          platform: string;
          url: string;
        };
        Update: {
          label?: string | null;
          organization_id?: string;
          platform?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_social_links_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_types: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          is_active: boolean;
          label: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          is_active?: boolean;
          label: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          is_active?: boolean;
          label?: string;
        };
        Relationships: [];
      };
      organizations: {
        Row: {
          created_at: string;
          created_by: string;
          description: string | null;
          id: string;
          instagram_handle: string | null;
          is_demo: boolean;
          legal_name: string | null;
          logo_path: string | null;
          organization_type: Database["public"]["Enums"]["organization_type"];
          organization_type_code: string | null;
          parent_organization_id: string | null;
          public_email: string | null;
          public_name: string;
          public_phone: string | null;
          service_area: string | null;
          status: Database["public"]["Enums"]["record_status"];
          updated_at: string;
          verified_at: string | null;
          website_url: string | null;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          description?: string | null;
          id?: string;
          instagram_handle?: string | null;
          is_demo?: boolean;
          legal_name?: string | null;
          logo_path?: string | null;
          organization_type: Database["public"]["Enums"]["organization_type"];
          organization_type_code?: string | null;
          parent_organization_id?: string | null;
          public_email?: string | null;
          public_name: string;
          public_phone?: string | null;
          service_area?: string | null;
          status?: Database["public"]["Enums"]["record_status"];
          updated_at?: string;
          verified_at?: string | null;
          website_url?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          description?: string | null;
          id?: string;
          instagram_handle?: string | null;
          is_demo?: boolean;
          legal_name?: string | null;
          logo_path?: string | null;
          organization_type?: Database["public"]["Enums"]["organization_type"];
          organization_type_code?: string | null;
          parent_organization_id?: string | null;
          public_email?: string | null;
          public_name?: string;
          public_phone?: string | null;
          service_area?: string | null;
          status?: Database["public"]["Enums"]["record_status"];
          updated_at?: string;
          verified_at?: string | null;
          website_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organizations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organizations_organization_type_code_fkey";
            columns: ["organization_type_code"];
            isOneToOne: false;
            referencedRelation: "organization_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "organizations_parent_organization_id_fkey";
            columns: ["parent_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      participant_roles: {
        Row: {
          created_at: string;
          participant_type: Database["public"]["Enums"]["participant_type"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          participant_type: Database["public"]["Enums"]["participant_type"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          participant_type?: Database["public"]["Enums"]["participant_type"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "participant_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_categories: {
        Row: {
          code: string;
          id: string;
          is_active: boolean;
          label: string;
          market_side: string | null;
          parent_id: string | null;
          replaced_by_id: string | null;
          sort_order: number;
        };
        Insert: {
          code: string;
          id?: string;
          is_active?: boolean;
          label: string;
          market_side?: string | null;
          parent_id?: string | null;
          replaced_by_id?: string | null;
          sort_order?: number;
        };
        Update: {
          code?: string;
          id?: string;
          is_active?: boolean;
          label?: string;
          market_side?: string | null;
          parent_id?: string | null;
          replaced_by_id?: string | null;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "partner_categories_market_side_fkey";
            columns: ["market_side"];
            isOneToOne: false;
            referencedRelation: "market_sides";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "partner_categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "partner_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_categories_replaced_by_id_fkey";
            columns: ["replaced_by_id"];
            isOneToOne: false;
            referencedRelation: "partner_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_contribution_commitments: {
        Row: {
          amount_minor: number | null;
          cadence: string | null;
          campaign_code: string | null;
          commitment_kind: string;
          created_at: string;
          created_by: string;
          currency_code: string;
          designated_recipient_organization_id: string | null;
          donation_recipient_id: string | null;
          ends_at: string | null;
          id: string;
          is_demo: boolean;
          monthly_cap_minor: number | null;
          offer_id: string | null;
          partner_organization_id: string;
          percentage_bps: number | null;
          pledge_level: string;
          pledge_percent_bps: number | null;
          public_description: string | null;
          recipient_by_guardian: boolean;
          starts_at: string | null;
          status: string;
          typical_sale_minor: number | null;
        };
        Insert: {
          amount_minor?: number | null;
          cadence?: string | null;
          campaign_code?: string | null;
          commitment_kind: string;
          created_at?: string;
          created_by: string;
          currency_code?: string;
          designated_recipient_organization_id?: string | null;
          donation_recipient_id?: string | null;
          ends_at?: string | null;
          id?: string;
          is_demo?: boolean;
          monthly_cap_minor?: number | null;
          offer_id?: string | null;
          partner_organization_id: string;
          percentage_bps?: number | null;
          pledge_level?: string;
          pledge_percent_bps?: number | null;
          public_description?: string | null;
          recipient_by_guardian?: boolean;
          starts_at?: string | null;
          status?: string;
          typical_sale_minor?: number | null;
        };
        Update: {
          amount_minor?: number | null;
          cadence?: string | null;
          campaign_code?: string | null;
          commitment_kind?: string;
          created_at?: string;
          created_by?: string;
          currency_code?: string;
          designated_recipient_organization_id?: string | null;
          donation_recipient_id?: string | null;
          ends_at?: string | null;
          id?: string;
          is_demo?: boolean;
          monthly_cap_minor?: number | null;
          offer_id?: string | null;
          partner_organization_id?: string;
          percentage_bps?: number | null;
          pledge_level?: string;
          pledge_percent_bps?: number | null;
          public_description?: string | null;
          recipient_by_guardian?: boolean;
          starts_at?: string | null;
          status?: string;
          typical_sale_minor?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "partner_contribution_commitme_designated_recipient_organiz_fkey";
            columns: ["designated_recipient_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_commitments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_commitments_donation_recipient_id_fkey";
            columns: ["donation_recipient_id"];
            isOneToOne: false;
            referencedRelation: "donation_recipients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_commitments_offer_id_fkey";
            columns: ["offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_commitments_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_contribution_evidence_reviews: {
        Row: {
          created_at: string;
          evidence_id: string;
          id: number;
          reason: string;
          review_action: string;
          reviewed_by: string;
        };
        Insert: {
          created_at?: string;
          evidence_id: string;
          id?: never;
          reason: string;
          review_action: string;
          reviewed_by: string;
        };
        Update: {
          created_at?: string;
          evidence_id?: string;
          id?: never;
          reason?: string;
          review_action?: string;
          reviewed_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_contribution_evidence_reviews_evidence_id_fkey";
            columns: ["evidence_id"];
            isOneToOne: false;
            referencedRelation: "partner_contribution_settlement_evidence";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_evidence_reviews_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_contribution_settlement_evidence: {
        Row: {
          amount_minor: number;
          commitment_id: string | null;
          created_at: string;
          currency_code: string;
          evidence_metadata: Json;
          evidence_reference: string;
          id: string;
          is_demo: boolean;
          partner_organization_id: string;
          recipient_organization_id: string;
          settled_at: string;
          submitted_by: string;
        };
        Insert: {
          amount_minor: number;
          commitment_id?: string | null;
          created_at?: string;
          currency_code?: string;
          evidence_metadata?: Json;
          evidence_reference: string;
          id?: string;
          is_demo?: boolean;
          partner_organization_id: string;
          recipient_organization_id: string;
          settled_at: string;
          submitted_by: string;
        };
        Update: {
          amount_minor?: number;
          commitment_id?: string | null;
          created_at?: string;
          currency_code?: string;
          evidence_metadata?: Json;
          evidence_reference?: string;
          id?: string;
          is_demo?: boolean;
          partner_organization_id?: string;
          recipient_organization_id?: string;
          settled_at?: string;
          submitted_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_contribution_settlement__recipient_organization_id_fkey";
            columns: ["recipient_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_settlement_ev_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_settlement_evidence_commitment_id_fkey";
            columns: ["commitment_id"];
            isOneToOne: false;
            referencedRelation: "partner_contribution_commitments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_contribution_settlement_evidence_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giveback_payment_allocations: {
        Row: {
          amount_minor: number;
          created_at: string;
          donation_intent_id: string;
          from_credit: boolean;
          partner_organization_id: string;
          payment_id: string;
        };
        Insert: {
          amount_minor: number;
          created_at?: string;
          donation_intent_id: string;
          from_credit?: boolean;
          partner_organization_id: string;
          payment_id: string;
        };
        Update: {
          amount_minor?: number;
          created_at?: string;
          donation_intent_id?: string;
          from_credit?: boolean;
          partner_organization_id?: string;
          payment_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giveback_payment_allocatio_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payment_allocations_donation_intent_id_fkey";
            columns: ["donation_intent_id"];
            isOneToOne: false;
            referencedRelation: "donation_intents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payment_allocations_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "partner_giveback_payments";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giveback_payment_events: {
        Row: {
          created_at: string;
          event_type: string;
          evidence_reference: string | null;
          id: number;
          note: string | null;
          payment_id: string;
          recorded_by: string;
        };
        Insert: {
          created_at?: string;
          event_type: string;
          evidence_reference?: string | null;
          id?: never;
          note?: string | null;
          payment_id: string;
          recorded_by: string;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          evidence_reference?: string | null;
          id?: never;
          note?: string | null;
          payment_id?: string;
          recorded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giveback_payment_events_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "partner_giveback_payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payment_events_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giveback_payment_parties: {
        Row: {
          captured_at: string;
          giving_provider_name: string | null;
          partner_organization_id: string;
          payer_legal_name: string | null;
          payer_name: string;
          payment_id: string;
          recipient_designation: string | null;
          recipient_ein: string | null;
          recipient_name: string | null;
        };
        Insert: {
          captured_at?: string;
          giving_provider_name?: string | null;
          partner_organization_id: string;
          payer_legal_name?: string | null;
          payer_name: string;
          payment_id: string;
          recipient_designation?: string | null;
          recipient_ein?: string | null;
          recipient_name?: string | null;
        };
        Update: {
          captured_at?: string;
          giving_provider_name?: string | null;
          partner_organization_id?: string;
          payer_legal_name?: string | null;
          payer_name?: string;
          payment_id?: string;
          recipient_designation?: string | null;
          recipient_ein?: string | null;
          recipient_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giveback_payment_parties_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payment_parties_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: true;
            referencedRelation: "partner_giveback_payments";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giveback_payments: {
        Row: {
          amount_minor: number;
          created_at: string;
          currency_code: string;
          donation_recipient_id: string;
          evidence_reference: string;
          giving_provider_id: string;
          id: string;
          is_demo: boolean;
          paid_on: string;
          partner_organization_id: string;
          payment_method: string;
          statement_month: string;
          submitted_by: string;
        };
        Insert: {
          amount_minor: number;
          created_at?: string;
          currency_code?: string;
          donation_recipient_id: string;
          evidence_reference: string;
          giving_provider_id: string;
          id?: string;
          is_demo?: boolean;
          paid_on: string;
          partner_organization_id: string;
          payment_method?: string;
          statement_month: string;
          submitted_by: string;
        };
        Update: {
          amount_minor?: number;
          created_at?: string;
          currency_code?: string;
          donation_recipient_id?: string;
          evidence_reference?: string;
          giving_provider_id?: string;
          id?: string;
          is_demo?: boolean;
          paid_on?: string;
          partner_organization_id?: string;
          payment_method?: string;
          statement_month?: string;
          submitted_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giveback_payments_donation_recipient_id_fkey";
            columns: ["donation_recipient_id"];
            isOneToOne: false;
            referencedRelation: "donation_recipients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payments_giving_provider_id_fkey";
            columns: ["giving_provider_id"];
            isOneToOne: false;
            referencedRelation: "giving_providers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payments_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giveback_payments_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giving_preferences: {
        Row: {
          default_donation_recipient_id: string | null;
          organization_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          default_donation_recipient_id?: string | null;
          organization_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          default_donation_recipient_id?: string | null;
          organization_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giving_preferences_default_donation_recipient_id_fkey";
            columns: ["default_donation_recipient_id"];
            isOneToOne: false;
            referencedRelation: "donation_recipients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giving_preferences_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giving_preferences_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giving_statement_events: {
        Row: {
          created_at: string;
          event_type: string;
          evidence_reference: string;
          id: number;
          recorded_by: string | null;
          statement_id: string;
        };
        Insert: {
          created_at?: string;
          event_type: string;
          evidence_reference: string;
          id?: never;
          recorded_by?: string | null;
          statement_id: string;
        };
        Update: {
          created_at?: string;
          event_type?: string;
          evidence_reference?: string;
          id?: never;
          recorded_by?: string | null;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giving_statement_events_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giving_statement_events_statement_id_fkey";
            columns: ["statement_id"];
            isOneToOne: false;
            referencedRelation: "partner_giving_statements";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_giving_statements: {
        Row: {
          content: Json;
          currency_code: string;
          donation_recipient_id: string;
          donee_ein: string | null;
          donee_legal_name: string;
          donor: string;
          id: string;
          is_demo: boolean;
          issued_at: string;
          issued_by: string | null;
          partner_organization_id: string;
          tax_year: number;
          total_minor: number;
          version: number;
        };
        Insert: {
          content: Json;
          currency_code?: string;
          donation_recipient_id: string;
          donee_ein?: string | null;
          donee_legal_name: string;
          donor: string;
          id?: string;
          is_demo?: boolean;
          issued_at?: string;
          issued_by?: string | null;
          partner_organization_id: string;
          tax_year: number;
          total_minor: number;
          version?: number;
        };
        Update: {
          content?: Json;
          currency_code?: string;
          donation_recipient_id?: string;
          donee_ein?: string | null;
          donee_legal_name?: string;
          donor?: string;
          id?: string;
          is_demo?: boolean;
          issued_at?: string;
          issued_by?: string | null;
          partner_organization_id?: string;
          tax_year?: number;
          total_minor?: number;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "partner_giving_statements_donation_recipient_id_fkey";
            columns: ["donation_recipient_id"];
            isOneToOne: false;
            referencedRelation: "donation_recipients";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giving_statements_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_giving_statements_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      partner_good_standing_reviews: {
        Row: {
          created_at: string;
          id: number;
          partner_organization_id: string;
          reason: string;
          review_state: string;
          reviewed_by: string;
        };
        Insert: {
          created_at?: string;
          id?: never;
          partner_organization_id: string;
          reason: string;
          review_state: string;
          reviewed_by: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          partner_organization_id?: string;
          reason?: string;
          review_state?: string;
          reviewed_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "partner_good_standing_reviews_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "partner_good_standing_reviews_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pawsport_certificates: {
        Row: {
          adoption_record_id: string | null;
          certificate_code: string;
          created_at: string;
          id: string;
          is_demo: boolean;
          issued_at: string;
          pet_id: string;
          qr_image_path: string | null;
          revoke_reason: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          shelter_name: string;
          shelter_organization_id: string | null;
          shelter_pet_id: string | null;
          status: string;
        };
        Insert: {
          adoption_record_id?: string | null;
          certificate_code: string;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          issued_at?: string;
          pet_id: string;
          qr_image_path?: string | null;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          shelter_name: string;
          shelter_organization_id?: string | null;
          shelter_pet_id?: string | null;
          status?: string;
        };
        Update: {
          adoption_record_id?: string | null;
          certificate_code?: string;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          issued_at?: string;
          pet_id?: string;
          qr_image_path?: string | null;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          shelter_name?: string;
          shelter_organization_id?: string | null;
          shelter_pet_id?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pawsport_certificates_adoption_record_id_fkey";
            columns: ["adoption_record_id"];
            isOneToOne: true;
            referencedRelation: "pet_adoption_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pawsport_certificates_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pawsport_certificates_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pawsport_certificates_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pawsport_numbers: {
        Row: {
          issued_at: string;
          pawsport_number: string;
          pet_id: string;
        };
        Insert: {
          issued_at?: string;
          pawsport_number: string;
          pet_id: string;
        };
        Update: {
          issued_at?: string;
          pawsport_number?: string;
          pet_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pawsport_numbers_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: true;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_adoption_record_sources: {
        Row: {
          adoption_activation_id: string | null;
          adoption_evidence_review_id: string | null;
          adoption_record_id: string;
          adoption_verification_request_id: string | null;
          created_at: string;
          id: string;
          is_demo: boolean;
          pet_id: string;
          provenance_code: string;
          reported_adoption_date: string | null;
          shelter_name: string | null;
          verification_path: string;
          verified_at: string;
          verified_by: string | null;
        };
        Insert: {
          adoption_activation_id?: string | null;
          adoption_evidence_review_id?: string | null;
          adoption_record_id: string;
          adoption_verification_request_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          provenance_code: string;
          reported_adoption_date?: string | null;
          shelter_name?: string | null;
          verification_path: string;
          verified_at: string;
          verified_by?: string | null;
        };
        Update: {
          adoption_activation_id?: string | null;
          adoption_evidence_review_id?: string | null;
          adoption_record_id?: string;
          adoption_verification_request_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          provenance_code?: string;
          reported_adoption_date?: string | null;
          shelter_name?: string | null;
          verification_path?: string;
          verified_at?: string;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_adoption_record_sources_adoption_evidence_review_id_fkey";
            columns: ["adoption_evidence_review_id"];
            isOneToOne: true;
            referencedRelation: "adoption_evidence_reviews";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_adoption_record_sources_adoption_record_id_fkey";
            columns: ["adoption_record_id"];
            isOneToOne: false;
            referencedRelation: "pet_adoption_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_adoption_record_sources_adoption_verification_request__fkey";
            columns: ["adoption_verification_request_id"];
            isOneToOne: true;
            referencedRelation: "adoption_verification_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_adoption_record_sources_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_adoption_record_sources_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_adoption_record_sources_verified_by_fkey";
            columns: ["verified_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_adoption_records: {
        Row: {
          adoption_date: string | null;
          created_at: string;
          date_conflict: boolean;
          date_provenance_code: string | null;
          first_verification_path: string;
          id: string;
          is_demo: boolean;
          pet_id: string;
          record_status: string;
          revoke_reason: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          shelter_name: string;
          shelter_organization_id: string | null;
          updated_at: string;
          verified_at: string;
        };
        Insert: {
          adoption_date?: string | null;
          created_at?: string;
          date_conflict?: boolean;
          date_provenance_code?: string | null;
          first_verification_path: string;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          record_status?: string;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          shelter_name: string;
          shelter_organization_id?: string | null;
          updated_at?: string;
          verified_at: string;
        };
        Update: {
          adoption_date?: string | null;
          created_at?: string;
          date_conflict?: boolean;
          date_provenance_code?: string | null;
          first_verification_path?: string;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          record_status?: string;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
          shelter_name?: string;
          shelter_organization_id?: string | null;
          updated_at?: string;
          verified_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_adoption_records_date_provenance_code_fkey";
            columns: ["date_provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_adoption_records_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_adoption_records_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_adoption_records_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_allergies: {
        Row: {
          allergen: string;
          author_kind: string;
          author_profile_id: string | null;
          created_at: string;
          external_record_id: string | null;
          id: string;
          is_demo: boolean;
          noted_on: string | null;
          pet_id: string;
          provenance_code: string;
          reaction: string | null;
          record_status: string;
          severity: string;
          source_kind: string;
          source_system_id: string | null;
          updated_at: string;
          verification_status: string;
        };
        Insert: {
          allergen: string;
          author_kind: string;
          author_profile_id?: string | null;
          created_at?: string;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          noted_on?: string | null;
          pet_id: string;
          provenance_code: string;
          reaction?: string | null;
          record_status?: string;
          severity?: string;
          source_kind: string;
          source_system_id?: string | null;
          updated_at?: string;
          verification_status?: string;
        };
        Update: {
          allergen?: string;
          author_kind?: string;
          author_profile_id?: string | null;
          created_at?: string;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          noted_on?: string | null;
          pet_id?: string;
          provenance_code?: string;
          reaction?: string | null;
          record_status?: string;
          severity?: string;
          source_kind?: string;
          source_system_id?: string | null;
          updated_at?: string;
          verification_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_allergies_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_allergies_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_allergies_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_allergies_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_care_records: {
        Row: {
          author_kind: string;
          author_profile_id: string | null;
          care_kind: string;
          created_at: string;
          description: string | null;
          encounter_id: string | null;
          external_record_id: string | null;
          id: string;
          is_demo: boolean;
          next_due_on: string | null;
          performed_on: string;
          pet_id: string;
          provenance_code: string;
          record_status: string;
          source_kind: string;
          source_system_id: string | null;
          updated_at: string;
          verification_status: string;
        };
        Insert: {
          author_kind: string;
          author_profile_id?: string | null;
          care_kind: string;
          created_at?: string;
          description?: string | null;
          encounter_id?: string | null;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          next_due_on?: string | null;
          performed_on: string;
          pet_id: string;
          provenance_code: string;
          record_status?: string;
          source_kind: string;
          source_system_id?: string | null;
          updated_at?: string;
          verification_status?: string;
        };
        Update: {
          author_kind?: string;
          author_profile_id?: string | null;
          care_kind?: string;
          created_at?: string;
          description?: string | null;
          encounter_id?: string | null;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          next_due_on?: string | null;
          performed_on?: string;
          pet_id?: string;
          provenance_code?: string;
          record_status?: string;
          source_kind?: string;
          source_system_id?: string | null;
          updated_at?: string;
          verification_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_care_records_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_care_records_encounter_id_pet_id_fkey";
            columns: ["encounter_id", "pet_id"];
            isOneToOne: false;
            referencedRelation: "pet_clinical_encounters";
            referencedColumns: ["id", "pet_id"];
          },
          {
            foreignKeyName: "pet_care_records_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_care_records_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_care_records_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_clinical_encounters: {
        Row: {
          author_kind: string;
          author_profile_id: string | null;
          created_at: string;
          encounter_kind: string;
          encounter_on: string;
          external_record_id: string | null;
          id: string;
          is_demo: boolean;
          pet_id: string;
          practice_name: string | null;
          provenance_code: string;
          reason: string | null;
          record_status: string;
          source_kind: string;
          source_system_id: string | null;
          summary: string | null;
          updated_at: string;
          verification_status: string;
          veterinary_organization_id: string | null;
        };
        Insert: {
          author_kind: string;
          author_profile_id?: string | null;
          created_at?: string;
          encounter_kind?: string;
          encounter_on: string;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          practice_name?: string | null;
          provenance_code: string;
          reason?: string | null;
          record_status?: string;
          source_kind: string;
          source_system_id?: string | null;
          summary?: string | null;
          updated_at?: string;
          verification_status?: string;
          veterinary_organization_id?: string | null;
        };
        Update: {
          author_kind?: string;
          author_profile_id?: string | null;
          created_at?: string;
          encounter_kind?: string;
          encounter_on?: string;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          practice_name?: string | null;
          provenance_code?: string;
          reason?: string | null;
          record_status?: string;
          source_kind?: string;
          source_system_id?: string | null;
          summary?: string | null;
          updated_at?: string;
          verification_status?: string;
          veterinary_organization_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_clinical_encounters_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_clinical_encounters_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_clinical_encounters_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_clinical_encounters_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_clinical_encounters_veterinary_organization_id_fkey";
            columns: ["veterinary_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_compassionate_transitions: {
        Row: {
          cancel_reason: string | null;
          cancelled_at: string | null;
          created_at: string;
          death_record_id: string;
          ends_on: string;
          guardian_id: string | null;
          guardianship_id: string;
          id: string;
          is_demo: boolean;
          pet_id: string;
          start_basis: string;
          starts_on: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          death_record_id: string;
          ends_on: string;
          guardian_id?: string | null;
          guardianship_id: string;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          start_basis?: string;
          starts_on: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          death_record_id?: string;
          ends_on?: string;
          guardian_id?: string | null;
          guardianship_id?: string;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          start_basis?: string;
          starts_on?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_compassionate_transitions_death_record_id_fkey";
            columns: ["death_record_id"];
            isOneToOne: false;
            referencedRelation: "pet_death_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_compassionate_transitions_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_compassionate_transitions_guardianship_id_fkey";
            columns: ["guardianship_id"];
            isOneToOne: false;
            referencedRelation: "guardianships";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_compassionate_transitions_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_conditions: {
        Row: {
          author_kind: string;
          author_profile_id: string | null;
          clinical_status: string;
          condition_code: string | null;
          condition_name: string;
          created_at: string;
          encounter_id: string | null;
          external_record_id: string | null;
          id: string;
          is_demo: boolean;
          onset_on: string | null;
          pet_id: string;
          provenance_code: string;
          record_status: string;
          resolved_on: string | null;
          source_kind: string;
          source_system_id: string | null;
          updated_at: string;
          verification_status: string;
        };
        Insert: {
          author_kind: string;
          author_profile_id?: string | null;
          clinical_status?: string;
          condition_code?: string | null;
          condition_name: string;
          created_at?: string;
          encounter_id?: string | null;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          onset_on?: string | null;
          pet_id: string;
          provenance_code: string;
          record_status?: string;
          resolved_on?: string | null;
          source_kind: string;
          source_system_id?: string | null;
          updated_at?: string;
          verification_status?: string;
        };
        Update: {
          author_kind?: string;
          author_profile_id?: string | null;
          clinical_status?: string;
          condition_code?: string | null;
          condition_name?: string;
          created_at?: string;
          encounter_id?: string | null;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          onset_on?: string | null;
          pet_id?: string;
          provenance_code?: string;
          record_status?: string;
          resolved_on?: string | null;
          source_kind?: string;
          source_system_id?: string | null;
          updated_at?: string;
          verification_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_conditions_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_conditions_encounter_id_pet_id_fkey";
            columns: ["encounter_id", "pet_id"];
            isOneToOne: false;
            referencedRelation: "pet_clinical_encounters";
            referencedColumns: ["id", "pet_id"];
          },
          {
            foreignKeyName: "pet_conditions_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_conditions_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_conditions_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_death_records: {
        Row: {
          created_at: string;
          death_date: string;
          guardian_note: string | null;
          id: string;
          is_demo: boolean;
          pet_id: string;
          provenance_code: string;
          reported_at: string;
          reported_by: string | null;
          reporter_guardianship_id: string | null;
          review_note: string | null;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          updated_at: string;
          verified_at: string | null;
          withdrawn_at: string | null;
          withdrawn_by: string | null;
        };
        Insert: {
          created_at?: string;
          death_date: string;
          guardian_note?: string | null;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          provenance_code?: string;
          reported_at?: string;
          reported_by?: string | null;
          reporter_guardianship_id?: string | null;
          review_note?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          updated_at?: string;
          verified_at?: string | null;
          withdrawn_at?: string | null;
          withdrawn_by?: string | null;
        };
        Update: {
          created_at?: string;
          death_date?: string;
          guardian_note?: string | null;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          provenance_code?: string;
          reported_at?: string;
          reported_by?: string | null;
          reporter_guardianship_id?: string | null;
          review_note?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          updated_at?: string;
          verified_at?: string | null;
          withdrawn_at?: string | null;
          withdrawn_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_death_records_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_death_records_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_death_records_reported_by_fkey";
            columns: ["reported_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_death_records_reporter_guardianship_id_fkey";
            columns: ["reporter_guardianship_id"];
            isOneToOne: false;
            referencedRelation: "guardianships";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_death_records_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_death_records_withdrawn_by_fkey";
            columns: ["withdrawn_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_external_identifiers: {
        Row: {
          external_identifier: string;
          first_seen_at: string;
          id: string;
          last_seen_at: string;
          pet_id: string;
          source_system_id: string;
          source_url: string | null;
        };
        Insert: {
          external_identifier: string;
          first_seen_at?: string;
          id?: string;
          last_seen_at?: string;
          pet_id: string;
          source_system_id: string;
          source_url?: string | null;
        };
        Update: {
          external_identifier?: string;
          first_seen_at?: string;
          id?: string;
          last_seen_at?: string;
          pet_id?: string;
          source_system_id?: string;
          source_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_external_identifiers_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_external_identifiers_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_guardian_events: {
        Row: {
          actor_id: string | null;
          actor_role: string;
          event_type: string;
          from_value: string | null;
          guardianship_id: string | null;
          id: string;
          is_demo: boolean;
          occurred_at: string;
          pet_id: string;
          reason: string | null;
          related_id: string | null;
          to_value: string | null;
        };
        Insert: {
          actor_id?: string | null;
          actor_role: string;
          event_type: string;
          from_value?: string | null;
          guardianship_id?: string | null;
          id?: string;
          is_demo?: boolean;
          occurred_at?: string;
          pet_id: string;
          reason?: string | null;
          related_id?: string | null;
          to_value?: string | null;
        };
        Update: {
          actor_id?: string | null;
          actor_role?: string;
          event_type?: string;
          from_value?: string | null;
          guardianship_id?: string | null;
          id?: string;
          is_demo?: boolean;
          occurred_at?: string;
          pet_id?: string;
          reason?: string | null;
          related_id?: string | null;
          to_value?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_guardian_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_guardian_events_guardianship_id_fkey";
            columns: ["guardianship_id"];
            isOneToOne: false;
            referencedRelation: "guardianships";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_guardian_events_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_identifiers: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          identifier_type: string;
          identifier_value: string;
          issuer_manufacturer: string | null;
          pet_id: string;
          provenance_code: string;
          verification_status: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          identifier_type: string;
          identifier_value: string;
          issuer_manufacturer?: string | null;
          pet_id: string;
          provenance_code: string;
          verification_status?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          identifier_type?: string;
          identifier_value?: string;
          issuer_manufacturer?: string | null;
          pet_id?: string;
          provenance_code?: string;
          verification_status?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_identifiers_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_identifiers_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_identifiers_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_identifiers_verified_by_fkey";
            columns: ["verified_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_lifecycle_events: {
        Row: {
          created_at: string;
          entered_by: string | null;
          event_at: string;
          event_type_code: string;
          external_record_id: string | null;
          id: string;
          is_demo: boolean;
          organization_id: string | null;
          pet_id: string;
          provenance_code: string;
          reason: string | null;
          source_system_id: string | null;
          verification_status: string;
        };
        Insert: {
          created_at?: string;
          entered_by?: string | null;
          event_at: string;
          event_type_code: string;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          organization_id?: string | null;
          pet_id: string;
          provenance_code: string;
          reason?: string | null;
          source_system_id?: string | null;
          verification_status?: string;
        };
        Update: {
          created_at?: string;
          entered_by?: string | null;
          event_at?: string;
          event_type_code?: string;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          organization_id?: string | null;
          pet_id?: string;
          provenance_code?: string;
          reason?: string | null;
          source_system_id?: string | null;
          verification_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_lifecycle_events_entered_by_fkey";
            columns: ["entered_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_lifecycle_events_event_type_code_fkey";
            columns: ["event_type_code"];
            isOneToOne: false;
            referencedRelation: "lifecycle_event_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_lifecycle_events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_lifecycle_events_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_lifecycle_events_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_lifecycle_events_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_media: {
        Row: {
          alt_text: string | null;
          caption: string | null;
          captured_at: string | null;
          claim_id: string | null;
          created_at: string;
          created_by: string;
          external_media_id: string | null;
          external_permalink: string | null;
          external_url: string | null;
          id: string;
          imported_at: string | null;
          is_primary: boolean;
          media_context: string;
          media_type: string;
          pet_id: string;
          provenance_code: string;
          sort_order: number;
          source_system_id: string | null;
          status: string;
          storage_bucket: string | null;
          storage_path: string | null;
          updated_at: string;
          visibility: string;
        };
        Insert: {
          alt_text?: string | null;
          caption?: string | null;
          captured_at?: string | null;
          claim_id?: string | null;
          created_at?: string;
          created_by: string;
          external_media_id?: string | null;
          external_permalink?: string | null;
          external_url?: string | null;
          id?: string;
          imported_at?: string | null;
          is_primary?: boolean;
          media_context?: string;
          media_type?: string;
          pet_id: string;
          provenance_code?: string;
          sort_order?: number;
          source_system_id?: string | null;
          status?: string;
          storage_bucket?: string | null;
          storage_path?: string | null;
          updated_at?: string;
          visibility?: string;
        };
        Update: {
          alt_text?: string | null;
          caption?: string | null;
          captured_at?: string | null;
          claim_id?: string | null;
          created_at?: string;
          created_by?: string;
          external_media_id?: string | null;
          external_permalink?: string | null;
          external_url?: string | null;
          id?: string;
          imported_at?: string | null;
          is_primary?: boolean;
          media_context?: string;
          media_type?: string;
          pet_id?: string;
          provenance_code?: string;
          sort_order?: number;
          source_system_id?: string | null;
          status?: string;
          storage_bucket?: string | null;
          storage_path?: string | null;
          updated_at?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pet_media_claim_id_fkey";
            columns: ["claim_id"];
            isOneToOne: false;
            referencedRelation: "offer_claims";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_media_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_media_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_media_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_media_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_medications: {
        Row: {
          author_kind: string;
          author_profile_id: string | null;
          created_at: string;
          dose_text: string | null;
          encounter_id: string | null;
          ends_on: string | null;
          external_record_id: string | null;
          frequency_text: string | null;
          id: string;
          is_demo: boolean;
          medication_name: string;
          pet_id: string;
          provenance_code: string;
          record_status: string;
          route: string | null;
          source_kind: string;
          source_system_id: string | null;
          starts_on: string | null;
          updated_at: string;
          verification_status: string;
          veterinary_organization_id: string | null;
        };
        Insert: {
          author_kind: string;
          author_profile_id?: string | null;
          created_at?: string;
          dose_text?: string | null;
          encounter_id?: string | null;
          ends_on?: string | null;
          external_record_id?: string | null;
          frequency_text?: string | null;
          id?: string;
          is_demo?: boolean;
          medication_name: string;
          pet_id: string;
          provenance_code: string;
          record_status?: string;
          route?: string | null;
          source_kind: string;
          source_system_id?: string | null;
          starts_on?: string | null;
          updated_at?: string;
          verification_status?: string;
          veterinary_organization_id?: string | null;
        };
        Update: {
          author_kind?: string;
          author_profile_id?: string | null;
          created_at?: string;
          dose_text?: string | null;
          encounter_id?: string | null;
          ends_on?: string | null;
          external_record_id?: string | null;
          frequency_text?: string | null;
          id?: string;
          is_demo?: boolean;
          medication_name?: string;
          pet_id?: string;
          provenance_code?: string;
          record_status?: string;
          route?: string | null;
          source_kind?: string;
          source_system_id?: string | null;
          starts_on?: string | null;
          updated_at?: string;
          verification_status?: string;
          veterinary_organization_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_medications_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_medications_encounter_id_pet_id_fkey";
            columns: ["encounter_id", "pet_id"];
            isOneToOne: false;
            referencedRelation: "pet_clinical_encounters";
            referencedColumns: ["id", "pet_id"];
          },
          {
            foreignKeyName: "pet_medications_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_medications_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_medications_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_medications_veterinary_organization_id_fkey";
            columns: ["veterinary_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_profile_details: {
        Row: {
          city: string | null;
          coat: string | null;
          crate_trained: boolean | null;
          created_at: string;
          exercise: string | null;
          eye_colour: string | null;
          fears_triggers: string | null;
          feeding: string | null;
          good_with_cats: boolean | null;
          good_with_children: boolean | null;
          good_with_dogs: boolean | null;
          house_trained: boolean | null;
          pet_id: string;
          postal_code: string | null;
          revision: number;
          sitter_notes: string | null;
          state_province: string | null;
          tricks: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          city?: string | null;
          coat?: string | null;
          crate_trained?: boolean | null;
          created_at?: string;
          exercise?: string | null;
          eye_colour?: string | null;
          fears_triggers?: string | null;
          feeding?: string | null;
          good_with_cats?: boolean | null;
          good_with_children?: boolean | null;
          good_with_dogs?: boolean | null;
          house_trained?: boolean | null;
          pet_id: string;
          postal_code?: string | null;
          revision?: number;
          sitter_notes?: string | null;
          state_province?: string | null;
          tricks?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          city?: string | null;
          coat?: string | null;
          crate_trained?: boolean | null;
          created_at?: string;
          exercise?: string | null;
          eye_colour?: string | null;
          fears_triggers?: string | null;
          feeding?: string | null;
          good_with_cats?: boolean | null;
          good_with_children?: boolean | null;
          good_with_dogs?: boolean | null;
          house_trained?: boolean | null;
          pet_id?: string;
          postal_code?: string | null;
          revision?: number;
          sitter_notes?: string | null;
          state_province?: string | null;
          tricks?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_profile_details_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: true;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_profile_details_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pet_vaccinations: {
        Row: {
          administered_on: string;
          author_kind: string;
          author_profile_id: string | null;
          created_at: string;
          encounter_id: string | null;
          expires_on: string | null;
          external_record_id: string | null;
          id: string;
          is_demo: boolean;
          lot_number: string | null;
          pet_id: string;
          provenance_code: string;
          record_status: string;
          source_kind: string;
          source_system_id: string | null;
          updated_at: string;
          vaccine_code: string | null;
          vaccine_name: string;
          verification_status: string;
          veterinary_organization_id: string | null;
        };
        Insert: {
          administered_on: string;
          author_kind: string;
          author_profile_id?: string | null;
          created_at?: string;
          encounter_id?: string | null;
          expires_on?: string | null;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          lot_number?: string | null;
          pet_id: string;
          provenance_code: string;
          record_status?: string;
          source_kind: string;
          source_system_id?: string | null;
          updated_at?: string;
          vaccine_code?: string | null;
          vaccine_name: string;
          verification_status?: string;
          veterinary_organization_id?: string | null;
        };
        Update: {
          administered_on?: string;
          author_kind?: string;
          author_profile_id?: string | null;
          created_at?: string;
          encounter_id?: string | null;
          expires_on?: string | null;
          external_record_id?: string | null;
          id?: string;
          is_demo?: boolean;
          lot_number?: string | null;
          pet_id?: string;
          provenance_code?: string;
          record_status?: string;
          source_kind?: string;
          source_system_id?: string | null;
          updated_at?: string;
          vaccine_code?: string | null;
          vaccine_name?: string;
          verification_status?: string;
          veterinary_organization_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pet_vaccinations_author_profile_id_fkey";
            columns: ["author_profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_vaccinations_encounter_id_pet_id_fkey";
            columns: ["encounter_id", "pet_id"];
            isOneToOne: false;
            referencedRelation: "pet_clinical_encounters";
            referencedColumns: ["id", "pet_id"];
          },
          {
            foreignKeyName: "pet_vaccinations_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_vaccinations_provenance_code_fkey";
            columns: ["provenance_code"];
            isOneToOne: false;
            referencedRelation: "provenance_types";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "pet_vaccinations_source_system_id_fkey";
            columns: ["source_system_id"];
            isOneToOne: false;
            referencedRelation: "source_systems";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pet_vaccinations_veterinary_organization_id_fkey";
            columns: ["veterinary_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      pets: {
        Row: {
          adopted_self_reported: boolean | null;
          altered_status: string | null;
          approximate_birth_date: string | null;
          birth_date: string | null;
          breed: string | null;
          created_at: string;
          created_by: string;
          guardianship_revision: number;
          id: string;
          is_demo: boolean;
          life_status: string;
          life_status_changed_at: string | null;
          name: string;
          onboarding_submission_id: string | null;
          photo_path: string | null;
          primary_photo_path: string | null;
          record_status: string;
          record_status_changed_at: string | null;
          sex: string | null;
          shelter_confirmed_at: string | null;
          species: string;
          status_revision: number;
          updated_at: string;
          weight_minor: number | null;
          weight_unit: string | null;
        };
        Insert: {
          adopted_self_reported?: boolean | null;
          altered_status?: string | null;
          approximate_birth_date?: string | null;
          birth_date?: string | null;
          breed?: string | null;
          created_at?: string;
          created_by: string;
          guardianship_revision?: number;
          id?: string;
          is_demo?: boolean;
          life_status?: string;
          life_status_changed_at?: string | null;
          name: string;
          onboarding_submission_id?: string | null;
          photo_path?: string | null;
          primary_photo_path?: string | null;
          record_status?: string;
          record_status_changed_at?: string | null;
          sex?: string | null;
          shelter_confirmed_at?: string | null;
          species: string;
          status_revision?: number;
          updated_at?: string;
          weight_minor?: number | null;
          weight_unit?: string | null;
        };
        Update: {
          adopted_self_reported?: boolean | null;
          altered_status?: string | null;
          approximate_birth_date?: string | null;
          birth_date?: string | null;
          breed?: string | null;
          created_at?: string;
          created_by?: string;
          guardianship_revision?: number;
          id?: string;
          is_demo?: boolean;
          life_status?: string;
          life_status_changed_at?: string | null;
          name?: string;
          onboarding_submission_id?: string | null;
          photo_path?: string | null;
          primary_photo_path?: string | null;
          record_status?: string;
          record_status_changed_at?: string | null;
          sex?: string | null;
          shelter_confirmed_at?: string | null;
          species?: string;
          status_revision?: number;
          updated_at?: string;
          weight_minor?: number | null;
          weight_unit?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pets_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          first_name: string | null;
          full_name: string;
          id: string;
          instagram_handle: string | null;
          last_name: string | null;
          phone: string | null;
          updated_at: string;
        };
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          first_name?: string | null;
          full_name?: string;
          id: string;
          instagram_handle?: string | null;
          last_name?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          first_name?: string | null;
          full_name?: string;
          id?: string;
          instagram_handle?: string | null;
          last_name?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      provenance_types: {
        Row: {
          code: string;
          label: string;
          trust_rank: number;
        };
        Insert: {
          code: string;
          label: string;
          trust_rank: number;
        };
        Update: {
          code?: string;
          label?: string;
          trust_rank?: number;
        };
        Relationships: [];
      };
      redemption_events: {
        Row: {
          actor_id: string;
          created_at: string;
          currency_code: string | null;
          event_type: string;
          id: number;
          metadata: Json;
          paid_amount_delta_minor: number | null;
          reason: string | null;
          redemption_id: string;
          retail_amount_delta_minor: number | null;
        };
        Insert: {
          actor_id: string;
          created_at?: string;
          currency_code?: string | null;
          event_type: string;
          id?: never;
          metadata?: Json;
          paid_amount_delta_minor?: number | null;
          reason?: string | null;
          redemption_id: string;
          retail_amount_delta_minor?: number | null;
        };
        Update: {
          actor_id?: string;
          created_at?: string;
          currency_code?: string | null;
          event_type?: string;
          id?: never;
          metadata?: Json;
          paid_amount_delta_minor?: number | null;
          reason?: string | null;
          redemption_id?: string;
          retail_amount_delta_minor?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "redemption_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemption_events_redemption_id_fkey";
            columns: ["redemption_id"];
            isOneToOne: false;
            referencedRelation: "redemptions";
            referencedColumns: ["id"];
          },
        ];
      };
      redemptions: {
        Row: {
          campaign_code: string | null;
          candidate_savings_minor: number | null;
          claim_id: string | null;
          confirmed_at: string | null;
          confirmed_by: string | null;
          created_at: string;
          currency_code: string;
          customer_type: string | null;
          discount_amount_minor: number | null;
          evidence_metadata: Json;
          evidence_reference: string | null;
          fee_amount_minor: number | null;
          guardian_id: string | null;
          id: string;
          is_demo: boolean;
          offer_id: string;
          offer_version_id: string;
          organization_location_id: string | null;
          paid_amount_minor: number | null;
          partner_customer_attestation: string | null;
          partner_organization_id: string;
          pet_id: string | null;
          reference_value_kind: string | null;
          reference_value_source: string | null;
          retail_amount_minor: number | null;
          shelter_organization_id: string | null;
          shelterpawtners_relationship: string | null;
          status: string;
          tax_amount_minor: number | null;
          tip_amount_minor: number | null;
          verification_method: string | null;
        };
        Insert: {
          campaign_code?: string | null;
          candidate_savings_minor?: number | null;
          claim_id?: string | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          currency_code?: string;
          customer_type?: string | null;
          discount_amount_minor?: number | null;
          evidence_metadata?: Json;
          evidence_reference?: string | null;
          fee_amount_minor?: number | null;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          offer_id: string;
          offer_version_id: string;
          organization_location_id?: string | null;
          paid_amount_minor?: number | null;
          partner_customer_attestation?: string | null;
          partner_organization_id: string;
          pet_id?: string | null;
          reference_value_kind?: string | null;
          reference_value_source?: string | null;
          retail_amount_minor?: number | null;
          shelter_organization_id?: string | null;
          shelterpawtners_relationship?: string | null;
          status?: string;
          tax_amount_minor?: number | null;
          tip_amount_minor?: number | null;
          verification_method?: string | null;
        };
        Update: {
          campaign_code?: string | null;
          candidate_savings_minor?: number | null;
          claim_id?: string | null;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          currency_code?: string;
          customer_type?: string | null;
          discount_amount_minor?: number | null;
          evidence_metadata?: Json;
          evidence_reference?: string | null;
          fee_amount_minor?: number | null;
          guardian_id?: string | null;
          id?: string;
          is_demo?: boolean;
          offer_id?: string;
          offer_version_id?: string;
          organization_location_id?: string | null;
          paid_amount_minor?: number | null;
          partner_customer_attestation?: string | null;
          partner_organization_id?: string;
          pet_id?: string | null;
          reference_value_kind?: string | null;
          reference_value_source?: string | null;
          retail_amount_minor?: number | null;
          shelter_organization_id?: string | null;
          shelterpawtners_relationship?: string | null;
          status?: string;
          tax_amount_minor?: number | null;
          tip_amount_minor?: number | null;
          verification_method?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "redemptions_claim_id_fkey";
            columns: ["claim_id"];
            isOneToOne: false;
            referencedRelation: "offer_claims";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_confirmed_by_fkey";
            columns: ["confirmed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_guardian_id_fkey";
            columns: ["guardian_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_offer_id_fkey";
            columns: ["offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_offer_version_id_fkey";
            columns: ["offer_version_id"];
            isOneToOne: false;
            referencedRelation: "offer_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_organization_location_id_fkey";
            columns: ["organization_location_id"];
            isOneToOne: false;
            referencedRelation: "organization_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_partner_organization_id_fkey";
            columns: ["partner_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "redemptions_shelter_organization_id_fkey";
            columns: ["shelter_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      role_definitions: {
        Row: {
          code: string;
          created_at: string;
          is_active: boolean;
          is_privileged: boolean;
          label: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          is_active?: boolean;
          is_privileged?: boolean;
          label: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          is_active?: boolean;
          is_privileged?: boolean;
          label?: string;
        };
        Relationships: [];
      };
      shelter_confirmation_reviews: {
        Row: {
          adoption_record_id: string | null;
          adoption_verification_request_id: string;
          approved_contact_id: string | null;
          created_at: string;
          id: string;
          is_demo: boolean;
          pet_id: string;
          responded_at: string | null;
          response_adoption_date: string | null;
          review_note: string | null;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          shelter_email: string | null;
          shelter_name: string;
          updated_at: string;
        };
        Insert: {
          adoption_record_id?: string | null;
          adoption_verification_request_id: string;
          approved_contact_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          pet_id: string;
          responded_at?: string | null;
          response_adoption_date?: string | null;
          review_note?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          shelter_email?: string | null;
          shelter_name: string;
          updated_at?: string;
        };
        Update: {
          adoption_record_id?: string | null;
          adoption_verification_request_id?: string;
          approved_contact_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          pet_id?: string;
          responded_at?: string | null;
          response_adoption_date?: string | null;
          review_note?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          shelter_email?: string | null;
          shelter_name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shelter_confirmation_reviews_adoption_record_id_fkey";
            columns: ["adoption_record_id"];
            isOneToOne: false;
            referencedRelation: "pet_adoption_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shelter_confirmation_reviews_adoption_verification_request_fkey";
            columns: ["adoption_verification_request_id"];
            isOneToOne: true;
            referencedRelation: "adoption_verification_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shelter_confirmation_reviews_approved_contact_id_fkey";
            columns: ["approved_contact_id"];
            isOneToOne: false;
            referencedRelation: "approved_shelter_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shelter_confirmation_reviews_pet_id_fkey";
            columns: ["pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shelter_confirmation_reviews_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      source_systems: {
        Row: {
          base_url: string | null;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          source_type: string;
        };
        Insert: {
          base_url?: string | null;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          source_type: string;
        };
        Update: {
          base_url?: string | null;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          source_type?: string;
        };
        Relationships: [];
      };
      store_products: {
        Row: {
          availability: string;
          brand: string;
          category: string;
          created_at: string;
          created_by: string | null;
          currency: string;
          description: string | null;
          featured: boolean;
          id: string;
          image_url: string | null;
          name: string;
          price_minor: number;
          promo_badge: string | null;
          short_description: string;
          slug: string;
          sort_order: number;
          status: Database["public"]["Enums"]["record_status"];
          support_percent: number | null;
          support_statement: string | null;
          updated_at: string;
        };
        Insert: {
          availability?: string;
          brand: string;
          category: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          description?: string | null;
          featured?: boolean;
          id?: string;
          image_url?: string | null;
          name: string;
          price_minor: number;
          promo_badge?: string | null;
          short_description: string;
          slug: string;
          sort_order?: number;
          status?: Database["public"]["Enums"]["record_status"];
          support_percent?: number | null;
          support_statement?: string | null;
          updated_at?: string;
        };
        Update: {
          availability?: string;
          brand?: string;
          category?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          description?: string | null;
          featured?: boolean;
          id?: string;
          image_url?: string | null;
          name?: string;
          price_minor?: number;
          promo_badge?: string | null;
          short_description?: string;
          slug?: string;
          sort_order?: number;
          status?: Database["public"]["Enums"]["record_status"];
          support_percent?: number | null;
          support_statement?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "store_products_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      store_requests: {
        Row: {
          cancelled_by_requester_at: string | null;
          closed_at: string | null;
          contacted_at: string | null;
          created_at: string;
          currency: string;
          declined_at: string | null;
          fulfilled_at: string | null;
          id: string;
          notes: string | null;
          product_id: string;
          product_slug_snapshot: string;
          quantity: number;
          requested_size: string | null;
          requester_email: string;
          requester_id: string | null;
          requester_name: string;
          requester_phone: string | null;
          status: string;
          unit_price_minor: number;
          updated_at: string;
          variant_label: string | null;
        };
        Insert: {
          cancelled_by_requester_at?: string | null;
          closed_at?: string | null;
          contacted_at?: string | null;
          created_at?: string;
          currency: string;
          declined_at?: string | null;
          fulfilled_at?: string | null;
          id?: string;
          notes?: string | null;
          product_id: string;
          product_slug_snapshot: string;
          quantity?: number;
          requested_size?: string | null;
          requester_email: string;
          requester_id?: string | null;
          requester_name: string;
          requester_phone?: string | null;
          status?: string;
          unit_price_minor: number;
          updated_at?: string;
          variant_label?: string | null;
        };
        Update: {
          cancelled_by_requester_at?: string | null;
          closed_at?: string | null;
          contacted_at?: string | null;
          created_at?: string;
          currency?: string;
          declined_at?: string | null;
          fulfilled_at?: string | null;
          id?: string;
          notes?: string | null;
          product_id?: string;
          product_slug_snapshot?: string;
          quantity?: number;
          requested_size?: string | null;
          requester_email?: string;
          requester_id?: string | null;
          requester_name?: string;
          requester_phone?: string | null;
          status?: string;
          unit_price_minor?: number;
          updated_at?: string;
          variant_label?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "store_requests_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "store_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "store_requests_requester_id_fkey";
            columns: ["requester_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          metadata: Json;
          ticket_id: string;
        };
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          metadata?: Json;
          ticket_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          metadata?: Json;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_ticket_events_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_ticket_messages: {
        Row: {
          author_id: string | null;
          author_kind: string;
          body: string;
          created_at: string;
          id: string;
          ticket_id: string;
          visibility: string;
        };
        Insert: {
          author_id?: string | null;
          author_kind: string;
          body: string;
          created_at?: string;
          id?: string;
          ticket_id: string;
          visibility?: string;
        };
        Update: {
          author_id?: string | null;
          author_kind?: string;
          body?: string;
          created_at?: string;
          id?: string;
          ticket_id?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          ai_triage: Json;
          app_release: string | null;
          app_route: string | null;
          browser_family: string | null;
          category: string;
          closed_at: string | null;
          created_at: string;
          description: string;
          device_class: string | null;
          duplicate_group_key: string | null;
          github_issue_number: number | null;
          human_review_required: boolean;
          id: string;
          persona_code: string | null;
          reference_code: string;
          related_claim_id: string | null;
          related_offer_id: string | null;
          related_organization_id: string | null;
          related_pet_id: string | null;
          reporter_id: string;
          resolution_summary: string | null;
          resolved_at: string | null;
          severity: string;
          status: string;
          subject: string;
          updated_at: string;
        };
        Insert: {
          ai_triage?: Json;
          app_release?: string | null;
          app_route?: string | null;
          browser_family?: string | null;
          category: string;
          closed_at?: string | null;
          created_at?: string;
          description: string;
          device_class?: string | null;
          duplicate_group_key?: string | null;
          github_issue_number?: number | null;
          human_review_required?: boolean;
          id?: string;
          persona_code?: string | null;
          reference_code?: string;
          related_claim_id?: string | null;
          related_offer_id?: string | null;
          related_organization_id?: string | null;
          related_pet_id?: string | null;
          reporter_id: string;
          resolution_summary?: string | null;
          resolved_at?: string | null;
          severity?: string;
          status?: string;
          subject: string;
          updated_at?: string;
        };
        Update: {
          ai_triage?: Json;
          app_release?: string | null;
          app_route?: string | null;
          browser_family?: string | null;
          category?: string;
          closed_at?: string | null;
          created_at?: string;
          description?: string;
          device_class?: string | null;
          duplicate_group_key?: string | null;
          github_issue_number?: number | null;
          human_review_required?: boolean;
          id?: string;
          persona_code?: string | null;
          reference_code?: string;
          related_claim_id?: string | null;
          related_offer_id?: string | null;
          related_organization_id?: string | null;
          related_pet_id?: string | null;
          reporter_id?: string;
          resolution_summary?: string | null;
          resolved_at?: string | null;
          severity?: string;
          status?: string;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_tickets_related_claim_id_fkey";
            columns: ["related_claim_id"];
            isOneToOne: false;
            referencedRelation: "offer_claims";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_related_offer_id_fkey";
            columns: ["related_offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_related_organization_id_fkey";
            columns: ["related_organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_related_pet_id_fkey";
            columns: ["related_pet_id"];
            isOneToOne: false;
            referencedRelation: "pets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_tickets_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          revoked_at: string | null;
          role_code: string;
          user_id: string;
        };
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          revoked_at?: string | null;
          role_code: string;
          user_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          revoked_at?: string | null;
          role_code?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_role_code_fkey";
            columns: ["role_code"];
            isOneToOne: false;
            referencedRelation: "role_definitions";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "user_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_adoption_activation: {
        Args: { p_link_existing_pet_id?: string; p_token: string };
        Returns: {
          activation_id: string;
          adoption_record_id: string;
          conflict_reason: string;
          guardianship_id: string;
          pet_id: string;
          result: string;
        }[];
      };
      accept_adoption_signup_code: {
        Args: { p_code: string; p_link_existing_pet_id?: string };
        Returns: {
          activation_id: string;
          adoption_record_id: string;
          conflict_reason: string;
          guardianship_id: string;
          pet_id: string;
          result: string;
        }[];
      };
      accept_business_terms: {
        Args: {
          p_accepted: boolean;
          p_organization_id: string;
          p_terms_version: string;
        };
        Returns: {
          accepted_at: string;
          accepted_version: string;
          organization_status: string;
        }[];
      };
      accept_guardianship_invitation: {
        Args: { p_token: string };
        Returns: {
          guardianship_id: string;
          pet_id: string;
          relationship: string;
          result: string;
        }[];
      };
      acknowledge_structured_offer_terms: {
        Args: { p_expected_revision: number; p_offer_version_id: string };
        Returns: {
          acknowledged_at: string;
          draft_revision: number;
        }[];
      };
      add_shelter_pet: {
        Args: {
          p_pet: Json;
          p_report_card?: Json;
          p_request_id?: string;
          p_shelter_organization_id: string;
        };
        Returns: {
          certificate_code: string;
          changed: boolean;
          pawsport_number: string;
          pet_id: string;
          shelter_pet_id: string;
        }[];
      };
      admin_giveback_recipients: {
        Args: never;
        Returns: {
          can_receive: boolean;
          designation: string;
          eligibility_status: string;
          name_shared: boolean;
          organization_id: string;
          pledged_minor: number;
          public_name: string;
          recipient_id: string;
        }[];
      };
      admin_month_redemptions: {
        Args: { p_month: string; p_organization_id: string };
        Returns: {
          confirmed_at: string;
          offer_title: string;
          redemption_id: string;
          reversal_reason: string;
          reversed_at: string;
          status: string;
        }[];
      };
      adoption_paperwork: {
        Args: { p_activation_id: string };
        Returns: {
          activation_id: string;
          can_change: boolean;
          paperwork_path: string;
          uploaded_at: string;
          uploaded_by_name: string;
        }[];
      };
      adoption_verification_by_token: {
        Args: { p_token: string };
        Returns: {
          approximate_adoption_date: string;
          pet_name: string;
          pet_name_at_adoption: string;
          shelter_name: string;
          token_expires_at: string;
          verification_status: Database["public"]["Enums"]["verification_status"];
        }[];
      };
      advance_giveback_payment: {
        Args: {
          p_event: string;
          p_evidence_reference?: string;
          p_note: string;
          p_payment_id: string;
        };
        Returns: number;
      };
      agree_pet_return: {
        Args: { p_move_id: string };
        Returns: {
          changed: boolean;
          move_id: string;
        }[];
      };
      answer_business_report_line: {
        Args: {
          p_answer: string;
          p_note?: string;
          p_organization_id: string;
          p_redemption_id: string;
        };
        Returns: undefined;
      };
      approve_shelter_contact: {
        Args: {
          p_match_kind: string;
          p_match_value: string;
          p_note?: string;
          p_shelter_name: string;
          p_shelter_organization_id?: string;
        };
        Returns: {
          changed: boolean;
          contact_id: string;
        }[];
      };
      archive_pet_media: {
        Args: { p_media_id: string };
        Returns: {
          storage_bucket: string;
          storage_path: string;
        }[];
      };
      attach_claim_evidence: {
        Args: {
          p_evidence_kind: string;
          p_request_id: string;
          p_storage_path: string;
        };
        Returns: string;
      };
      begin_claim_verification: {
        Args: {
          p_business_name: string;
          p_channel: string;
          p_domain_mailbox?: string;
          p_postal_code: string;
          p_request_id: string;
          p_street_address: string;
        };
        Returns: {
          changed: boolean;
          destination_display: string;
          outcome: string;
          reasons: string[];
          state: string;
          verification_id: string;
        }[];
      };
      business_direct_offer_sends: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_organization_id: string;
        };
        Returns: {
          city: string;
          claimed: number;
          fewer_than_five: boolean;
          offer_id: string;
          offer_title: string;
          one_pet: boolean;
          opened: number;
          pet_type: string;
          reached: number;
          send_id: string;
          sent_at: string;
          target_name: string;
          total_count: number;
          used: number;
        }[];
      };
      business_direct_offers_status: {
        Args: { p_organization_id: string };
        Returns: {
          can_send: boolean;
          reason: string;
        }[];
      };
      business_month_report_lines: {
        Args: { p_month: string; p_organization_id: string };
        Returns: {
          answer: string;
          answer_note: string;
          answered_at: string;
          counted: boolean;
          is_late: boolean;
          offer_title: string;
          redeemed_at: string;
          redemption_id: string;
          redemption_status: string;
          review_outcome: string;
        }[];
      };
      business_month_reports: {
        Args: { p_organization_id: string };
        Returns: {
          counted_count: number;
          day_number: number;
          disputed_count: number;
          month: string;
          next_due_on: string;
          opened_on: string;
          redemption_count: number;
          state: string;
          submitted_at: string;
          unanswered_count: number;
        }[];
      };
      business_offer_claims: {
        Args: {
          p_before?: string;
          p_before_claim_id?: string;
          p_limit?: number;
          p_organization_id: string;
        };
        Returns: {
          certified: boolean;
          claim_id: string;
          claimed_at: string;
          display_state: string;
          expires_at: string;
          guardian_name: string;
          offer_id: string;
          offer_title: string;
          pet_name: string;
          pet_species: string;
          redeem_code: string;
          redeemed_at: string;
        }[];
      };
      business_offer_counts: {
        Args: { p_organization_id: string };
        Returns: {
          claimed_count: number;
          offer_id: string;
          redeemed_count: number;
          remaining_count: number;
        }[];
      };
      business_redemptions: {
        Args: { p_limit?: number };
        Returns: {
          benefit: Json;
          business_name: string;
          can_reverse: boolean;
          confirmed_at: string;
          confirmed_by_name: string;
          offer_title: string;
          redemption_id: string;
          reversal_reason: string;
          reversed_at: string;
          reversible_through: string;
          status: string;
          tier_applied: string;
        }[];
      };
      business_terms_status: {
        Args: { p_organization_id: string };
        Returns: {
          accepted_at: string;
          accepted_body: string;
          accepted_version: string;
          can_accept: boolean;
          organization_status: string;
          signature_due_at: string;
          terms_body: string;
          terms_published: boolean;
          terms_title: string;
          terms_version: string;
        }[];
      };
      cancel_store_request: {
        Args: { p_request_id: string };
        Returns: {
          changed: boolean;
          closed_at: string;
          status: string;
        }[];
      };
      certify_shelter_pet: {
        Args: {
          p_health_facts?: Json;
          p_shelter_pet_id: string;
          p_statement_version: string;
        };
        Returns: {
          certification_id: string;
          certified_at: string;
          health_facts: Json;
          statement_version: string;
        }[];
      };
      check_offer_wording: {
        Args: { p_offer: Json; p_organization_id: string };
        Returns: string[];
      };
      choose_pledge_shelter: {
        Args: { p_recipient_id: string };
        Returns: undefined;
      };
      claim_adoption_activation_deliveries: {
        Args: { p_lease_seconds?: number; p_limit?: number };
        Returns: {
          activation_id: string;
          adopter_email: string;
          adopter_name: string;
          adoption_date: string;
          attempt_count: number;
          delivery_id: string;
          delivery_kind: string;
          invitation_token: string;
          is_demo: boolean;
          lease_token: string;
          pet_name: string;
          shelter_name: string;
          species: string;
          token_expires_at: string;
        }[];
      };
      claim_adoption_verification_outreach: {
        Args: { p_lease_seconds?: number; p_limit?: number };
        Returns: {
          approximate_adoption_date: string;
          first_sent_at: string;
          lease_token: string;
          outreach_kind: string;
          pet_name: string;
          reminder_number: number;
          request_id: string;
          responder_token: string;
          shelter_contact_name: string;
          shelter_email: string;
          shelter_name: string;
          token_expires_at: string;
        }[];
      };
      claim_email_eligibility: {
        Args: { p_email: string; p_listing_id: string };
        Returns: string;
      };
      claim_evidence_for_review: {
        Args: { p_request_id: string };
        Returns: {
          evidence_id: string;
          evidence_kind: string;
          notes: string;
          storage_path: string;
          submitted_at: string;
          submitted_by: string;
        }[];
      };
      claim_listing_with_verified_email: {
        Args: {
          p_listing_id: string;
          p_message?: string;
          p_role_title: string;
        };
        Returns: {
          changed: boolean;
          request_id: string;
          request_status: string;
          verification_state: string;
        }[];
      };
      claim_review_detail: {
        Args: { p_request_id: string };
        Returns: {
          claimant_role_title: string;
          listing_city: string;
          listing_email: string;
          listing_id: string;
          listing_name: string;
          listing_phone: string;
          listing_state: string;
          listing_status: string;
          listing_website: string;
          message: string;
          request_id: string;
          requester_email: string;
          requester_name: string;
        }[];
      };
      claim_review_queue: {
        Args: never;
        Returns: {
          channel: string;
          claimant_role_title: string;
          decided_at: string;
          listing_id: string;
          listing_name: string;
          manual_reasons: string[];
          organization_type_code: string;
          queue: string;
          request_id: string;
          request_status: string;
          requested_at: string;
          requester_id: string;
          verification_id: string;
          verification_method: string;
          verification_status: string;
          verified_at: string;
        }[];
      };
      claim_shelter_pet_offer: {
        Args: {
          p_expected_offer_version_id?: string;
          p_expected_tier?: string;
          p_item_id?: string;
          p_offer_id: string;
          p_shelter_pet_id: string;
        };
        Returns: {
          benefit: Json;
          claim_id: string;
          expires_at: string;
          offer_ends_at: string;
          offer_open_ended: boolean;
          offer_version_id: string;
          pet_name: string;
          redeem_code: string;
          shelter_pet_id: string;
          tier_applied: string;
        }[];
      };
      claim_structured_offer: {
        Args: {
          p_expected_offer_version_id?: string;
          p_expected_tier?: string;
          p_item_id?: string;
          p_offer_id: string;
          p_pet_id?: string;
        };
        Returns: {
          benefit: Json;
          claim_id: string;
          expires_at: string;
          offer_ends_at: string;
          offer_open_ended: boolean;
          offer_version_id: string;
          pet_id: string;
          pet_name: string;
          pet_photo_path: string;
          redeem_code: string;
          tier_applied: string;
        }[];
      };
      claim_support_delivery_candidates: {
        Args: { p_lease_seconds?: number; p_limit?: number };
        Returns: {
          age_days: number;
          aging_band: string;
          category: string;
          classification_bucket: string;
          created_at: string;
          delivery_id: string;
          escalation_required: boolean;
          first_due_at: string;
          human_review_required: boolean;
          lease_token: string;
          notification_lane: string;
          recommended_action: string;
          reference_code: string;
          severity: string;
          status: string;
          ticket_id: string;
          updated_at: string;
        }[];
      };
      claim_verification_status: {
        Args: { p_request_id: string };
        Returns: {
          attempts_left: number;
          channel: string;
          destination_display: string;
          expires_at: string;
          reason_messages: string[];
          reasons: string[];
          request_status: string;
          resend_after: string;
          sends_left: number;
          state: string;
          verification_id: string;
        }[];
      };
      claim_verifications_for_review: {
        Args: { p_request_id: string };
        Returns: {
          channel: string;
          close_reason: string;
          closed_at: string;
          code_mode: string;
          created_at: string;
          destination: string;
          destination_kind: string;
          failed_attempts: number;
          last_sent_at: string;
          manual_reasons: string[];
          match_result: Json;
          pin_expires_at: string;
          pin_issued_at: string;
          provider: string;
          provider_ref: string;
          send_count: number;
          sends: Json;
          status: string;
          verification_id: string;
          verified_at: string;
        }[];
      };
      close_pet_move: {
        Args: { p_move_id: string; p_reason: string };
        Returns: {
          move_id: string;
          move_status: string;
        }[];
      };
      company_fee_report: {
        Args: { p_month: string };
        Returns: {
          business_name: string;
          charge_count: number;
          charged_minor: number;
          credit_count: number;
          credited_minor: number;
          net_minor: number;
          organization_id: string;
        }[];
      };
      complete_adoption_activation_delivery: {
        Args: {
          p_delivered: boolean;
          p_delivery_id: string;
          p_error_code?: string;
          p_lease_token: string;
        };
        Returns: string;
      };
      complete_adoption_verification_outreach: {
        Args: {
          p_delivered: boolean;
          p_error_code?: string;
          p_lease_token: string;
          p_request_id: string;
        };
        Returns: string;
      };
      complete_support_delivery_candidate: {
        Args: {
          p_delivery_id: string;
          p_delivery_succeeded: boolean;
          p_error_code?: string;
          p_lease_token: string;
        };
        Returns: boolean;
      };
      confirm_claim_pin: {
        Args: { p_pin: string; p_verification_id: string };
        Returns: {
          attempts_left: number;
          organization_id: string;
          request_status: string;
          state: string;
        }[];
      };
      confirm_pet_move: {
        Args: { p_guardian?: Json; p_move_id: string };
        Returns: {
          activation_id: string;
          move_id: string;
          move_status: string;
          shelter_pet_id: string;
        }[];
      };
      confirm_redemption: {
        Args: { p_attribution?: Json; p_code: string; p_location_id?: string };
        Returns: string;
      };
      correct_adoption_adopter: {
        Args: {
          p_activation_id: string;
          p_adopter_email: string;
          p_adopter_name?: string;
        };
        Returns: {
          activation_id: string;
          changed: boolean;
          status: string;
        }[];
      };
      create_catalog_item: {
        Args: {
          p_display_name: string;
          p_initial_status?: string;
          p_item_group_id?: string;
          p_kind?: string;
          p_market_side: string;
          p_organization_id: string;
          p_request_id?: string;
          p_taxonomy_category_id?: string;
        };
        Returns: {
          changed: boolean;
          item_id: string;
          item_revision: number;
          item_status: string;
        }[];
      };
      create_catalog_item_group: {
        Args: {
          p_market_side: string;
          p_name: string;
          p_organization_id: string;
          p_request_id?: string;
          p_sort_order?: number;
          p_taxonomy_category_id?: string;
        };
        Returns: {
          changed: boolean;
          group_id: string;
          group_revision: number;
        }[];
      };
      create_guardianship_invitation: {
        Args: { p_invitation_kind: string; p_pet_id: string };
        Returns: {
          expires_at: string;
          invitation_id: string;
          invitation_token: string;
        }[];
      };
      create_partner_contribution_commitment: {
        Args: { p_organization_id: string; p_terms: Json };
        Returns: string;
      };
      create_partner_giveback_commitment: {
        Args: { p_organization_id: string; p_terms: Json };
        Returns: string;
      };
      create_partner_organization: {
        Args: { p_draft_id: string; p_form: Json; p_partner_kind: string };
        Returns: string;
      };
      create_store_request: {
        Args: {
          p_notes?: string;
          p_product_id: string;
          p_quantity?: number;
          p_requested_size?: string;
          p_requester_email: string;
          p_requester_name: string;
          p_requester_phone?: string;
        };
        Returns: {
          cancelled_by_requester_at: string | null;
          closed_at: string | null;
          contacted_at: string | null;
          created_at: string;
          currency: string;
          declined_at: string | null;
          fulfilled_at: string | null;
          id: string;
          notes: string | null;
          product_id: string;
          product_slug_snapshot: string;
          quantity: number;
          requested_size: string | null;
          requester_email: string;
          requester_id: string | null;
          requester_name: string;
          requester_phone: string | null;
          status: string;
          unit_price_minor: number;
          updated_at: string;
          variant_label: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "store_requests";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      create_structured_offer: {
        Args: {
          p_draft?: Json;
          p_market_side: string;
          p_organization_id: string;
          p_request_id?: string;
        };
        Returns: {
          changed: boolean;
          draft_revision: number;
          offer_id: string;
          offer_version_id: string;
          version_number: number;
        }[];
      };
      decide_community_participation: {
        Args: {
          p_decision: string;
          p_reason?: string;
          p_relationship_id: string;
        };
        Returns: {
          changed: boolean;
          relationship_id: string;
          status: string;
        }[];
      };
      decide_organization_access_request: {
        Args: {
          p_decision: string;
          p_reason?: string;
          p_request_id: string;
          p_role?: string;
        };
        Returns: {
          membership_role: string;
          status: string;
        }[];
      };
      decline_adoption_activation: {
        Args: { p_token: string };
        Returns: {
          result: string;
        }[];
      };
      decline_adoption_signup_code: {
        Args: { p_code: string };
        Returns: {
          result: string;
        }[];
      };
      decline_guardianship_invitation: {
        Args: { p_token: string };
        Returns: string;
      };
      direct_offer_reach: {
        Args: { p_offer_id: string; p_organization_id: string; p_target: Json };
        Returns: {
          fewer_than_five: boolean;
          reached: number;
        }[];
      };
      direct_offers_open: { Args: never; Returns: boolean };
      directory_listing_is_public: {
        Args: { p_listing_id: string };
        Returns: boolean;
      };
      directory_listing_page_draft: {
        Args: { p_listing_id: string };
        Returns: {
          draft: Json;
          draft_updated_at: string;
          held_at: string;
          published: Json;
          published_at: string;
        }[];
      };
      end_community_program_stewardship: {
        Args: { p_reason?: string; p_stewardship_id: string };
        Returns: {
          changed: boolean;
          stewardship_id: string;
        }[];
      };
      end_guardianship: {
        Args: { p_guardianship_id: string; p_reason?: string };
        Returns: {
          changed: boolean;
          guardianship_status: string;
        }[];
      };
      end_pet_foster: {
        Args: { p_ended_on?: string; p_foster_id: string };
        Returns: {
          changed: boolean;
          foster_id: string;
        }[];
      };
      event_attendance_count: { Args: { p_event_id: string }; Returns: number };
      event_participant_organizations: {
        Args: { p_event_id: string };
        Returns: {
          organization_id: string;
          public_email: string;
          public_name: string;
          public_phone: string;
          role: string;
          website_url: string;
        }[];
      };
      expire_adoption_verification_requests: {
        Args: { p_limit?: number };
        Returns: {
          guardian_email: string;
          pet_name: string;
          request_id: string;
          shelter_name: string;
        }[];
      };
      giveback_reminders_due: {
        Args: { p_within_days?: number };
        Returns: {
          commitment_id: string;
          contact_user_ids: string[];
          days_left: number;
          ends_on: string;
          offer_id: string;
          partner_name: string;
          partner_organization_id: string;
          recipient_name: string;
        }[];
      };
      giveback_settlement_report: {
        Args: { p_month: string };
        Returns: {
          accrued_minor: number;
          carried_in_minor: number;
          currency_code: string;
          donation_recipient_id: string;
          due_on: string;
          outstanding_minor: number;
          paid_minor: number;
          partner_name: string;
          partner_organization_id: string;
          recipient_designation: string;
          recipient_name: string;
          settlement_status: string;
          statement_minor: number;
          statement_month: string;
        }[];
      };
      grant_community_program_stewardship: {
        Args: {
          p_program_id: string;
          p_public_credit: string;
          p_steward_organization_id?: string;
          p_steward_user_id: string;
        };
        Returns: string;
      };
      guardian_activity_feed: {
        Args: { p_limit?: number };
        Returns: {
          activity_at: string;
          activity_status: string;
          business_name: string;
          claim_id: string;
          claimed_at: string;
          feed_id: string;
          item_type: string;
          offer_id: string;
          offer_title: string;
          pet_id: string;
          pet_name: string;
          redeemed_at: string;
        }[];
      };
      guardian_claim_code: {
        Args: { p_claim_id: string };
        Returns: {
          benefit: Json;
          claim_id: string;
          expires_at: string;
          offer_ends_at: string;
          offer_open_ended: boolean;
          offer_version_id: string;
          pet_id: string;
          pet_name: string;
          pet_photo_path: string;
          redeem_code: string;
          tier_applied: string;
        }[];
      };
      guardianship_invitation_by_token: {
        Args: { p_token: string };
        Returns: {
          expires_at: string;
          invitation_kind: string;
          pet_name: string;
          pet_species: string;
        }[];
      };
      import_directory_listings: {
        Args: {
          p_batch_reference: string;
          p_is_demo?: boolean;
          p_publish?: boolean;
          p_rows: Json;
        };
        Returns: Json;
      };
      import_public_source_events: {
        Args: {
          p_batch_reference: string;
          p_is_demo?: boolean;
          p_publish?: boolean;
          p_rows: Json;
        };
        Returns: Json;
      };
      invite_community_participant: {
        Args: {
          p_message?: string;
          p_organization_id: string;
          p_program_id: string;
        };
        Returns: {
          changed: boolean;
          relationship_id: string;
          status: string;
        }[];
      };
      issue_adoption_signup_code: {
        Args: { p_activation_id: string };
        Returns: {
          activation_id: string;
          expires_at: string;
          signup_code: string;
          status: string;
        }[];
      };
      issue_adoption_verification_token: {
        Args: { p_request_id: string };
        Returns: {
          expires_at: string;
          responder_token: string;
        }[];
      };
      issue_claim_pin: {
        Args: { p_code_mode?: string; p_verification_id: string };
        Returns: {
          business_name: string;
          channel: string;
          destination: string;
          expires_at: string;
          outcome: string;
          pin: string;
        }[];
      };
      list_adopted_out_pets: {
        Args: { p_shelter_organization_id: string };
        Returns: {
          accepted_at: string;
          activation_id: string;
          adopter_email: string;
          adopter_name: string;
          adoption_date: string;
          approximate_birth_date: string;
          breed: string;
          can_edit: boolean;
          can_issue_code: boolean;
          can_withdraw: boolean;
          conflict_reason: string;
          created_at: string;
          expires_at: string;
          microchip_number: string;
          pet_name: string;
          report_card: Json;
          sex: string;
          signup_code: string;
          signup_code_issued_at: string;
          source_adoption_id: string;
          source_animal_id: string;
          species: string;
          status: string;
          updated_at: string;
        }[];
      };
      list_adoption_activations: {
        Args: { p_shelter_organization_id: string; p_status?: string };
        Returns: {
          accepted_at: string;
          activation_id: string;
          adopter_email: string;
          adopter_name: string;
          adoption_date: string;
          breed: string;
          can_remind: boolean;
          can_send: boolean;
          can_withdraw: boolean;
          conflict_reason: string;
          created_at: string;
          expires_at: string;
          invitation_delivery: string;
          invited_at: string;
          microchip_number: string;
          pet_name: string;
          reminder_delivery: string;
          reminder_sent_at: string;
          resulting_pet_id: string;
          sex: string;
          shelter_organization_id: string;
          source_adoption_id: string;
          source_animal_id: string;
          species: string;
          status: string;
          updated_at: string;
        }[];
      };
      list_giveback_recipients: {
        Args: never;
        Returns: {
          designation: string;
          id: string;
          public_name: string;
        }[];
      };
      list_pet_moves: {
        Args: { p_shelter_organization_id?: string };
        Returns: {
          can_agree: boolean;
          can_close: boolean;
          can_confirm: boolean;
          can_decide: boolean;
          can_review: boolean;
          consent_state: string;
          decided_at: string;
          decision_opens_at: string;
          move_id: string;
          move_kind: string;
          move_status: string;
          new_guardian_email: string;
          new_guardian_name: string;
          pet_id: string;
          pet_name: string;
          reason: string;
          requested_at: string;
          shelter_name: string;
          shelter_organization_id: string;
          shelter_pet_id: string;
          started_side: string;
        }[];
      };
      list_shelter_offer_claims: {
        Args: {
          p_before?: string;
          p_before_claim_id?: string;
          p_limit?: number;
          p_shelter_organization_id: string;
          p_shelter_pet_id?: string;
        };
        Returns: {
          business_name: string;
          claim_id: string;
          claimed_at: string;
          claimed_by_name: string;
          display_state: string;
          expires_at: string;
          offer_id: string;
          offer_title: string;
          pet_name: string;
          redeemed_at: string;
          shelter_pet_id: string;
          tier_applied: string;
        }[];
      };
      list_shelter_pet_offers: {
        Args: { p_shelter_pet_id: string };
        Returns: {
          applicability: string[];
          benefit: Json;
          business_logo_path: string;
          business_name: string;
          claimable: boolean;
          disclosure: string;
          ends_at: string;
          limit_reached: string;
          offer_id: string;
          offer_version_id: string;
          open_claim_id: string;
          open_ended: boolean;
          reason: string;
          redemption_instructions: string;
          scope_group_name: string;
          scope_item_names: string[];
          scope_kind: string;
          summary: string;
          terms: string;
          tier: string;
          title: string;
        }[];
      };
      list_shelter_pets: {
        Args: {
          p_invite_status?: string;
          p_limit?: number;
          p_offset?: number;
          p_pet_status?: string;
          p_search?: string;
          p_shelter_organization_id?: string;
        };
        Returns: {
          activation_id: string;
          adopted_at: string;
          adopter_email: string;
          adopter_name: string;
          adoption_date: string;
          approximate_birth_date: string;
          breed: string;
          can_correct_email: boolean;
          can_edit: boolean;
          can_issue_code: boolean;
          can_name_guardian: boolean;
          can_remind: boolean;
          can_send: boolean;
          can_set_adoptable: boolean;
          can_withdraw_invite: boolean;
          can_withdraw_pet: boolean;
          certificate_code: string;
          certificate_stands: boolean;
          certified_at: string;
          certified_by_name: string;
          created_at: string;
          expires_at: string;
          health_facts: Json;
          invite_status: string;
          invited_at: string;
          microchip_number: string;
          needs_recertify: boolean;
          pawsport_number: string;
          pet_id: string;
          pet_name: string;
          pet_status: string;
          photo_path: string;
          reminder_sent_at: string;
          report_card: Json;
          report_card_updated_at: string;
          sex: string;
          shelter_name: string;
          shelter_organization_id: string;
          shelter_pet_id: string;
          signup_code: string;
          source_animal_id: string;
          species: string;
          statement_version: string;
          total_count: number;
          updated_at: string;
        }[];
      };
      list_shelter_registrations: {
        Args: never;
        Returns: {
          created_at: string;
          created_by: string;
          instagram_handle: string;
          organization_id: string;
          organization_kind: string;
          public_email: string;
          public_name: string;
          public_phone: string;
          status: string;
          website_url: string;
        }[];
      };
      mark_direct_offer_notice_seen: { Args: never; Returns: undefined };
      mark_pet_directory_notice_seen: { Args: never; Returns: undefined };
      mark_pet_health_item_entered_in_error: {
        Args: { p_item_id: string; p_kind: string };
        Returns: {
          changed: boolean;
          record_status: string;
        }[];
      };
      mark_pet_visit_entered_in_error: {
        Args: { p_visit_id: string };
        Returns: {
          changed: boolean;
          record_status: string;
        }[];
      };
      monthly_redemption_report: {
        Args: { p_all_shops?: boolean; p_month: string };
        Returns: {
          business_name: string;
          closes_on: string;
          confirmed_count: number;
          correction_count: number;
          is_closed: boolean;
          month: string;
          net_count: number;
          organization_id: string;
          reversed_count: number;
        }[];
      };
      my_adoption_paper: {
        Args: { p_pet_id: string };
        Returns: {
          adoption_date: string;
          paper_path: string;
          shelter_name: string;
        }[];
      };
      my_direct_offer_notice: {
        Args: never;
        Returns: {
          business_names: string[];
          latest_at: string;
          offer_count: number;
          pet_id: string;
          pet_name: string;
        }[];
      };
      my_direct_offers: {
        Args: { p_pet_id?: string };
        Returns: {
          benefit: Json;
          business_logo_path: string;
          business_name: string;
          claimable: boolean;
          delivered_at: string;
          delivery_id: string;
          ends_at: string;
          limit_reached: string;
          offer_id: string;
          offer_version_id: string;
          open_claim_id: string;
          open_ended: boolean;
          opened_at: string;
          organization_id: string;
          pet_id: string;
          pet_name: string;
          reason: string;
          summary: string;
          tier: string;
          title: string;
        }[];
      };
      my_paused_claims: {
        Args: never;
        Returns: {
          business_name: string;
          claim_id: string;
          expires_at: string;
          offer_title: string;
          pet_name: string;
          reason: string;
          works_again_on: string;
        }[];
      };
      my_pet_directory_settings: {
        Args: never;
        Returns: {
          can_turn_on: boolean;
          direct_offers: boolean;
          hidden_by_admin: boolean;
          listed: boolean;
          listed_city: string;
          listed_name: string;
          listed_place: string;
          listing_id: string;
          main_photo_path: string;
          offer_email: boolean;
          pet_id: string;
          pet_name: string;
          photo_ready: boolean;
          show_in_directory: boolean;
        }[];
      };
      my_stopped_direct_offer_businesses: {
        Args: never;
        Returns: {
          business_name: string;
          organization_id: string;
          stopped_at: string;
        }[];
      };
      name_shelter_pet_guardian: {
        Args: { p_guardian: Json; p_shelter_pet_id: string };
        Returns: {
          activation_id: string;
          changed: boolean;
          status: string;
        }[];
      };
      offer_business_is_public: {
        Args: { p_offer_id: string };
        Returns: boolean;
      };
      offer_claim_details: {
        Args: { p_claim_id?: string };
        Returns: {
          applicability: string[];
          benefit: Json;
          business_name: string;
          claim_id: string;
          claimed_at: string;
          claimed_item_name: string;
          expires_at: string;
          offer_details: string;
          offer_disclosure: string;
          offer_ends_at: string;
          offer_id: string;
          offer_open_ended: boolean;
          offer_published_at: string;
          offer_starts_at: string;
          offer_summary: string;
          offer_terms: string;
          offer_title: string;
          offer_version_id: string;
          pet_id: string;
          pet_name: string;
          pet_photo_path: string;
          redemption_instructions: string;
          scope_group_name: string;
          scope_item_names: string[];
          scope_kind: string;
          status: string;
          tier_applied: string;
          version_number: number;
        }[];
      };
      offer_reward_rule_notices: {
        Args: { p_organization_id: string };
        Returns: {
          is_paused: boolean;
          offer_id: string;
          pauses_at: string;
          title: string;
        }[];
      };
      offer_shop_addresses: {
        Args: { p_offer_ids: string[] };
        Returns: {
          city: string;
          location_id: string;
          offer_id: string;
          postal_code: string;
          state: string;
          street_address_1: string;
          street_address_2: string;
        }[];
      };
      offer_standard_prices: {
        Args: { p_offer_ids: string[] };
        Returns: {
          is_example: boolean;
          offer_id: string;
          standard_price_minor: number;
        }[];
      };
      open_direct_offer: {
        Args: { p_delivery_id: string };
        Returns: undefined;
      };
      organization_access_request_queue: {
        Args: never;
        Returns: {
          created_at: string;
          id: string;
          organization_id: string;
          organization_name: string;
          reason: string;
          request_type: string;
          requester_email: string;
          requester_name: string;
        }[];
      };
      organization_is_public: {
        Args: { p_organization_id: string };
        Returns: boolean;
      };
      organization_offer_holds: {
        Args: { p_organization_id: string };
        Returns: {
          decision_reason: string;
          hold_status: string;
          offer_id: string;
          offer_version_id: string;
          reasons: string[];
          submitted_at: string;
        }[];
      };
      partner_default_recipient: {
        Args: { p_organization_id: string };
        Returns: {
          designation: string;
          id: string;
          is_authorized: boolean;
          listing_id: string;
          public_name: string;
        }[];
      };
      partner_giveback_pledges: {
        Args: { p_organization_id: string };
        Returns: {
          amount_minor: number;
          budget_state: string;
          commitment_id: string;
          days_left: number;
          ends_on: string;
          monthly_cap_minor: number;
          offer_id: string;
          offer_title: string;
          pledge_level: string;
          pledge_percent_bps: number;
          recipient_name: string;
          remaining_minor: number;
          starts_on: string;
          typical_sale_minor: number;
          used_minor: number;
        }[];
      };
      partner_giveback_statement: {
        Args: { p_month: string; p_organization_id: string };
        Returns: {
          accrued_minor: number;
          carried_in_minor: number;
          currency_code: string;
          donation_recipient_id: string;
          due_on: string;
          outstanding_minor: number;
          paid_minor: number;
          partner_name: string;
          partner_organization_id: string;
          recipient_designation: string;
          recipient_name: string;
          settlement_status: string;
          statement_minor: number;
          statement_month: string;
        }[];
      };
      partner_giveback_totals: {
        Args: { p_organization_id: string };
        Returns: Json;
      };
      partner_impact_summary: {
        Args: { p_organization_id: string };
        Returns: Json;
      };
      partner_organization_candidates: {
        Args: {
          input_city?: string;
          input_legal_name?: string;
          input_phone?: string;
          input_public_name?: string;
          input_state_province?: string;
          input_street_address?: string;
          input_website_url?: string;
        };
        Returns: {
          city: string;
          match_reasons: string[];
          match_score: number;
          organization_id: string;
          public_name: string;
          state_province: string;
        }[];
      };
      partner_participation_state: {
        Args: { p_organization_id: string };
        Returns: string;
      };
      pawsport_claim: {
        Args: { p_claim_code: string; p_pet_id: string };
        Returns: {
          attribution: string;
          available_until: string;
          benefit: Json;
          business_logo_path: string;
          business_name: string;
          claim_code: string;
          claim_id: string;
          claimed_at: string;
          claimed_item_name: string;
          display_state: string;
          expires_at: string;
          offer_details: string;
          offer_disclosure: string;
          offer_ends_at: string;
          offer_id: string;
          offer_open_ended: boolean;
          offer_starts_at: string;
          offer_summary: string;
          offer_terms: string;
          offer_title: string;
          pet_id: string;
          pet_name: string;
          redeemed_at: string;
          redemption_instructions: string;
          scope_group_name: string;
          scope_item_names: string[];
          status: string;
          tier_applied: string;
        }[];
      };
      pawsport_offer_history: {
        Args: {
          p_attribution?: string;
          p_before?: string;
          p_before_claim_id?: string;
          p_limit?: number;
          p_pet_id?: string;
        };
        Returns: {
          applicability: string[];
          attribution: string;
          available_until: string;
          benefit: Json;
          business_logo_path: string;
          business_name: string;
          claim_id: string;
          claimed_at: string;
          claimed_item_name: string;
          display_state: string;
          expires_at: string;
          offer_details: string;
          offer_disclosure: string;
          offer_ends_at: string;
          offer_id: string;
          offer_open_ended: boolean;
          offer_published_at: string;
          offer_starts_at: string;
          offer_summary: string;
          offer_terms: string;
          offer_title: string;
          offer_version_id: string;
          pet_id: string;
          pet_name: string;
          pet_photo_path: string;
          redeemed_at: string;
          redemption_instructions: string;
          scope_group_name: string;
          scope_item_names: string[];
          scope_kind: string;
          status: string;
          tier_applied: string;
          version_number: number;
        }[];
      };
      pawsport_offer_summary: {
        Args: { p_pet_id?: string };
        Returns: {
          expired: number;
          household_redeemed: number;
          open_claims: number;
          pet_redeemed: number;
          redeemed: number;
        }[];
      };
      pawsport_view: { Args: { p_pet_id: string }; Returns: Json };
      pet_custody_history: {
        Args: { p_pet_id: string };
        Returns: {
          end_reason: string;
          ended_at: string;
          holder_kind: string;
          holder_label: string;
          is_current: boolean;
          started_at: string;
          step_no: number;
        }[];
      };
      pet_directory_notice_due: { Args: never; Returns: boolean };
      pet_directory_open: { Args: never; Returns: boolean };
      pet_shelter_report_card: {
        Args: { p_pet_id: string };
        Returns: {
          adoption_date: string;
          report_card: Json;
          shelter_name: string;
        }[];
      };
      platform_add_guardian_lead_note: {
        Args: {
          p_activation_id: string;
          p_body: string;
          p_kind: string;
          p_occurred_on?: string;
        };
        Returns: string;
      };
      platform_add_partner_note: {
        Args: {
          p_body: string;
          p_kind: string;
          p_occurred_on?: string;
          p_organization_id: string;
        };
        Returns: string;
      };
      platform_adoption_confirmations: {
        Args: never;
        Returns: {
          approximate_adoption_date: string;
          contact_method: string;
          contact_note: string;
          contacted_at: string;
          evidence_review_pending: boolean;
          guardian_email: string;
          guardian_name: string;
          pet_name: string;
          reply_review_pending: boolean;
          request_id: string;
          request_status: string;
          requested_at: string;
          shelter_contact_name: string;
          shelter_email: string;
          shelter_name: string;
          shelter_phone: string;
          shelter_website: string;
        }[];
      };
      platform_adoption_proof: {
        Args: { p_review_ids: string[] };
        Returns: {
          confirmation_source: string;
          confirmed_at: string;
          confirmed_by: string;
          confirmed_shelter_name: string;
          method: string;
          missing: string;
          note: string;
          reported_adoption_date: string;
          review_id: string;
          shelter_name_matches: boolean;
        }[];
      };
      platform_adoption_review_names: {
        Args: { p_review_ids: string[] };
        Returns: {
          guardian_name: string;
          pet_name: string;
          review_id: string;
        }[];
      };
      platform_business_report_queue: {
        Args: never;
        Returns: {
          business_name: string;
          is_late: boolean;
          item_kind: string;
          month: string;
          note: string;
          opened_at: string;
          organization_id: string;
          redemption_id: string;
          state: string;
        }[];
      };
      platform_deactivate_membership: {
        Args: {
          p_organization_id: string;
          p_reason: string;
          p_user_id: string;
        };
        Returns: {
          status: string;
          user_id: string;
        }[];
      };
      platform_decide_pet_return: {
        Args: { p_decision: string; p_move_id: string; p_note: string };
        Returns: {
          move_id: string;
          move_status: string;
        }[];
      };
      platform_direct_offer_businesses: {
        Args: never;
        Returns: {
          business_name: string;
          delivered: number;
          guardian_stops: number;
          last_sent_at: string;
          organization_id: string;
          reports: number;
          sends: number;
          stop_reason: string;
          stopped: boolean;
          stopped_at: string;
        }[];
      };
      platform_guardian_lead_notes: {
        Args: { p_activation_id: string; p_limit?: number; p_offset?: number };
        Returns: {
          author_name: string;
          body: string;
          created_at: string;
          kind: string;
          note_id: string;
          occurred_on: string;
          total_count: number;
        }[];
      };
      platform_guardian_lead_reminder_queue: {
        Args: never;
        Returns: {
          activation_id: string;
          days_since_invited: number;
          reminder_day: number;
          shelter_alert: boolean;
          shelter_organization_id: string;
        }[];
      };
      platform_guardian_lead_settings: {
        Args: never;
        Returns: {
          enabled: boolean;
          reminder_days: number[];
          shelter_alert_day: number;
          updated_at: string;
        }[];
      };
      platform_guardian_leads: {
        Args: {
          p_activation_id?: string;
          p_due_only?: boolean;
          p_limit?: number;
          p_offset?: number;
          p_shelter_organization_id?: string;
          p_stage?: string;
        };
        Returns: {
          activation_id: string;
          adopter_email: string;
          adopter_name: string;
          contact_removed: boolean;
          invited_at: string;
          named_at: string;
          next_follow_up_on: string;
          pet_name: string;
          shelter_name: string;
          shelter_organization_id: string;
          species: string;
          stage: string;
          total_count: number;
        }[];
      };
      platform_held_offers: {
        Args: never;
        Returns: {
          business_name: string;
          certified_benefit: Json;
          destination_url: string;
          details: string;
          disclosure: string;
          event_title: string;
          hold_id: string;
          image_path: string;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          reasons: string[];
          redemption_instructions: string;
          scope_names: string[];
          standard_benefit: Json;
          submitted_at: string;
          summary: string;
          terms: string;
          title: string;
        }[];
      };
      platform_hold_offer: {
        Args: { p_offer_id: string; p_reason: string };
        Returns: {
          offer_id: string;
          offer_status: string;
          on_hold: boolean;
        }[];
      };
      platform_link_support_pet: {
        Args: { p_pet_id: string; p_ticket_id: string };
        Returns: undefined;
      };
      platform_member_pets: {
        Args: { p_member_id: string };
        Returns: {
          breed: string;
          card_issued_at: string;
          certificate_code: string;
          guardian_since: string;
          life_status: string;
          pet_id: string;
          pet_name: string;
          record_status: string;
          relationship: string;
          shelter_name: string;
          species: string;
        }[];
      };
      platform_members: {
        Args: {
          p_limit?: number;
          p_member_id?: string;
          p_offset?: number;
          p_query?: string;
        };
        Returns: {
          claimed_count: number;
          email: string;
          email_confirmed: boolean;
          full_name: string;
          is_admin: boolean;
          joined_at: string;
          last_sign_in_at: string;
          member_id: string;
          organization_names: string[];
          pet_count: number;
          redeemed_count: number;
          sheltercard_count: number;
          total_count: number;
        }[];
      };
      platform_offers: {
        Args: {
          p_limit?: number;
          p_offer_id?: string;
          p_offset?: number;
          p_organization_id?: string;
          p_query?: string;
          p_state?: string;
        };
        Returns: {
          business_name: string;
          certified_benefit: Json;
          claimed_count: number;
          created_at: string;
          destination_url: string;
          details: string;
          disclosure: string;
          ends_at: string;
          held_at: string;
          held_by_name: string;
          hold_reason: string;
          image_path: string;
          market_side: string;
          offer_id: string;
          offer_version_id: string;
          organization_id: string;
          organization_status: string;
          published_at: string;
          redeemed_count: number;
          redemption_instructions: string;
          remaining_count: number;
          review_hold_id: string;
          scope_names: string[];
          standard_benefit: Json;
          starts_at: string;
          state: string;
          summary: string;
          terms: string;
          title: string;
          total_count: number;
        }[];
      };
      platform_open_support_case: {
        Args: {
          p_category: string;
          p_description: string;
          p_member_id: string;
          p_pet_id?: string;
          p_severity: string;
          p_subject: string;
        };
        Returns: string;
      };
      platform_organization_members: {
        Args: { p_organization_id: string };
        Returns: {
          created_at: string;
          email: string;
          full_name: string;
          role: string;
          status: string;
          user_id: string;
        }[];
      };
      platform_organizations: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_status?: string;
        };
        Returns: {
          created_at: string;
          is_business: boolean;
          live_offers: number;
          organization_id: string;
          organization_kind: string;
          owner_email: string;
          owner_name: string;
          public_email: string;
          public_name: string;
          public_phone: string;
          status: string;
          terms_accepted_at: string;
          terms_version: string;
          total_count: number;
          verified_at: string;
          website_url: string;
        }[];
      };
      platform_partner_history: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_organization_id: string;
        };
        Returns: {
          action: string;
          actor_name: string;
          created_at: string;
          details: Json;
          event_id: number;
          outcome: string;
          total_count: number;
        }[];
      };
      platform_partner_notes: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_organization_id: string;
        };
        Returns: {
          author_name: string;
          body: string;
          created_at: string;
          kind: string;
          note_id: string;
          occurred_on: string;
          total_count: number;
        }[];
      };
      platform_partner_tracking: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_organization_ids?: string[];
        };
        Returns: {
          last_contact_kind: string;
          last_contact_on: string;
          next_follow_up_on: string;
          organization_id: string;
          stage: string;
          total_count: number;
        }[];
      };
      platform_pet_record: { Args: { p_pet_id: string }; Returns: Json };
      platform_pets: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_pet_id?: string;
          p_query?: string;
        };
        Returns: {
          adoption_state: string;
          breed: string;
          card_issued_at: string;
          card_state: string;
          case_count: number;
          certificate_code: string;
          claimed_count: number;
          created_at: string;
          guardian_count: number;
          guardian_email: string;
          guardian_id: string;
          guardian_name: string;
          home: string;
          life_status: string;
          look_reasons: string[];
          open_case_count: number;
          pet_id: string;
          pet_name: string;
          record_status: string;
          redeemed_count: number;
          reversed_count: number;
          sex: string;
          shelter_name: string;
          shelter_organization_id: string;
          species: string;
          total_count: number;
        }[];
      };
      platform_record_shelter_confirmation: {
        Args: {
          p_adoption_date?: string;
          p_confirmed_at: string;
          p_confirmed_by: string;
          p_evidence_review_id: string;
          p_method: string;
          p_note: string;
          p_shelter_organization_id?: string;
        };
        Returns: {
          changed: boolean;
          confirmation_id: string;
        }[];
      };
      platform_record_shelter_contact: {
        Args: {
          p_contacted_at: string;
          p_method: string;
          p_note?: string;
          p_request_id: string;
        };
        Returns: undefined;
      };
      platform_release_offer_hold: {
        Args: { p_offer_id: string; p_reason: string };
        Returns: {
          offer_id: string;
          offer_status: string;
          on_hold: boolean;
        }[];
      };
      platform_remove_adopter_details: {
        Args: { p_activation_id: string };
        Returns: number;
      };
      platform_remove_unconfirmed_signups: {
        Args: { p_expected: number };
        Returns: number;
      };
      platform_resolve_report_dispute: {
        Args: { p_note: string; p_outcome: string; p_redemption_id: string };
        Returns: undefined;
      };
      platform_review_adoption_activation: {
        Args: { p_activation_id: string; p_decision: string; p_note: string };
        Returns: {
          activation_id: string;
          status: string;
        }[];
      };
      platform_review_held_offer: {
        Args: { p_decision: string; p_hold_id: string; p_reason: string };
        Returns: {
          hold_status: string;
          offer_id: string;
          version_status: string;
        }[];
      };
      platform_run_business_report_clock: { Args: never; Returns: number };
      platform_set_direct_offer_business: {
        Args: {
          p_organization_id: string;
          p_reason: string;
          p_stopped: boolean;
        };
        Returns: boolean;
      };
      platform_set_direct_offers_open: {
        Args: { p_open: boolean; p_reason: string };
        Returns: boolean;
      };
      platform_set_guardian_lead: {
        Args: {
          p_activation_id: string;
          p_next_follow_up_on?: string;
          p_stage: string;
        };
        Returns: {
          activation_id: string;
          next_follow_up_on: string;
          stage: string;
          updated_at: string;
        }[];
      };
      platform_set_guardian_lead_settings: {
        Args: {
          p_enabled?: boolean;
          p_reminder_days: number[];
          p_shelter_alert_day: number;
        };
        Returns: {
          enabled: boolean;
          reminder_days: number[];
          shelter_alert_day: number;
          updated_at: string;
        }[];
      };
      platform_set_organization_status: {
        Args: { p_action: string; p_organization_id: string; p_reason: string };
        Returns: {
          organization_id: string;
          status: string;
        }[];
      };
      platform_set_partner_tracking: {
        Args: {
          p_next_follow_up_on?: string;
          p_organization_id: string;
          p_stage: string;
        };
        Returns: {
          next_follow_up_on: string;
          organization_id: string;
          stage: string;
          updated_at: string;
        }[];
      };
      platform_set_pet_directory_open: {
        Args: { p_open: boolean; p_reason: string };
        Returns: boolean;
      };
      platform_set_pet_listing_hidden: {
        Args: { p_hidden: boolean; p_pet_id: string; p_reason: string };
        Returns: boolean;
      };
      platform_signup_report: {
        Args: { p_weeks?: number };
        Returns: {
          confirmed: number;
          jump: boolean;
          refused: number;
          signups: number;
          suspicious: number;
          unconfirmed: number;
          usual: number;
          week_start: string;
        }[];
      };
      platform_signup_totals: {
        Args: never;
        Returns: {
          measure: string;
          total: number;
          window_days: number;
        }[];
      };
      platform_signups: {
        Args: {
          p_days?: number;
          p_limit?: number;
          p_measure?: string;
          p_member_id?: string;
          p_offset?: number;
        };
        Returns: {
          arrived_as: string;
          city: string;
          claimed_count: number;
          email: string;
          email_confirmed: boolean;
          full_name: string;
          joined_at: string;
          last_active_at: string;
          member_id: string;
          opened_count: number;
          pet_count: number;
          postal_code: string;
          profile_completed: boolean;
          profile_missing: string[];
          review_reasons: string[];
          sign_up_method: string;
          total_count: number;
        }[];
      };
      platform_stop_adopter_email: {
        Args: { p_activation_id: string };
        Returns: boolean;
      };
      platform_support_case_history: {
        Args: { p_ticket_id: string };
        Returns: {
          author_name: string;
          body: string;
          created_at: string;
          details: Json;
          entry_id: string;
          from_member: boolean;
          is_internal: boolean;
          kind: string;
        }[];
      };
      platform_support_cases: {
        Args: {
          p_limit?: number;
          p_member_id?: string;
          p_offset?: number;
          p_query?: string;
          p_ticket_id?: string;
        };
        Returns: {
          business_name: string;
          category: string;
          created_at: string;
          description: string;
          handled_at: string;
          is_open: boolean;
          member_email: string;
          member_id: string;
          member_name: string;
          offer_title: string;
          opened_by_admin: boolean;
          organization_names: string[];
          outcome: string;
          personas: string[];
          pet_id: string;
          pet_name: string;
          reference_code: string;
          severity: string;
          status: string;
          subject: string;
          ticket_id: string;
          total_count: number;
          updated_at: string;
        }[];
      };
      platform_transactions: {
        Args: {
          p_from?: string;
          p_limit?: number;
          p_member_id?: string;
          p_offer_id?: string;
          p_offset?: number;
          p_organization_id?: string;
          p_pet_id?: string;
          p_state?: string;
          p_to?: string;
        };
        Returns: {
          business_name: string;
          can_reverse: boolean;
          claim_id: string;
          claimed_at: string;
          currency_code: string;
          expires_at: string;
          member_id: string;
          member_name: string;
          offer_id: string;
          offer_title: string;
          organization_id: string;
          paid_amount_minor: number;
          pet_id: string;
          pet_name: string;
          redeemed_at: string;
          redeemed_by_name: string;
          redemption_id: string;
          redemption_method: string;
          retail_amount_minor: number;
          reversal_reason: string;
          reversed_at: string;
          shelter_name: string;
          shelter_organization_id: string;
          state: string;
          tier_applied: string;
          total_count: number;
        }[];
      };
      platform_unconfirmed_signups: {
        Args: never;
        Returns: {
          kept: number;
          removable: number;
          waiting: number;
        }[];
      };
      platform_update_support_case: {
        Args: {
          p_category: string;
          p_note?: string;
          p_outcome?: string;
          p_severity: string;
          p_status: string;
          p_ticket_id: string;
        };
        Returns: {
          category: string;
          outcome: string;
          severity: string;
          status: string;
          ticket_id: string;
        }[];
      };
      preview_adoption_activation: {
        Args: { p_token: string };
        Returns: {
          adoption_date: string;
          availability: string;
          breed: string;
          expires_at: string;
          link_candidate_pet_ids: string[];
          pet_name: string;
          sex: string;
          shelter_name: string;
          species: string;
        }[];
      };
      preview_adoption_signup_code: {
        Args: { p_code: string };
        Returns: {
          adoption_date: string;
          availability: string;
          breed: string;
          expires_at: string;
          link_candidate_pet_ids: string[];
          pet_name: string;
          report_card: Json;
          sex: string;
          shelter_name: string;
          species: string;
        }[];
      };
      preview_offer_claim: {
        Args: { p_offer_id: string };
        Returns: {
          benefit: Json;
          certified_hold_until: string;
          claimable: boolean;
          limit_reached: string;
          offer_version_id: string;
          pet_id: string;
          reason: string;
          tier: string;
          transition_through: string;
        }[];
      };
      preview_structured_offer: {
        Args: { p_offer_version_id: string };
        Returns: {
          issues: string[];
          offer: Json;
          ready: boolean;
        }[];
      };
      provision_community_program: {
        Args: { p_slug: string };
        Returns: string;
      };
      public_adoptable_pet: {
        Args: { p_ref: string };
        Returns: {
          birth_year: number;
          breed: string;
          pet_name: string;
          photo_path: string;
          sex: string;
          shelter_name: string;
          species: string;
        }[];
      };
      public_city_offer_ids: {
        Args: { p_city: string; p_state: string };
        Returns: {
          offer_id: string;
        }[];
      };
      public_community_participants: {
        Args: { p_market_side?: string; p_program_id: string };
        Returns: {
          business_name: string;
          city: string;
          has_live_offers: boolean;
          has_public_profile: boolean;
          logo_path: string;
          organization_id: string;
          organization_type: string;
          participating_since: string;
          state_province: string;
        }[];
      };
      public_community_programs: {
        Args: { p_slug?: string };
        Returns: {
          city: string;
          name: string;
          operated_by: string;
          postal_codes: string[];
          program_id: string;
          slug: string;
          state_province: string;
          steward_credit: string;
          steward_has_public_profile: boolean;
          steward_organization_id: string;
          steward_since: string;
          summary: string;
        }[];
      };
      public_directory_listing: {
        Args: { p_listing_id: string };
        Returns: {
          category: string;
          city: string;
          display_name: string;
          is_participating: boolean;
          listing_id: string;
          listing_status: string;
          organization_id: string;
          organization_type_code: string;
          postal_code: string;
          public_email: string;
          public_phone: string;
          source_observed_at: string;
          source_reference: string;
          source_system: string;
          state_province: string;
          street_address_1: string;
          website_url: string;
        }[];
      };
      public_directory_listing_page: {
        Args: { p_listing_id: string };
        Returns: {
          content: Json;
          published_at: string;
        }[];
      };
      public_directory_listing_profile: {
        Args: { p_listing_id: string };
        Returns: {
          checked_at: string;
          item_kind: string;
          section_code: string;
          sort_order: number;
          source_url: string;
          text_value: string;
          url: string;
        }[];
      };
      public_directory_listings: {
        Args: {
          p_category?: string;
          p_city?: string;
          p_limit?: number;
          p_offset?: number;
          p_organization_types?: string[];
          p_postal_code?: string;
          p_query?: string;
        };
        Returns: {
          category: string;
          city: string;
          display_name: string;
          is_participating: boolean;
          listing_id: string;
          listing_status: string;
          organization_id: string;
          organization_type_code: string;
          postal_code: string;
          public_phone: string;
          rescue_count: number;
          shelter_count: number;
          state_province: string;
          total_count: number;
          website_url: string;
        }[];
      };
      public_giving_back_offer_ids: {
        Args: { p_offer_ids: string[] };
        Returns: {
          offer_id: string;
        }[];
      };
      public_offer_giveback: {
        Args: { p_offer_id: string };
        Returns: {
          amount_minor: number;
          currency_code: string;
          ends_on: string;
          giving_partner_name: string;
          monthly_cap_minor: number;
          partner_name: string;
          recipient_designation: string;
          recipient_listing_id: string;
          recipient_name: string;
          starts_on: string;
        }[];
      };
      public_partner_directory: {
        Args: {
          p_category?: string;
          p_city?: string;
          p_mode?: string;
          p_species?: string;
          p_state?: string;
        };
        Returns: {
          business_model: string;
          business_name: string;
          city: string;
          description: string;
          logo_path: string;
          organization_id: string;
          participation_state: string;
          state: string;
        }[];
      };
      public_partner_impact_summary: {
        Args: { p_organization_id: string };
        Returns: Json;
      };
      public_partner_profile: {
        Args: { p_organization_id: string };
        Returns: {
          about: string;
          booking_url: string;
          business_model: string;
          business_name: string;
          description: string;
          order_url: string;
          participation_state: string;
          public_email: string;
          public_phone: string;
          service_area: string;
          website_url: string;
        }[];
      };
      public_partner_profile_details: {
        Args: { p_organization_id: string };
        Returns: Json;
      };
      public_pet_directory: {
        Args: {
          p_city?: string;
          p_limit?: number;
          p_offset?: number;
          p_type?: string;
        };
        Returns: {
          adopt_code: string;
          adoptable: boolean;
          city: string;
          listing_id: string;
          pet_name: string;
          pet_type: string;
          photo_bucket: string;
          photo_path: string;
          place: string;
          total_count: number;
        }[];
      };
      public_pet_directory_cities: {
        Args: never;
        Returns: {
          city: string;
        }[];
      };
      public_sheltercard: {
        Args: { p_ref: string };
        Returns: {
          adopted: boolean;
          breed: string;
          certificate_code: string;
          issued_on: string;
          pet_name: string;
          shelter_name: string;
          species: string;
          status: string;
        }[];
      };
      public_structured_offers: {
        Args: {
          p_community_id?: string;
          p_event_id?: string;
          p_market_side?: string;
          p_organization_id?: string;
        };
        Returns: {
          applicability: string[];
          availability_limit: number;
          business_logo_path: string;
          business_name: string;
          certified_benefit: Json;
          destination_url: string;
          details: string;
          disclosure: string;
          ends_at: string;
          event_id: string;
          event_title: string;
          image_path: string;
          market_side: string;
          offer_id: string;
          offer_version_id: string;
          open_ended: boolean;
          organization_id: string;
          per_guardian_limit: number;
          per_pet_limit: number;
          published_at: string;
          redemption_instructions: string;
          remaining_quantity: number;
          reward_form: string;
          scope_group_name: string;
          scope_item_names: string[];
          scope_kind: string;
          standard_benefit: Json;
          starts_at: string;
          summary: string;
          terms: string;
          title: string;
          version_number: number;
        }[];
      };
      publish_directory_import: {
        Args: { p_import_job_id: string };
        Returns: Json;
      };
      publish_directory_listing_page: {
        Args: {
          p_confirmed: boolean;
          p_draft_updated_at: string;
          p_listing_id: string;
        };
        Returns: string;
      };
      publish_structured_offer: {
        Args: { p_expected_revision: number; p_offer_version_id: string };
        Returns: {
          offer_id: string;
          offer_version_id: string;
          published_at: string;
          version_number: number;
          version_status: string;
        }[];
      };
      purge_adoption_activations: {
        Args: never;
        Returns: {
          contact_cleared_count: number;
          expired_count: number;
          purged_count: number;
        }[];
      };
      record_adoption_activation: {
        Args: { p_activation: Json; p_shelter_organization_id: string };
        Returns: {
          activation_id: string;
          changed: boolean;
          status: string;
        }[];
      };
      record_adoption_verification_delivery: {
        Args: { p_delivered: boolean; p_request_id: string };
        Returns: undefined;
      };
      record_adoption_verification_expiry_notice: {
        Args: {
          p_delivered: boolean;
          p_error_code?: string;
          p_request_id: string;
        };
        Returns: undefined;
      };
      record_adoption_verification_reminder: {
        Args: { p_next_reminder_at?: string; p_request_id: string };
        Returns: number;
      };
      record_claim_pin_delivery: {
        Args: {
          p_error_code?: string;
          p_outcome: string;
          p_provider: string;
          p_provider_ref: string;
          p_verification_id: string;
        };
        Returns: {
          state: string;
        }[];
      };
      record_giveback_payment: {
        Args: { p_organization_id: string; p_payment: Json };
        Returns: string;
      };
      record_giveback_recipient: {
        Args: { p_recipient_id: string; p_terms: Json };
        Returns: string;
      };
      record_offer_open: { Args: { p_offer_id: string }; Returns: undefined };
      record_provider_check: {
        Args: {
          p_passed: boolean;
          p_requester_id: string;
          p_verification_id: string;
        };
        Returns: {
          attempts_left: number;
          organization_id: string;
          request_status: string;
          state: string;
        }[];
      };
      record_redemption_adjustment: {
        Args: {
          p_metadata?: Json;
          p_paid_amount_delta_minor?: number;
          p_reason?: string;
          p_redemption_id: string;
          p_retail_amount_delta_minor?: number;
        };
        Returns: number;
      };
      register_shelter_organization: {
        Args: {
          p_email?: string;
          p_instagram?: string;
          p_kind: string;
          p_name: string;
          p_phone?: string;
          p_website?: string;
        };
        Returns: {
          organization_id: string;
          public_name: string;
        }[];
      };
      reissue_claim_code: {
        Args: { p_claim_id: string };
        Returns: {
          benefit: Json;
          claim_id: string;
          expires_at: string;
          offer_ends_at: string;
          offer_open_ended: boolean;
          offer_version_id: string;
          pet_id: string;
          pet_name: string;
          pet_photo_path: string;
          redeem_code: string;
          tier_applied: string;
        }[];
      };
      release_directory_listing_page_hold: {
        Args: { p_listing_id: string };
        Returns: undefined;
      };
      remove_event: { Args: { p_event_id: string }; Returns: string };
      reorder_catalog_items: {
        Args: {
          p_item_group_id: string;
          p_item_ids: string[];
          p_market_side: string;
          p_organization_id: string;
        };
        Returns: {
          item_id: string;
          sort_order: number;
        }[];
      };
      reorder_pet_media: {
        Args: { p_media_ids: string[]; p_pet_id: string };
        Returns: undefined;
      };
      report_direct_offer: {
        Args: { p_delivery_id: string; p_note?: string; p_reason: string };
        Returns: string;
      };
      report_pet_death: {
        Args: { p_death_date: string; p_note?: string; p_pet_id: string };
        Returns: {
          changed: boolean;
          death_record_id: string;
          life_status: string;
          review_status: string;
          status_revision: number;
        }[];
      };
      request_adoption_verification: {
        Args: {
          p_approximate_adoption_date?: string;
          p_pet_id: string;
          p_pet_name_at_adoption?: string;
          p_shelter_contact_name?: string;
          p_shelter_email?: string;
          p_shelter_name: string;
          p_shelter_phone?: string;
          p_shelter_website_or_social?: string;
        };
        Returns: string;
      };
      request_claim_pin_resend: {
        Args: { p_verification_id: string };
        Returns: {
          resend_after: string;
          sends_left: number;
          state: string;
          verification_id: string;
        }[];
      };
      request_community_participation: {
        Args: {
          p_message?: string;
          p_organization_id: string;
          p_program_id: string;
        };
        Returns: {
          changed: boolean;
          relationship_id: string;
          status: string;
        }[];
      };
      respond_to_adoption_verification: {
        Args: {
          p_adoption_date?: string;
          p_confirmed: boolean;
          p_notes?: string;
          p_responder_name?: string;
          p_responder_role?: string;
          p_token: string;
        };
        Returns: string;
      };
      reverse_redemption: {
        Args: { p_reason: string; p_redemption_id: string };
        Returns: undefined;
      };
      review_adoption_evidence: {
        Args: {
          p_adoption_date?: string;
          p_decision: string;
          p_evidence_review_id: string;
          p_note?: string;
          p_shelter_organization_id?: string;
        };
        Returns: {
          adoption_record_id: string;
          changed: boolean;
          review_status: string;
        }[];
      };
      review_organization_claim: {
        Args: {
          p_decision: string;
          p_existing_organization_id?: string;
          p_note?: string;
          p_request_id: string;
          p_verification_method?: string;
        };
        Returns: {
          changed: boolean;
          organization_id: string;
          request_id: string;
          status: string;
        }[];
      };
      review_partner_contribution_evidence: {
        Args: { p_action: string; p_evidence_id: string; p_reason: string };
        Returns: number;
      };
      review_partner_good_standing: {
        Args: { p_organization_id: string; p_reason: string; p_state: string };
        Returns: number;
      };
      review_pet_death_report: {
        Args: {
          p_death_date?: string;
          p_death_record_id: string;
          p_decision: string;
          p_note?: string;
        };
        Returns: {
          changed: boolean;
          life_status: string;
          review_status: string;
          status_revision: number;
        }[];
      };
      review_private_rehome: {
        Args: { p_decision: string; p_move_id: string; p_note: string };
        Returns: {
          move_id: string;
          move_status: string;
        }[];
      };
      review_shelter_confirmation: {
        Args: {
          p_approve_contact?: string;
          p_decision: string;
          p_note?: string;
          p_review_id: string;
          p_shelter_organization_id?: string;
        };
        Returns: {
          adoption_record_id: string;
          approved_contact_id: string;
          changed: boolean;
          review_status: string;
        }[];
      };
      review_shelter_registration: {
        Args: { p_decision: string; p_organization_id: string };
        Returns: {
          organization_id: string;
          status: string;
          verified_at: string;
        }[];
      };
      revoke_guardianship_invitation: {
        Args: { p_invitation_id: string; p_reason?: string };
        Returns: {
          changed: boolean;
          invitation_status: string;
        }[];
      };
      revoke_pawsport_certificate: {
        Args: { p_certificate_id: string; p_reason: string };
        Returns: {
          changed: boolean;
          revoked_at: string;
          status: string;
        }[];
      };
      revoke_pet_adoption_record: {
        Args: { p_adoption_record_id: string; p_reason: string };
        Returns: {
          changed: boolean;
          record_status: string;
        }[];
      };
      revoke_shelter_contact: {
        Args: { p_contact_id: string; p_reason: string };
        Returns: {
          changed: boolean;
          status: string;
        }[];
      };
      save_business_address: {
        Args: {
          p_city: string;
          p_location_id?: string;
          p_organization_id: string;
          p_postal_code: string;
          p_state: string;
          p_street_address_1: string;
          p_street_address_2?: string;
        };
        Returns: {
          confirmed_at: string;
          location_id: string;
        }[];
      };
      save_directory_listing_page_draft: {
        Args: { p_content: Json; p_expected?: string; p_listing_id: string };
        Returns: string;
      };
      save_guardian_onboarding_pet: {
        Args: {
          p_adopted?: boolean;
          p_adoption_date?: string;
          p_adoption_name?: string;
          p_name: string;
          p_shelter_email?: string;
          p_shelter_name?: string;
          p_shelter_phone?: string;
          p_shelter_social?: string;
          p_species: string;
          p_submission_id: string;
        };
        Returns: string;
      };
      save_guardian_pet_preferences: {
        Args: { p_pet_id: string; p_preferences: Json };
        Returns: {
          updated_at: string;
        }[];
      };
      save_guardian_private_details: {
        Args: { p_details: Json };
        Returns: {
          updated_at: string;
        }[];
      };
      save_partner_profile: {
        Args: {
          p_expected_updated_at?: string;
          p_organization_id: string;
          p_profile: Json;
          p_publication?: string;
        };
        Returns: {
          profile_updated_at: string;
          publication_status: string;
        }[];
      };
      save_pet_directory_settings: {
        Args: { p_pet_id: string; p_settings: Json };
        Returns: {
          direct_offers: boolean;
          offer_email: boolean;
          show_in_directory: boolean;
        }[];
      };
      save_pet_health_item: {
        Args: { p_item: Json; p_kind: string; p_pet_id: string };
        Returns: {
          item_id: string;
        }[];
      };
      save_pet_profile_details: {
        Args: {
          p_details: Json;
          p_expected_revision?: number;
          p_pet_id: string;
        };
        Returns: {
          revision: number;
          updated_at: string;
        }[];
      };
      save_pet_visit: {
        Args: { p_pet_id: string; p_visit: Json };
        Returns: {
          visit_id: string;
        }[];
      };
      save_shelter_pet_report_card: {
        Args: { p_report_card: Json; p_shelter_pet_id: string };
        Returns: {
          changed: boolean;
          needs_recertify: boolean;
          report_card: Json;
          shelter_pet_id: string;
        }[];
      };
      save_structured_offer_draft: {
        Args: {
          p_draft: Json;
          p_expected_revision: number;
          p_offer_version_id: string;
        };
        Returns: {
          draft_revision: number;
          issues: string[];
        }[];
      };
      send_adoption_activation: {
        Args: { p_activation_id: string };
        Returns: {
          activation_id: string;
          changed: boolean;
          delivery_kind: string;
          status: string;
        }[];
      };
      send_direct_offer: {
        Args: {
          p_offer_id: string;
          p_organization_id: string;
          p_request_id: string;
          p_target: Json;
        };
        Returns: {
          fewer_than_five: boolean;
          reached: number;
          send_id: string;
        }[];
      };
      service_pet_directory_photos_due: {
        Args: { p_limit?: number };
        Returns: {
          listing_id: string;
          pet_id: string;
          source_path: string;
        }[];
      };
      service_set_pet_directory_photo: {
        Args: { p_pet_id: string; p_photo_path: string; p_source_path: string };
        Returns: string;
      };
      set_adoption_paperwork: {
        Args: { p_activation_id: string; p_path: string };
        Returns: {
          activation_id: string;
          changed: boolean;
          paperwork_path: string;
          previous_path: string;
        }[];
      };
      set_adoption_report_card: {
        Args: { p_activation_id: string; p_report_card: Json };
        Returns: {
          activation_id: string;
          changed: boolean;
          report_card: Json;
        }[];
      };
      set_business_statement_details: {
        Args: { p_details: Json; p_organization_id: string };
        Returns: undefined;
      };
      set_catalog_item_group_status: {
        Args: {
          p_action: string;
          p_group_id: string;
          p_reason?: string;
          p_remap_taxonomy?: boolean;
          p_taxonomy_category_id?: string;
        };
        Returns: {
          active_item_count: number;
          changed: boolean;
          group_revision: number;
          group_status: string;
        }[];
      };
      set_catalog_item_status: {
        Args: { p_action: string; p_item_id: string; p_reason?: string };
        Returns: {
          changed: boolean;
          item_revision: number;
          item_status: string;
        }[];
      };
      set_direct_offers_from: {
        Args: { p_allowed: boolean; p_organization_id: string };
        Returns: boolean;
      };
      set_directory_listing_profile: {
        Args: { p_items: Json; p_listing_id: string };
        Returns: number;
      };
      set_directory_listing_status: {
        Args: {
          p_listing_id: string;
          p_merged_into_listing_id?: string;
          p_reason: string;
          p_status: string;
        };
        Returns: {
          changed: boolean;
          listing_id: string;
          listing_status: string;
        }[];
      };
      set_offer_pledge: {
        Args: { p_offer_id: string; p_terms: Json };
        Returns: {
          commitment_id: string;
          pledge_status: string;
        }[];
      };
      set_organization_market_side: {
        Args: {
          p_action: string;
          p_market_side: string;
          p_organization_id: string;
          p_reason?: string;
        };
        Returns: {
          changed: boolean;
          result_revision: number;
          result_status: string;
        }[];
      };
      set_partner_contribution_commitment_state: {
        Args: { p_commitment_id: string; p_reason?: string; p_state: string };
        Returns: string;
      };
      set_partner_default_recipient: {
        Args: { p_organization_id: string; p_recipient_id: string };
        Returns: string;
      };
      set_partner_offer_image_path: {
        Args: { p_image_path: string; p_offer_id: string };
        Returns: undefined;
      };
      set_pet_directory_photo: {
        Args: {
          p_pet_id: string;
          p_photo_path: string;
          p_source_path?: string;
        };
        Returns: string;
      };
      set_pet_record_status: {
        Args: {
          p_action: string;
          p_expected_revision?: number;
          p_pet_id: string;
          p_reason?: string;
        };
        Returns: {
          changed: boolean;
          record_status: string;
          status_revision: number;
        }[];
      };
      set_primary_pet_media: { Args: { p_media_id: string }; Returns: string };
      set_shelter_pet_adoptable: {
        Args: { p_adoptable: boolean; p_shelter_pet_id: string };
        Returns: {
          adoptable: boolean;
          changed: boolean;
          shelter_pet_id: string;
        }[];
      };
      set_shelter_pet_photo: {
        Args: { p_photo_path: string; p_shelter_pet_id: string };
        Returns: {
          changed: boolean;
          needs_recertify: boolean;
          photo_path: string;
          previous_photo_path: string;
          shelter_pet_id: string;
        }[];
      };
      set_store_request_status: {
        Args: { p_request_id: string; p_status: string };
        Returns: {
          cancelled_by_requester_at: string | null;
          closed_at: string | null;
          contacted_at: string | null;
          created_at: string;
          currency: string;
          declined_at: string | null;
          fulfilled_at: string | null;
          id: string;
          notes: string | null;
          product_id: string;
          product_slug_snapshot: string;
          quantity: number;
          requested_size: string | null;
          requester_email: string;
          requester_id: string | null;
          requester_name: string;
          requester_phone: string | null;
          status: string;
          unit_price_minor: number;
          updated_at: string;
          variant_label: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "store_requests";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      set_structured_offer_status: {
        Args: { p_action: string; p_offer_id: string; p_reason?: string };
        Returns: {
          changed: boolean;
          offer_status: string;
        }[];
      };
      shelter_claim_code: {
        Args: { p_claim_id: string };
        Returns: {
          benefit: Json;
          claim_id: string;
          expires_at: string;
          offer_title: string;
          pet_name: string;
          redeem_code: string;
          shelter_pet_id: string;
          tier_applied: string;
        }[];
      };
      shelter_dashboard_counts: {
        Args: { p_shelter_organization_id: string };
        Returns: {
          bucket: string;
          item_count: number;
        }[];
      };
      shelter_dashboard_items: {
        Args: {
          p_bucket: string;
          p_limit?: number;
          p_offset?: number;
          p_shelter_organization_id: string;
        };
        Returns: {
          due_at: string;
          pet_name: string;
          shelter_pet_id: string;
          source_animal_id: string;
          species: string;
          total_count: number;
        }[];
      };
      shelter_dashboard_report: {
        Args: {
          p_from: string;
          p_shelter_organization_id: string;
          p_to: string;
        };
        Returns: {
          adoptions_completed: number;
          average_days_to_adoption: number;
          offers_used: number;
          pets_entered: number;
        }[];
      };
      shelter_dashboard_report_rows: {
        Args: {
          p_from: string;
          p_limit?: number;
          p_metric?: string;
          p_offset?: number;
          p_shelter_organization_id: string;
          p_to: string;
        };
        Returns: {
          days_to_adoption: number;
          metric: string;
          occurred_at: string;
          offer_title: string;
          pet_name: string;
          shelter_pet_id: string;
          source_animal_id: string;
          species: string;
          total_count: number;
        }[];
      };
      shelter_guardian_leads: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_organization_id: string;
        };
        Returns: {
          activation_id: string;
          adopter_email: string;
          adopter_name: string;
          invited_at: string;
          named_at: string;
          pet_name: string;
          species: string;
          stage: string;
          total_count: number;
        }[];
      };
      shelter_page_media_is_public: {
        Args: { p_name: string };
        Returns: boolean;
      };
      shelter_pet_fosters: {
        Args: { p_shelter_pet_id: string };
        Returns: {
          ended_on: string;
          ends_on: string;
          foster_id: string;
          foster_name: string;
          starts_on: string;
        }[];
      };
      shelter_start_pet_return: {
        Args: { p_reason: string; p_shelter_pet_id: string };
        Returns: {
          changed: boolean;
          move_id: string;
          move_status: string;
        }[];
      };
      start_pet_foster: {
        Args: {
          p_ends_on: string;
          p_foster_name: string;
          p_shelter_pet_id: string;
          p_starts_on: string;
        };
        Returns: {
          changed: boolean;
          foster_id: string;
        }[];
      };
      start_pet_move: {
        Args: {
          p_move_kind: string;
          p_new_guardian?: Json;
          p_pet_id: string;
          p_reason: string;
        };
        Returns: {
          changed: boolean;
          move_id: string;
          move_status: string;
        }[];
      };
      start_structured_offer_revision: {
        Args: { p_offer_id: string };
        Returns: {
          changed: boolean;
          draft_revision: number;
          offer_version_id: string;
          version_number: number;
        }[];
      };
      stop_adoption_invitation_email: {
        Args: { p_token: string };
        Returns: string;
      };
      structured_offer_change_events: {
        Args: { p_offer_id: string };
        Returns: {
          action: string;
          actor_kind: string;
          actor_name: string;
          details: Json;
          occurred_at: string;
          offer_version_id: string;
        }[];
      };
      structured_offer_history: {
        Args: { p_offer_id: string };
        Returns: {
          changed_fields: string[];
          created_at: string;
          created_by_kind: string;
          created_by_name: string;
          is_current: boolean;
          offer_version_id: string;
          published_at: string;
          status: string;
          terms: Json;
          version_number: number;
        }[];
      };
      submit_adoption_evidence: {
        Args: {
          p_claimed_adoption_date?: string;
          p_evidence_kind: string;
          p_evidence_path?: string;
          p_note?: string;
          p_pet_id: string;
          p_shelter_name: string;
        };
        Returns: {
          changed: boolean;
          evidence_review_id: string;
          review_status: string;
        }[];
      };
      submit_business_month_report: {
        Args: { p_month: string; p_organization_id: string };
        Returns: string;
      };
      submit_organization_claim: {
        Args: {
          p_listing_id: string;
          p_message?: string;
          p_role_title: string;
        };
        Returns: {
          changed: boolean;
          request_id: string;
        }[];
      };
      submit_partner_contribution_evidence: {
        Args: { p_evidence: Json; p_organization_id: string };
        Returns: string;
      };
      update_catalog_item: {
        Args: {
          p_display_name: string;
          p_expected_revision: number;
          p_item_group_id: string;
          p_item_id: string;
          p_kind: string;
          p_taxonomy_category_id: string;
        };
        Returns: {
          changed: boolean;
          item_id: string;
          item_revision: number;
          item_status: string;
        }[];
      };
      update_catalog_item_group: {
        Args: {
          p_expected_revision: number;
          p_group_id: string;
          p_name: string;
          p_sort_order: number;
          p_taxonomy_category_id: string;
        };
        Returns: {
          changed: boolean;
          group_id: string;
          group_revision: number;
        }[];
      };
      update_shelter_pet: {
        Args: { p_pet: Json; p_shelter_pet_id: string };
        Returns: {
          changed: boolean;
          needs_recertify: boolean;
          shelter_pet_id: string;
        }[];
      };
      upsert_deal_moment: {
        Args: {
          p_alt_text?: string;
          p_caption?: string;
          p_claim_id: string;
          p_storage_path: string;
        };
        Returns: {
          media_id: string;
          old_storage_bucket: string;
          old_storage_path: string;
        }[];
      };
      upsert_directory_listing: { Args: { p_listing: Json }; Returns: string };
      validate_redemption_code: {
        Args: { p_code: string };
        Returns: {
          applicability: string[];
          benefit: Json;
          business_name: string;
          certified_shelter_pet: boolean;
          claim_id: string;
          claimed_item_name: string;
          expires_at: string;
          offer_disclosure: string;
          offer_terms: string;
          offer_title: string;
          redemption_instructions: string;
          scope_group_name: string;
          scope_item_names: string[];
          scope_kind: string;
          status: string;
          tier_applied: string;
        }[];
      };
      verify_pawsport_certificate: {
        Args: { p_code: string };
        Returns: {
          certified: boolean;
          issued_on: string;
          revoked: boolean;
          shelter_name: string;
        }[];
      };
      withdraw_adoption_activation: {
        Args: { p_activation_id: string; p_reason: string };
        Returns: {
          activation_id: string;
          changed: boolean;
          status: string;
        }[];
      };
      withdraw_directory_listing_page: {
        Args: { p_listing_id: string };
        Returns: undefined;
      };
      withdraw_organization_claim: {
        Args: { p_request_id: string };
        Returns: {
          changed: boolean;
          request_id: string;
        }[];
      };
      withdraw_pet_death_report: {
        Args: { p_death_record_id: string; p_reason?: string };
        Returns: {
          changed: boolean;
          life_status: string;
          review_status: string;
          status_revision: number;
        }[];
      };
      withdraw_shelter_pet: {
        Args: { p_reason: string; p_shelter_pet_id: string };
        Returns: {
          pet_status: string;
          shelter_pet_id: string;
        }[];
      };
    };
    Enums: {
      organization_type:
        | "shelter"
        | "rescue"
        | "pet_business"
        | "rave_vendor"
        | "community_program";
      participant_type:
        "guardian" | "shelter" | "petbiz" | "rave_vendor" | "platform_admin";
      record_status:
        "draft" | "submitted" | "active" | "suspended" | "rejected" | "expired";
      verification_status:
        | "draft"
        | "submitted"
        | "delivery_pending"
        | "sent"
        | "viewed"
        | "confirmed"
        | "declined"
        | "more_information_requested"
        | "delivery_failed"
        | "expired"
        | "canceled";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      organization_type: [
        "shelter",
        "rescue",
        "pet_business",
        "rave_vendor",
        "community_program",
      ],
      participant_type: [
        "guardian",
        "shelter",
        "petbiz",
        "rave_vendor",
        "platform_admin",
      ],
      record_status: [
        "draft",
        "submitted",
        "active",
        "suspended",
        "rejected",
        "expired",
      ],
      verification_status: [
        "draft",
        "submitted",
        "delivery_pending",
        "sent",
        "viewed",
        "confirmed",
        "declined",
        "more_information_requested",
        "delivery_failed",
        "expired",
        "canceled",
      ],
    },
  },
} as const;
