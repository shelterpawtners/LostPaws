import { FormStep, FormSteps } from "./FormSteps";
import { FieldHelp } from "./FieldHelp";
import { ActionButton } from "./ActionButton";
import { useEffect, useRef, useState } from "react";
import { PartnerGivingPanel } from "./giving/PartnerGivingPanel";
import type { Session } from "@supabase/supabase-js";
import type { Database } from "../../supabase/types/database";
import { Link } from "react-router-dom";
import { businessCatalogPath } from "../lib/business-catalog";
import { supabase as db } from "../lib/supabase";
import {
  resolveDefaultOrgId,
  selectedOrgStorageKey,
} from "../lib/organization-selection";
import { LoadingState } from "./LoadingState";
import {
  isHttpUrl,
  partnerBusinessModels,
  partnerDayNames,
  partnerSocialPlatforms,
} from "../lib/partner-profile";
import "./partner-onboarding.css";

const publicationNames: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  unpublished: "Unpublished",
  suspended: "Suspended",
  removed: "Removed",
};

const publicationTone: Record<string, string> = {
  draft: "draft",
  published: "live",
  unpublished: "ended",
  suspended: "paused",
  removed: "paused",
};

type Org = { id: string; public_name: string; role: string };
type SavePartnerProfile =
  Database["public"]["Functions"]["save_partner_profile"];
type Hours = { opens_at: string; closes_at: string; is_closed: boolean };
type ProfileFields = {
  public_description: string | null;
  public_about: string | null;
  business_model: string;
  public_booking_url: string | null;
  public_order_url: string | null;
  public_service_area: string | null;
  species_served: string[];
  organization?: Record<string, string | null>;
  contacts?: Record<string, string | null>;
  categories?: string[];
  social_links: { platform: string; url: string; label: string | null }[];
  hours: {
    day_of_week: number;
    opens_at: string | null;
    closes_at: string | null;
    is_closed: boolean;
  }[];
};
type LoadedProfile = {
  id: string;
  revision: string | null;
  values: ProfileFields;
};
const textOrNull = (value: string | null | undefined) => value?.trim() || null;
function contactFields(
  primaryName: string,
  primaryEmail: string,
  primaryPhone: string,
  opsName: string,
  opsEmail: string,
  opsPhone: string,
) {
  return {
    primary_contact_name: textOrNull(primaryName),
    primary_contact_email: textOrNull(primaryEmail),
    primary_contact_phone: textOrNull(primaryPhone),
    operational_contact_name: textOrNull(opsName),
    operational_contact_email: textOrNull(opsEmail),
    operational_contact_phone: textOrNull(opsPhone),
  };
}
function socialFields(
  urls: Record<string, string>,
  labels: Record<string, string | null>,
) {
  return Object.entries(urls)
    .filter(([, url]) => url.trim())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([platform, url]) => ({
      platform,
      url: url.trim(),
      label: labels[platform] ?? null,
    }));
}
function hourFields(hours: Hours[]) {
  return hours.map((h, day_of_week) => ({
    day_of_week,
    is_closed: h.is_closed,
    opens_at: h.is_closed ? null : h.opens_at,
    closes_at: h.is_closed ? null : h.closes_at,
  }));
}
const profileSteps = [
  { id: "basics", label: "Required details" },
  { id: "hours", label: "Business hours" },
  { id: "additional", label: "Optional details" },
];

const blankHours = () =>
  partnerDayNames.map(() => ({
    opens_at: "09:00",
    closes_at: "17:00",
    is_closed: false,
  }));

const LOGO_BUCKET = "organization-assets";
const LOGO_MAX_BYTES = 5 * 1024 * 1024;
const LOGO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function PartnerProfileEditor({ session }: { session: Session | null }) {
  return <PartnerProfileForm key={session?.user.id} session={session} />;
}

