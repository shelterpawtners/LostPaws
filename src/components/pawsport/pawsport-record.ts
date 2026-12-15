/**
 * pet profile P3 (issue 558): turns the `pawsport_view` jsonb into the page model the
 * book renders. Blank values stay undefined so every field can hide itself.
 * Contract: docs/data/PAWSPORT-P1.md (P1 and P1c).
 */
import { benefitDescription } from "../../lib/offer-benefits";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
const arr = (v: unknown): Json[] =>
  Array.isArray(v) ? (v as unknown[]).map(obj) : [];
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;
const bool = (v: unknown): boolean | undefined =>
  typeof v === "boolean" ? v : undefined;

export type Edition = "standard" | "certified";
export type DueItem = {
  name: string;
  due: string;
  dueSoon: boolean;
  overdue: boolean;
};
export type OfferStampData = {
  claimCode: string;
  business: string;
  benefit: string;
  claimed: string;
  expires?: string;
  redeemed?: string;
  state: string;
  exclusive: boolean;
  shape: "rect" | "oval" | "oct";
  tilt: number;
};
export type EventStampData = {
  eventId: string;
  title: string;
  when: string;
  where?: string;
  host?: string;
  state: "going" | "past";
  responded?: string;
  tilt: number;
};
export type JourneyStep = {
  date?: string;
  title: string;
  source?: string;
  kind: "shelter" | "verified" | "guardian";
};
export type PetRecord = {
  petId: string;
  edition: Edition;
  passportNo?: string;
  issued?: string;
  identity: {
    name: string;
    species?: string;
    breed?: string;
    sex?: string;
    born?: string;
    weight?: string;
    coat?: string;
    eyes?: string;
    microchip?: string;
    photoPath?: string;
  };
  health: {
    lastVisit?: string;
    practice?: string;
    due: DueItem[];
    allergies: string[];
    medications: string[];
    conditions: string[];
  };
  home: { area?: string; emergencyOnFile: boolean };
  care: {
    goodWith: { dogs?: boolean; cats?: boolean; children?: boolean };
    tricks?: string;
    feeding?: string;
    exercise?: string;
    houseTrained?: boolean;
    crateTrained?: boolean;
    fears?: string;
    notes?: string;
  };
  guardian?: {
    role: string;
    since?: string;
    coGuardians: number;
    contactBy: string;
    sharing: string;
    interests?: string;
    eventInvites: string;
    ifRehomed?: string;
  };
  certification?: {
    code: string;
    issued: string;
    shelter?: string;
    revoked: boolean;
    /** The readable QR No. printed beside the QR (owner, issue 558). */
    qrNo?: string;
  };
  journey: JourneyStep[];
  offers: OfferStampData[];
  offerTally: { claimed: number; redeemed: number; open: number };
  events: EventStampData[];
};

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const STAMP = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const EVENT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** A calendar date (yyyy-mm-dd) as "8 Nov 2026"; never shifted by time zone. */
export function formatDate(v: unknown): string | undefined {
  const s = str(v);
  if (!s) return undefined;
  const d = new Date(s.length === 10 ? s + "T00:00:00Z" : s);
  if (Number.isNaN(d.getTime())) return undefined;
  return (s.length === 10 ? DATE : STAMP).format(d);
}
function formatWhen(v: unknown) {
  const s = str(v);
  const d = s ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? EVENT.format(d) : undefined;
}
const sentence = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

function hash(s: string) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

const SEX: Record<string, string> = { female: "Female", male: "Male" };
const ALTERED: Record<string, string> = {
  spayed: "spayed",
  neutered: "neutered",
  unaltered: "not spayed or neutered",
};
const CONTACT: Record<string, string> = {
  platform_messages: "ShelterPawtners messages",
  email: "Email",
  phone: "Phone",
  none: "Do not contact",
};
const SHARING: Record<string, string> = {
  private: "Private",
  ask_me_first: "Ask me first",
};
const INVITES: Record<string, string> = {
  off: "Off",
  nearby: "Nearby events",
  any: "Any event",
};
const JOURNEY: Record<string, string> = {
  intake: "Arrived at the shelter",
  stray_intake: "Found as a stray",
  owner_relinquishment: "Surrendered to the shelter",
  transfer_in: "Transferred in",
  transfer_out: "Transferred out",
  adoption: "Adopted",
  return_to_owner: "Returned home",
  adoption_verified: "Adoption confirmed by the shelter",
  adoption_revoked: "Adoption confirmation withdrawn",
  guardianship_started: "Guardian joined",
  guardianship_ended: "Guardian left",
  invitation_accepted: "Co-Guardian joined",
};
// Guardian events that are admin or invitation noise on a pet's story page.
const JOURNEY_HIDDEN = new Set([
  "invitation_created",
  "invitation_declined",
  "invitation_revoked",
  "record_status_changed",
]);

