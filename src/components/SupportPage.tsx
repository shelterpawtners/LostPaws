import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Button, Card, Field, PageHeader } from "../design/ui";
import { Building2, HeartHandshake, Mail, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase as db } from "../lib/supabase";
import "./SupportPage.css";

// Every case type support_tickets accepts, in the order members are likely to
// need them. Administrators see the same types (admin-crm/support/cases.ts).
const categoryLabels: Record<string, string> = {
  bug: "Something is broken",
  account_auth: "Account or sign-in",
  card_use: "Using my ShelterCARD",
  marketplace_offer: "Billing or offers",
  adoption_verification: "Proof of adoption",
  pledge_donation: "Pledges or donations",
  privacy_safety: "Privacy or safety",
  ui_accessibility: "Accessibility",
  suggestion: "Feedback or an idea",
  other: "Something else",
};

/**
 * Conversation topics for audiences with no account type yet. Their landing
 * pages link to /support?topic=<key>, so the landing's ask carries over. The
 * category stays one of the stored support categories.
 */
const conversationTopics: Record<
  string,
  { title: string; prompt: string; subject: string; category: string }
> = {
  "offer-use": {
    title: "Report an offer you didn’t use",
    prompt:
      "Tell us the business, the offer and the date it was marked used. The business can undo a use for 30 days.",
    subject: "An offer was marked used, but I didn’t use it",
    category: "marketplace_offer",
  },
  care: {
    title: "Start a conversation about your practice",
    prompt:
      "Tell us how Guardians arrive at visits today and what would help them come prepared.",
    subject: "Veterinary practice: helping Guardians prepare",
    category: "suggestion",
  },
  sponsor: {
    title: "Start a conversation about sponsorship",
    prompt:
      "Tell us which communities you serve and how you would like to support shelter pet Guardians.",
    subject: "Retailer or sponsor: supporting adoption",
    category: "suggestion",
  },
  integration: {
    title: "Bring us one workflow",
    prompt:
      "Describe one workflow where adoption records are re-entered today. We start with one, not an integration project.",
    subject: "Technology provider: one workflow",
    category: "suggestion",
  },
  network: {
    title: "Tell us where members lose time",
    prompt:
      "Describe where member organizations repeat work after adoption, and which tools they already use.",
    subject: "Animal welfare network: member workflows",
    category: "suggestion",
  },
};

type SupportContact = {
  team: string;
  detail: string;
  email: string;
  Icon: LucideIcon;
};

// Addresses are shown in full so people can copy them into any mail client.
const contacts: SupportContact[] = [
  {
    team: "General questions",
    detail: "Your account, the site, or anything else.",
    email: "contact@shelterpawtners.com",
    Icon: Mail,
  },
  {
    team: "Adoption support",
    detail: "Adopting a shelter pet or your pet's records.",
    email: "adoptions@shelterpawtners.com",
    Icon: HeartHandshake,
  },
  {
    team: "Businesses and vendors",
    detail: "Partnering, directory listings and offers.",
    email: "petbiz@shelterpawtners.com",
    Icon: Building2,
  },
];

type TicketSummary = {
  id: string;
  reference_code: string;
  subject: string;
  status: string;
};

/**
 * The support request form lives on its own page.
 *
 * It used to render inside the account dropdown, behind its own second
 * collapse toggle, so reaching it took three clicks through nested hidden
 * panels. Owner direction (2026-09-12) was to move the form out of the menu
 * and make the path obvious: the menu now links here, and the form is visible
 * on arrival with no further clicks.
 */