function PartnerProfileForm({ session }: { session: Session | null }) {
  // Shared with OfferManager so a vendor with more than one organization
  // sees the same one selected on both /business and /partner/offers.
  const selectionKey = session ? selectedOrgStorageKey(session.user.id) : "";
  const userId = session?.user.id;
  const [orgs, setOrgs] = useState<Org[]>([]),
    [categories, setCategories] = useState<{ id: string; label: string }[]>([]),
    [id, setId] = useState(""),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState<LoadedProfile>();
  const [step, setStep] = useState("basics");
  const [hasPublicLocation, setHasPublicLocation] = useState(false);
  const [hoursEdited, setHoursEdited] = useState(false);
  const [publication, setPublication] = useState("draft");
  const [failure, setFailure] = useState("");
  const [stale, setStale] = useState(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [setupAttempt, setSetupAttempt] = useState(0);
  const [setupFailed, setSetupFailed] = useState(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const mutationInFlight = useRef(false);
  const [loadingSetup, setLoadingSetup] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [description, setDescription] = useState(""),
    [about, setAbout] = useState(""),
    [model, setModel] = useState("physical"),
    [website, setWebsite] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [booking, setBooking] = useState(""),
    [order, setOrder] = useState(""),
    [serviceArea, setServiceArea] = useState(""),
    [species, setSpecies] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]),
    [socials, setSocials] = useState<Record<string, string>>({}),
    [hours, setHours] = useState<Hours[]>(blankHours()),
    [locations, setLocations] = useState<string[]>([]);
  const [socialLabels, setSocialLabels] = useState<
    Record<string, string | null>
  >({});
  const [primaryName, setPrimaryName] = useState(""),
    [primaryEmail, setPrimaryEmail] = useState(""),
    [primaryPhone, setPrimaryPhone] = useState(""),
    [opsName, setOpsName] = useState(""),
    [opsEmail, setOpsEmail] = useState(""),
    [opsPhone, setOpsPhone] = useState("");
  const [logoPath, setLogoPath] = useState("");
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoStatus, setLogoStatus] = useState("");
  const logoInputRef = useRef<HTMLInputElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const activeRole = orgs.find((org) => org.id === id)?.role;
  const canManage =
    !!id &&
    (isPlatformAdmin ||
      activeRole === "owner" ||
      activeRole === "administrator");
  const canSave = canManage || activeRole === "publisher";
  const ready = !!id && loaded?.id === id && !loadingSetup && !loadingProfile;
  const canChangePublication =
    publication !== "suspended" && publication !== "removed";
  useEffect(() => {
    if (failure) feedbackRef.current?.focus();
  }, [failure]);
  useEffect(() => {
    if (!db || !userId) return;
    let cancelled = false;
    setLoadingSetup(true);
    setSetupFailed(false);
    setFailure("");
    void Promise.all([
      db
        .from("organization_memberships")
        .select("role, organizations(id,public_name)")
        .eq("user_id", userId)
        .eq("status", "active"),
      db
        .from("partner_categories")
        .select("id,label")
        .eq("is_active", true)
        .order("sort_order"),
      db
        .from("user_roles")
        .select("role_code")
        .eq("user_id", userId)
        .eq("role_code", "platform_admin")
        .is("revoked_at", null),
    ])
      .then(([m, c, roles]) => {
        if (cancelled) return;
        if (m.error || c.error || roles.error)
          throw new Error("Setup unavailable");
        const next = (m.data || [])
          .map(
            (r: any) => r.organizations && { ...r.organizations, role: r.role },
          )
          .filter(Boolean)
          .sort((a: Org, b: Org) => a.id.localeCompare(b.id)) as Org[];
        const storedOrgId = selectionKey
          ? localStorage.getItem(selectionKey)
          : null;
        const selectedOrgId = next.some((org) => org.id === storedOrgId)
          ? storedOrgId || ""
          : next[0]?.id || "";
        setOrgs(next);
        setId(selectedOrgId);
        setCategories((c.data || []) as any);
        setIsPlatformAdmin(!!roles.data?.length);
      })
      .catch(() => {
        if (cancelled) return;
        setSetupFailed(true);
        setFailure(
          "We couldn’t load your organizations. Try loading them again.",
        );
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingSetup(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectionKey, setupAttempt, userId]);
  useEffect(() => {
    if (!selectionKey || !id) return;
    localStorage.setItem(selectionKey, id);
  }, [id, selectionKey]);
  useEffect(() => {
    if (!db || !id) return;
    let cancelled = false;
    setLoadingProfile(true);
    setLoaded(undefined);
    setStep("basics");
    setHoursEdited(false);
    setStale(false);
    setFailure("");
    setStatus("");
    setLogoStatus("");
    const client = db;
    void (async () => {
      // Read the revision before section reads. A save during those reads must
      // make this snapshot stale, never authorize writing over the newer data.
      const p = await client
        .from("organization_partner_profiles")
        .select("*")
        .eq("organization_id", id)
        .maybeSingle();
      if (cancelled) return;
      if (p.error) throw p.error;
      const sections = await Promise.all([
        client
          .from("organizations")
          .select("website_url,public_email,public_phone,logo_path")
          .eq("id", id)
          .maybeSingle(),
        client
          .from("organization_categories")
          .select("category_id")
          .eq("organization_id", id),
        client
          .from("organization_social_links")
          .select("platform,url,label")
          .eq("organization_id", id),
        client
          .from("organization_business_hours")
          .select("*")
          .eq("organization_id", id),
        client
          .from("organization_locations")
          .select("city,state_province,location_type")
          .eq("organization_id", id),
        canManage
          ? client
              .from("organization_private_contacts")
              .select("*")
              .eq("organization_id", id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      const [o, c, s, h, l, contacts] = sections;
      if (cancelled) return;
      if (!o.data || sections.some((result) => result.error)) {
        throw new Error("Incomplete profile");
      }
      const profile: any = p.data || {},
        org: any = o.data || {},
        contact: any = contacts.data || {};
      setDescription(profile.public_description || "");
      setAbout(profile.public_about || "");
      setModel(profile.business_model || "physical");
      setPublication(profile.publication_status || "draft");
      setStatus(profile.publication_status || "Draft");
      setWebsite(org.website_url || "");
      setEmail(org.public_email || "");
      setPhone(org.public_phone || "");
      setLogoPath(org.logo_path || "");
      setBooking(profile.public_booking_url || "");
      setOrder(profile.public_order_url || "");
      setServiceArea(profile.public_service_area || "");
      setSpecies((profile.species_served || []).join(", "));
      setSelectedCategories((c.data || []).map((x: any) => x.category_id));
      const urls = Object.fromEntries(
        (s.data || []).map((x) => [x.platform, x.url]),
      );
      const labels = Object.fromEntries(
        (s.data || []).map((x) => [x.platform, x.label]),
      );
      setSocials(urls);
      setSocialLabels(labels);
      const next = blankHours();
      (h.data || []).forEach(
        (x: any) =>
          (next[x.day_of_week] = {
            opens_at: x.opens_at || "09:00",
            closes_at: x.closes_at || "17:00",
            is_closed: x.is_closed,
          }),
      );
      setHours(next);
      setHasPublicLocation(
        Boolean(
          l.data?.some(
            (location) =>
              location.city?.trim() || location.state_province?.trim(),
          ),
        ),
      );
      setLocations(
        (l.data || []).map((x: any) =>
          [x.city, x.state_province, x.location_type]
            .filter(Boolean)
            .join(", "),
        ),
      );
      setPrimaryName(contact.primary_contact_name || "");
      setPrimaryEmail(contact.primary_contact_email || "");
      setPrimaryPhone(contact.primary_contact_phone || "");
      setOpsName(contact.operational_contact_name || "");
      setOpsEmail(contact.operational_contact_email || "");
      setOpsPhone(contact.operational_contact_phone || "");
      const values: ProfileFields = {
        public_description: textOrNull(profile.public_description),
        public_about: textOrNull(profile.public_about),
        business_model: profile.business_model || "physical",
        public_booking_url: textOrNull(profile.public_booking_url),
        public_order_url: textOrNull(profile.public_order_url),
        public_service_area: textOrNull(profile.public_service_area),
        species_served: (profile.species_served || [])
          .map((x: string) => x.trim())
          .filter(Boolean),
        social_links: socialFields(urls, labels),
        hours: (h.data ?? [])
          .map(({ day_of_week, is_closed, opens_at, closes_at }) => ({
            day_of_week,
            is_closed,
            opens_at,
            closes_at,
          }))
          .sort((a, b) => a.day_of_week - b.day_of_week),
      };
      if (canManage) {
        values.organization = {
          website_url: textOrNull(org.website_url),
          public_email: textOrNull(org.public_email),
          public_phone: textOrNull(org.public_phone),
        };
        values.contacts = contactFields(
          contact.primary_contact_name,
          contact.primary_contact_email,
          contact.primary_contact_phone,
          contact.operational_contact_name,
          contact.operational_contact_email,
          contact.operational_contact_phone,
        );
        values.categories = (c.data || []).map((row) => row.category_id).sort();
      }
      setLoaded({ id, revision: p.data?.updated_at ?? null, values });
    })()
      .catch(() => {
        if (cancelled) return;
        setFailure(
          "We couldn’t load a complete profile. Reload it before making changes.",
        );
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingProfile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canManage, id, profileAttempt]);
  const toggle = (categoryId: string) =>
    setSelectedCategories((v) =>
      v.includes(categoryId)
        ? v.filter((x) => x !== categoryId)
        : [...v, categoryId],
    );
  async function uploadLogo(file: File | undefined) {
    if (!file || !db || !canManage || !ready || mutationInFlight.current)
      return;
    const ext = LOGO_TYPES[file.type];
    if (!ext) {
      setLogoStatus("Only JPEG, PNG, or WEBP images are allowed.");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setLogoStatus("Image must be 5MB or smaller.");
      return;
    }
    setLogoUploading(true);
    mutationInFlight.current = true;
    setLogoStatus("Uploading…");
    const path = `${id}/logo-${Date.now()}.${ext}`;
    try {
      const { error } = await db.storage
        .from(LOGO_BUCKET)
        .upload(path, file, { contentType: file.type });
      if (error) {
        setLogoStatus(`Could not upload that photo. ${error.message}`);
        return;
      }
      const { error: attachError } = await db
        .from("organizations")
        .update({ logo_path: path })
        .eq("id", id);
      if (attachError) {
        setLogoStatus(
          `Photo uploaded, but it could not be attached. ${attachError.message}`,
        );
        return;
      }
      setLogoPath(path);
      setLogoStatus("Logo uploaded.");
      if (logoInputRef.current) logoInputRef.current.value = "";
    } catch {
      setLogoStatus("We couldn’t confirm the logo upload. Try again.");
    } finally {
      mutationInFlight.current = false;
      setLogoUploading(false);
    }
  }
  const missing = [
    !orgs.find((org) => org.id === id)?.public_name.trim() &&
      "A public business name",
    !description.trim() && "A public description",
    ![website, email, phone, booking, order, ...Object.values(socials)].some(
      (value) => value.trim(),
    ) &&
      "A public contact method such as an email, website, booking or social link",
    !hasPublicLocation &&
      !["online", "national", "mobile", "service_area"].includes(model) &&
      "A saved city or state, or an online, national, mobile or service-area business model",
  ].filter((item): item is string => Boolean(item));

  async function save(action: "publish" | "unpublish" | null = null) {
    if (
      !db ||
      !canSave ||
      !ready ||
      !loaded ||
      stale ||
      (action === "publish" && missing.length > 0) ||
      mutationInFlight.current
    )
      return;
    if ((publication === "suspended" || publication === "removed") && action)
      return;
    if (
      action === "unpublish" &&
      !window.confirm(
        "Unpublish your business profile? Guardians won't be able to find it in the directory until you publish it again.",
      )
    )
      return;

    const values: ProfileFields = {
      public_description: textOrNull(description),
      public_about: textOrNull(about),
      business_model: model,
      public_booking_url: textOrNull(booking),
      public_order_url: textOrNull(order),
      public_service_area: textOrNull(serviceArea),
      species_served: species
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      social_links: socialFields(socials, socialLabels),
      hours:
        step === "hours" || hoursEdited
          ? hourFields(hours)
          : loaded.values.hours,
    };
    if (canManage) {
      values.organization = {
        website_url: textOrNull(website),
        public_email: textOrNull(email),
        public_phone: textOrNull(phone),
      };
      values.contacts = contactFields(
        primaryName,
        primaryEmail,
        primaryPhone,
        opsName,
        opsEmail,
        opsPhone,
      );
      values.categories = [...selectedCategories].sort();
    }
    const changes = Object.fromEntries(
      (Object.keys(values) as (keyof ProfileFields)[])
        .filter(
          (key) =>
            JSON.stringify(values[key]) !== JSON.stringify(loaded.values[key]),
        )
        .map((key) => [key, values[key]]),
    );
    if (
      changes.social_links &&
      values.social_links.some(({ url }) => !isHttpUrl(url))
    ) {
      setStatus("");
      setFailure("Social links must be complete http:// or https:// URLs.");
      return;
    }
    if (!action && !Object.keys(changes).length && loaded.revision !== null) {
      setFailure("");
      setStatus("No changes to save.");
      return;
    }

    mutationInFlight.current = true;
    setSaving(true);
    setFailure("");
    setStatus("Saving…");
    try {
      const args = {
        p_organization_id: id,
        p_profile: changes,
        p_expected_updated_at: loaded.revision ?? undefined,
        p_publication: action ?? undefined,
      } satisfies SavePartnerProfile["Args"];
      const { data, error } = await db
        .rpc("save_partner_profile", args)
        .single<SavePartnerProfile["Returns"][number]>();
      if (error || !data?.profile_updated_at) {
        setStatus("");
        if (
          error?.code === "40001" ||
          (loaded.revision === null &&
            error?.code === "22023" &&
            error.message ===
              "A save of an existing profile states the revision it read")
        ) {
          setStale(true);
          setFailure(
            "This profile changed since you opened it. Your edits are still here. Copy anything you want to keep, then reload the saved profile before trying again.",
          );
        } else if (error?.code === "42501") {
          setFailure(
            "Your role or the profile’s moderation status does not allow this action. Your edits are still here.",
          );
        } else if (error?.code === "PGRST202" || error?.code === "42883") {
          setFailure(
            "Profile saving is unavailable in this environment. Your edits are still here.",
          );
        } else if (error?.code === "22023" || error?.code === "23514") {
          setFailure(error.message);
        } else {
          setFailure(
            "We couldn’t confirm the profile save. Your edits are still here. Try again.",
          );
        }
        return;
      }
      setLoaded({ id, revision: data.profile_updated_at, values });
      if (changes.hours) setHoursEdited(false);
      setPublication(data.publication_status);
      if (action === "publish")
        setStatus("Published. Your listing is now visible in the directory.");
      else if (action === "unpublish")
        setStatus("Unpublished. Your profile is no longer publicly listed.");
      else if (data.publication_status === "published")
        setStatus("Saved. Your profile remains published.");
      else if (["suspended", "removed"].includes(data.publication_status))
        setStatus("Saved. Your profile’s moderation status is unchanged.");
      else setStatus("Saved as a private draft.");
    } catch {
      setStatus("");
      setFailure(
        "We couldn’t confirm the profile save. Your edits are still here. Try again.",
      );
    } finally {
      mutationInFlight.current = false;
      setSaving(false);
    }
  }
  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    type = "text",
    disabled = false,
  ) => (
    <label key={label}>
      {label}
      <input
        type={type}
        disabled={disabled}
        value={value}
        inputMode={
          type === "tel" ? "tel" : type === "email" ? "email" : undefined
        }
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  // One primary action: Publish once the profile can be published,
  // otherwise saving the draft or the live changes.
  const publishReady =
    canChangePublication &&
    !missing.length &&
    (publication === "draft" || publication === "unpublished");
  const logoUrl =
    logoPath && db
      ? db.storage.from(LOGO_BUCKET).getPublicUrl(logoPath).data.publicUrl
      : "";
  return (
    <section className="section shell formPage partnerProfilePage">
      <span className="eyebrow">Partner profile</span>
      <h1>Make your business easy to understand.</h1>
      <p className="lead">
        Your public profile helps guardians find you. Internal contacts stay
        private and are never shown in the directory.
      </p>
      {ready && (
        <p>
          <Link className="textButton" to={businessCatalogPath}>
            Manage market sides and catalog
          </Link>
        </p>
      )}
      <div className="panel">
        <div className="partnerProfileHeader">
          <label>
            Organization
            <select
              value={id}
              disabled={saving || logoUploading || loadingSetup}
              onChange={(e) => setId(e.target.value)}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.public_name}
                </option>
              ))}
            </select>
          </label>
          {ready && (
            <span
              className="partnerProfileStatus"
              data-tone={publicationTone[publication] ?? "draft"}
            >
              <span className="partnerProfileStatusLabel">
                Profile status:{" "}
              </span>
              {publicationNames[publication] ?? publication}
            </span>
          )}
        </div>
        {loadingProfile && (
          <LoadingState>Loading saved profile details…</LoadingState>
        )}
        {ready && !canSave && (
          <p className="notice">
            Your role can view this profile. Ask an organization owner or
            administrator to make changes.
          </p>
        )}
        <fieldset disabled={saving || logoUploading || !ready || !canSave}>
          <FormSteps
            label="Partner profile steps"
            steps={profileSteps}
            current={step}
            onChange={setStep}
            disabled={saving || logoUploading}
          />
          <FormStep id="basics" current={step} title="Required details">
            <div className="fields">
              <label>
                Public description
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <div>
                {field(
                  "Public website",
                  website,
                  setWebsite,
                  "url",
                  !canManage,
                )}
                <FieldHelp field="public business contact">
                  Customers can see the contact details you add here on your
                  published profile.
                </FieldHelp>
              </div>
              {field("Public email", email, setEmail, "email", !canManage)}
              {field("Public phone", phone, setPhone, "tel", !canManage)}
              <label>
                How customers are served
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                >
                  {partnerBusinessModels.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <h2>Locations and service context</h2>
            <p>
              {locations.length
                ? locations.join(" · ")
                : "No saved locations. An online, national, mobile, or service-area model can publish without a street address."}
            </p>
          </FormStep>
          <FormStep id="hours" current={step} title="Business hours">
            <p>
              Days start open from 9:00 AM to 5:00 PM. Set your hours and select
              Closed for any day you are unavailable.
            </p>
            <FieldHelp field="business hours">
              Saving from this step stores the hours shown here.
            </FieldHelp>
            <div className="fields" onChange={() => setHoursEdited(true)}>
              {partnerDayNames.map((day, i) => (
                <fieldset key={day}>
                  <legend>{day}</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={hours[i].is_closed}
                      onChange={(e) =>
                        setHours((all) =>
                          all.map((h, n) =>
                            n === i ? { ...h, is_closed: e.target.checked } : h,
                          ),
                        )
                      }
                    />
                    Closed
                  </label>
                  {!hours[i].is_closed && (
                    <>
                      <input
                        aria-label={`${day} opening time`}
                        type="time"
                        value={hours[i].opens_at.slice(0, 5)}
                        onChange={(e) =>
                          setHours((all) =>
                            all.map((h, n) =>
                              n === i ? { ...h, opens_at: e.target.value } : h,
                            ),
                          )
                        }
                      />
                      <input
                        aria-label={`${day} closing time`}
                        type="time"
                        value={hours[i].closes_at.slice(0, 5)}
                        onChange={(e) =>
                          setHours((all) =>
                            all.map((h, n) =>
                              n === i ? { ...h, closes_at: e.target.value } : h,
                            ),
                          )
                        }
                      />
                    </>
                  )}
                </fieldset>
              ))}
            </div>
          </FormStep>
          <FormStep id="additional" current={step} title="Optional details">
            <div className="partnerProfileLogo">
              {logoUrl && (
                <img
                  className="partnerProfileLogoPreview"
                  src={logoUrl}
                  alt=""
                />
              )}
              <label className="partnerProfileLogoField">
                Business logo
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={!canManage}
                  onChange={(e) => void uploadLogo(e.target.files?.[0])}
                />
              </label>
            </div>
            {logoStatus && (
              <p role="status" aria-live="polite">
                {logoStatus}
              </p>
            )}

            <details className="offerOptionalDetails">
              <summary>More about your business</summary>
              <div className="fields">
                <label>
                  About your business
                  <textarea
                    value={about}
                    onChange={(e) => setAbout(e.target.value)}
                  />
                </label>
                {field("Booking URL", booking, setBooking, "url")}
                {field("Order or ecommerce URL", order, setOrder, "url")}
                {field("Service area", serviceArea, setServiceArea)}
                {field("Species served (comma separated)", species, setSpecies)}
              </div>
            </details>
            {canManage && (
              <details className="offerOptionalDetails">
                <summary>Categories</summary>
                <div className="relationshipOptions">
                  {categories.map((c) => (
                    <label key={c.id}>
                      <input
                        type="checkbox"
                        checked={selectedCategories.includes(c.id)}
                        onChange={() => toggle(c.id)}
                      />
                      {c.label}
                    </label>
                  ))}
                </div>
              </details>
            )}
            <details className="offerOptionalDetails">
              <summary>Social links</summary>
              <div className="fields">
                {partnerSocialPlatforms.map((platform) =>
                  field(
                    `${platform} URL`,
                    socials[platform] || "",
                    (url) => setSocials((all) => ({ ...all, [platform]: url })),
                    "url",
                  ),
                )}
              </div>
            </details>

            {canManage && (
              <details className="offerOptionalDetails">
                <summary>Private contacts</summary>
                <p className="lead">
                  Only organization owners and administrators can access these
                  contacts.
                </p>
                <div className="fields">
                  {field("Primary contact name", primaryName, setPrimaryName)}
                  {field(
                    "Primary contact email",
                    primaryEmail,
                    setPrimaryEmail,
                    "email",
                  )}
                  {field(
                    "Primary contact phone",
                    primaryPhone,
                    setPrimaryPhone,
                    "tel",
                  )}
                  {field(
                    "Operational/redemption contact name",
                    opsName,
                    setOpsName,
                  )}
                  {field(
                    "Operational/redemption email",
                    opsEmail,
                    setOpsEmail,
                    "email",
                  )}
                  {field(
                    "Operational/redemption phone",
                    opsPhone,
                    setOpsPhone,
                    "tel",
                  )}
                </div>
              </details>
            )}
          </FormStep>
          {ready && missing.length > 0 && (
            <div className="notice" id="partner-profile-missing">
              <p>Required to publish</p>
              <ul>
                {missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {!canChangePublication && ready && (
            <p className="notice">
              This profile is {publication}. You can save edits, and its
              moderation status will stay in place.
            </p>
          )}
          <div className="partnerOnboardingSticky actions">
            <ActionButton
              variant={publishReady ? "neutral" : "save"}
              className="btn quiet"
              disabled={stale}
              onClick={() => void save()}
            >
              {publication === "draft" || publication === "unpublished"
                ? "Save draft"
                : "Save changes"}
            </ActionButton>
            <ActionButton
              variant="publish"
              className="btn"
              disabled={stale || !canChangePublication || missing.length > 0}
              aria-describedby={
                missing.length ? "partner-profile-missing" : undefined
              }
              onClick={() => void save("publish")}
            >
              Publish profile
            </ActionButton>
            <button
              className="textButton partnerProfileUnpublish"
              disabled={stale || !canChangePublication}
              onClick={() => void save("unpublish")}
            >
              Unpublish profile
            </button>
          </div>
        </fieldset>
        <p
          ref={feedbackRef}
          role={failure ? "alert" : "status"}
          tabIndex={failure ? -1 : undefined}
          data-testid="partner-profile-save-status"
        >
          {failure || status}
        </p>
        {setupFailed && (
          <button
            className="btn quiet"
            onClick={() => setSetupAttempt((count) => count + 1)}
          >
            Reload organizations
          </button>
        )}
        {!setupFailed && id && failure && (!ready || stale) && (
          <button
            className="btn quiet"
            disabled={loadingProfile}
            onClick={() => {
              if (
                !stale ||
                window.confirm(
                  "Reload the saved profile and discard the unsaved edits shown here?",
                )
              ) {
                setProfileAttempt((count) => count + 1);
              }
            }}
          >
            Reload saved profile
          </button>
        )}
      </div>
      {id && <PartnerGivingPanel organizationId={id} />}
    </section>
  );
}