function weight(minor: unknown, unit: unknown) {
  if (typeof minor !== "number" || minor <= 0) return undefined;
  const u = str(unit) ?? "lb";
  return `${(minor / 10).toLocaleString("en-US")} ${u}`;
}

/**
 * The readable QR No.: SH, the pet's first two letters, then the pet profile
 * number's digits (SHBI0001847). A label only: the QR itself carries the
 * hard-to-guess certificate code, so this number cannot be used to look a
 * certificate up. It follows the pet's current name.
 */
export function qrNumber(name?: string, passportNo?: string) {
  const digits = passportNo?.replace(/\D/g, "");
  if (!digits) return undefined;
  const letters = (name ?? "")
    .normalize("NFD")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase()
    .slice(0, 2)
    .padEnd(2, "X");
  return `SH${letters}${digits}`;
}

export function toPetRecord(petId: string, raw: unknown): PetRecord {
  const v = obj(raw);
  const id = obj(v.identity);
  const loc = obj(v.location);
  const care = obj(v.care);
  const g = v.guardian ? obj(v.guardian) : undefined;
  const prefs = obj(g?.preferences);
  const cert = v.certification ? obj(v.certification) : undefined;
  const health = obj(v.health);
  const visits = arr(obj(v.visit_log).visits);
  const offers = obj(v.offers);
  const chip = id.microchip ? obj(id.microchip) : undefined;

  const sex = [
    SEX[str(id.sex) ?? ""],
    ALTERED[str(id.altered_status) ?? ""],
  ].filter(Boolean);
  const born =
    formatDate(id.birth_date) ??
    (str(id.approximate_birth_date)
      ? `About ${formatDate(id.approximate_birth_date)}`
      : undefined);
  const area = [str(loc.city), str(loc.state_province)]
    .filter(Boolean)
    .join(", ");
  const zip = str(loc.postal_code);

  const claims = arr(offers.claims);
  const record: PetRecord = {
    petId,
    edition: v.edition === "certified" ? "certified" : "standard",
    passportNo: str(v.pawsport_number),
    issued: formatDate(v.issued_on),
    identity: {
      name: str(id.name) ?? "Your pet",
      species: str(id.species) ? sentence(str(id.species)!) : undefined,
      breed: str(id.breed),
      sex: sex.length ? sentence(sex.join(", ")) : undefined,
      born,
      weight: weight(id.weight_minor, id.weight_unit),
      coat: str(id.coat),
      eyes: str(id.eye_colour),
      microchip:
        chip && str(chip.last4) ? `•••• ${str(chip.last4)}` : undefined,
      photoPath: str(id.photo_path),
    },
    health: {
      lastVisit: formatDate(visits[0]?.visit_on),
      practice: str(visits[0]?.practice_name),
      due: arr(obj(v.visit_log).due_next).map((d) => ({
        name: sentence(str(d.name) ?? "Care"),
        due: formatDate(d.due_on) ?? "",
        dueSoon: d.due_soon === true,
        overdue: d.overdue === true,
      })),
      allergies: arr(health.allergies).map((a) =>
        [str(a.allergen), str(a.reaction)].filter(Boolean).join(": "),
      ),
      medications: arr(health.medications)
        .filter((m) => m.current !== false)
        .map((m) =>
          [str(m.name), str(m.dose), str(m.frequency)]
            .filter(Boolean)
            .join(", "),
        ),
      conditions: arr(health.conditions).map(
        (c) =>
          `${str(c.name)}${c.status && c.status !== "active" ? ` (${String(c.status)})` : ""}`,
      ),
    },
    home: {
      area: area || zip ? [area, zip].filter(Boolean).join(" ") : undefined,
      emergencyOnFile: g?.emergency_contact_on_file === true,
    },
    care: {
      goodWith: {
        dogs: bool(care.good_with_dogs),
        cats: bool(care.good_with_cats),
        children: bool(care.good_with_children),
      },
      tricks: str(care.tricks),
      feeding: str(care.feeding),
      exercise: str(care.exercise),
      houseTrained: bool(care.house_trained),
      crateTrained: bool(care.crate_trained),
      fears: str(care.fears_triggers),
      notes: str(care.sitter_notes),
    },
    guardian: g
      ? {
          role: g.relationship === "co_guardian" ? "Co-Guardian" : "Guardian",
          since: formatDate(g.since),
          coGuardians: Number(g.co_guardian_count) || 0,
          contactBy:
            CONTACT[str(prefs.contact_method) ?? ""] ??
            CONTACT.platform_messages,
          sharing:
            SHARING[str(prefs.sharing_preference) ?? ""] ?? SHARING.private,
          interests: Array.isArray(prefs.offer_interests)
            ? (prefs.offer_interests as unknown[])
                .filter((x): x is string => typeof x === "string")
                .map(sentence)
                .join(", ") || undefined
            : undefined,
          eventInvites: INVITES[str(prefs.event_invites) ?? ""] ?? INVITES.off,
          ifRehomed: str(prefs.rehoming_wish),
        }
      : undefined,
    certification:
      cert && str(cert.code)
        ? {
            code: str(cert.code)!,
            issued: formatDate(cert.issued_at) ?? "",
            shelter: str(cert.shelter_name),
            revoked: cert.status === "revoked",
            qrNo: qrNumber(str(id.name), str(v.pawsport_number)),
          }
        : undefined,
    journey: arr(v.journey)
      .filter((j) => !JOURNEY_HIDDEN.has(str(j.type) ?? ""))
      .map((j) => ({
        date: formatDate(j.at),
        title: JOURNEY[str(j.type) ?? ""] ?? sentence(str(j.type) ?? "Update"),
        source: str(j.source),
        kind:
          j.kind === "verified"
            ? "verified"
            : j.kind === "shelter"
              ? "shelter"
              : "guardian",
      })),
    offers: claims
      .filter((c) => str(c.claim_code))
      .map((c) => {
        const code = str(c.claim_code)!;
        const h = hash(code);
        const state = str(c.display_state) ?? "claimed";
        return {
          claimCode: code,
          business: str(c.business_name) ?? "Participating business",
          benefit:
            benefitDescription(c.benefit) ?? str(c.offer_title) ?? "Offer",
          claimed: formatDate(c.claimed_at) ?? "",
          expires:
            state === "redeemed" ? undefined : formatDate(c.available_until),
          redeemed: formatDate(c.redeemed_at),
          state,
          exclusive: c.tier_applied === "certified",
          shape: (["rect", "oval", "oct"] as const)[h % 3],
          tilt: (h % 7) - 3,
        };
      }),
    offerTally: { claimed: 0, redeemed: 0, open: 0 },
    events: arr(v.events)
      .filter((e) => e.attendance === "attending" && str(e.event_id))
      .map((e) => {
        const ended = str(e.ends_at) ?? str(e.starts_at);
        const past = ended ? new Date(ended).getTime() < Date.now() : false;
        return {
          eventId: str(e.event_id)!,
          title: str(e.title) ?? "Event",
          when: formatWhen(e.starts_at) ?? "",
          where: e.is_online === true ? "Online" : str(e.service_area),
          host: str(e.host),
          state: past ? "past" : "going",
          responded: formatDate(e.responded_at),
          tilt: (hash(str(e.event_id)!) % 5) - 2,
        } satisfies EventStampData;
      }),
  };
  record.offerTally = {
    claimed: record.offers.length,
    redeemed: record.offers.filter((o) => o.state === "redeemed").length,
    open: record.offers.filter((o) => o.state === "claimed").length,
  };
  return record;
}