export function SupportPage({
  session,
  desk,
}: {
  session: Session | null;
  /** The help desk (issue 895). When given, it takes the place of the form. */
  desk?: ReactNode;
}) {
  const [params] = useSearchParams();
  const topic = conversationTopics[params.get("topic") ?? ""];
  const [category, setCategory] = useState(topic?.category ?? "bug");
  const [subject, setSubject] = useState(topic?.subject ?? "");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState("");
  const [tickets, setTickets] = useState<TicketSummary[]>([]);

  useEffect(() => {
    if (!db || !session) return;
    void (async () => {
      const { data } = await db
        .from("support_tickets")
        .select("id,reference_code,subject,status")
        .eq("reporter_id", session.user.id)
        .order("created_at", { ascending: false })
        .limit(5);
      setTickets((data as TicketSummary[]) ?? []);
    })();
  }, [session]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!db || !session || submitting) return;
    const cleanSubject = subject.trim();
    const cleanDescription = description.trim();
    if (cleanSubject.length < 3 || cleanDescription.length < 3) {
      setStatus("Add a little more detail so we can help.");
      return;
    }
    setSubmitting(true);
    setStatus("Sending your request…");
    const { data, error } = await db
      .from("support_tickets")
      .insert({
        reporter_id: session.user.id,
        category,
        subject: cleanSubject,
        description: cleanDescription,
      })
      .select("id,reference_code,subject,status")
      .single();
    setSubmitting(false);
    if (error || !data) {
      setStatus(
        error?.hint === "support_limit"
          ? error.message
          : "We could not submit that request. Please try again.",
      );
      return;
    }
    setStatus(
      `Thanks. Your reference is ${(data as TicketSummary).reference_code}.`,
    );
    setSubject("");
    setDescription("");
    setTickets((current) => [data as TicketSummary, ...current].slice(0, 5));
  }

  return (
    <div className="supportPage">
      <section className="supportHero">
        <PageHeader
          className="supportWrap"
          title={topic?.title ?? "How can we help?"}
          lead={
            topic?.prompt ??
            "Report a problem, ask a question, or send us an idea. We read every one."
          }
        />
      </section>

      <section className="supportBody">
        <div className="supportWrap supportGrid">
          {session && desk ? (
            <section aria-label="Your requests" className="supportDeskArea">
              {desk}
            </section>
          ) : session ? (
            <form
              aria-labelledby="support-request-heading"
              className="supportForm"
              onSubmit={submit}
            >
              <h2 id="support-request-heading">Send us a request</h2>
              <Field label="What can we help with?">
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {Object.entries(categoryLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Subject">
                <input
                  value={subject}
                  maxLength={180}
                  onChange={(event) => setSubject(event.target.value)}
                  required
                />
              </Field>
              <Field label={topic ? "Tell us more" : "What happened?"}>
                <textarea
                  value={description}
                  maxLength={8000}
                  rows={6}
                  onChange={(event) => setDescription(event.target.value)}
                  required
                />
              </Field>
              <Button type="submit" aria-disabled={submitting}>
                Send request
              </Button>
              <p
                className="supportStatus"
                role="status"
                aria-live="polite"
                aria-atomic="true"
              >
                {status}
              </p>
            </form>
          ) : (
            <div className="supportForm supportSignedOut">
              <h2>Send us a request</h2>
              <p>
                Sign in and your request is tracked with a reference code so you
                can follow it. You can also email us directly.
              </p>
              <div className="supportSignedOutActions">
                <Button to="/login">Sign in to send a request</Button>
                <a href="mailto:contact@shelterpawtners.com">
                  Email contact@shelterpawtners.com
                </a>
              </div>
            </div>
          )}

          <aside className="supportAside">
            <Card className="supportCard">
              <h2>
                <ShieldCheck aria-hidden="true" /> Keep these out of your
                message
              </h2>
              <p>
                Never send passwords, authentication codes, payment details, or
                private medical information. We will never ask for them.
              </p>
            </Card>

            <section
              className="supportContacts"
              aria-labelledby="support-contacts-heading"
            >
              <h2 id="support-contacts-heading">Email the right team</h2>
              <ul>
                {contacts.map(({ team, detail, email, Icon }) => (
                  <Card
                    as="li"
                    interactive
                    flush
                    key={email}
                    className="supportContactCard"
                  >
                    <a href={`mailto:${email}`} className="supportContactLink">
                      <span className="supportContactIcon" aria-hidden="true">
                        <Icon />
                      </span>
                      <span className="supportContactText">
                        <strong>{team}</strong>
                        <span>{detail}</span>
                        <span className="supportContactEmail">{email}</span>
                      </span>
                    </a>
                  </Card>
                ))}
              </ul>
            </section>

            <Card className="supportCard">
              <h2>Answers without waiting</h2>
              <p>
                Many questions are already covered, including what things cost
                and what is not built yet.
              </p>
              <Link className="supportAsideLink" to="/faq">
                Read the FAQ
              </Link>
            </Card>
          </aside>
        </div>

        {session && tickets.length > 0 && (
          <div className="supportWrap">
            <div className="supportHistory">
              <h2>{desk ? "Earlier requests" : "Your recent requests"}</h2>
              <ul>
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <strong>{ticket.reference_code}</strong>
                    <span>{ticket.subject}</span>
                    <Badge className="supportTicketStatus">
                      {ticket.status.replaceAll("_", " ")}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
