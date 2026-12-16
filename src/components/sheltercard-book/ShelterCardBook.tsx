/**
 * ShelterCARD book v1 (issue 610, packet BK-1): a read-only view of the
 * month's live ShelterCARD offers (`public_structured_offers`), plus the
 * pet's card and profile (`pawsport_view`, `pawsport_offer_summary`) on a
 * Guardian's own book. Claiming stays on /offers/structured/:id.
 *
 * Routes (src/main.tsx): /pets/:petId/book (signed in) and /royal-oak/book.
 * Pages are hash targets (#about, #front, #offers) so Back works.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState } from "../../design/ui";
import type { PublicStructuredOffer } from "../../lib/marketplace-offers";
import {
  bookSlots,
  editionLabel,
  editionMonth,
  matchesFilter,
  newPawtners,
  speciesKey,
  speciesNote,
  type BookFilter,
} from "../../lib/sheltercard-book";
import { supabase } from "../../lib/supabase";
import { LoadingState } from "../LoadingState";
import { toPetRecord, type PetRecord } from "../pawsport/pawsport-record";
import { BookContents, BookTurns, type BookPage } from "./BookNav";
import { BookCover } from "./BookCover";
import { BookProfile } from "./BookProfile";
import { FrontPage } from "./FrontPage";
import { OfferCoupon } from "./OfferCoupon";
import { placements } from "./placements";
import {
  GivingFirstNotice,
  useGivingBackOfferIds,
} from "../giving/OfferGiveBack";
import { givingFirst } from "../../lib/giveback";
import "./sheltercard-book.css";

type Offers =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; offers: PublicStructuredOffer[] };

function useRoyalOakOffers(attempt: number): Offers {
  const [result, setResult] = useState<Offers>({ state: "loading" });
  useEffect(() => {
    let current = true;
    setResult({ state: "loading" });
    void (async () => {
      try {
        if (!supabase) throw new Error("Offer connection unavailable");
        const program = await supabase.rpc("public_community_programs", {
          p_slug: "royal-oak",
        });
        if (program.error) throw program.error;
        const programId = program.data?.[0]?.program_id;
        // Until the program is switched on there is nothing to list: open the
        // book with its empty booklet, not a connection error.
        if (!programId) {
          if (current) setResult({ state: "ready", offers: [] });
          return;
        }
        const { data, error } = await supabase.rpc("public_structured_offers", {
          p_community_id: programId,
          p_market_side: "pets",
        });
        if (error) throw error;
        if (current)
          setResult({
            state: "ready",
            offers: (data ?? []) as PublicStructuredOffer[],
          });
      } catch {
        if (current) setResult({ state: "error" });
      }
    })();
    return () => {
      current = false;
    };
  }, [attempt]);
  return result;
}

type Pet =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "error" }
  | { state: "ready"; record: PetRecord; redeemed?: number };

function usePet(petId: string | undefined, attempt: number): Pet {
  const [result, setResult] = useState<Pet>({ state: "loading" });
  useEffect(() => {
    if (!petId) return;
    let current = true;
    setResult({ state: "loading" });
    void (async () => {
      if (!supabase) {
        if (current) setResult({ state: "error" });
        return;
      }
      const [view, summary] = await Promise.all([
        supabase.rpc("pawsport_view", { p_pet_id: petId }),
        supabase.rpc("pawsport_offer_summary", { p_pet_id: petId }),
      ]);
      if (!current) return;
      if (view.error) {
        const denied =
          view.error.code === "42501" || view.error.code === "22P02";
        setResult({ state: denied ? "missing" : "error" });
        return;
      }
      const row = Array.isArray(summary.data) ? summary.data[0] : undefined;
      const redeemed =
        !summary.error && row && typeof row.redeemed === "number"
          ? row.redeemed
          : undefined;
      setResult({
        state: "ready",
        record: toPetRecord(petId, view.data),
        redeemed,
      });
    })();
    return () => {
      current = false;
    };
  }, [petId, attempt]);
  return result;
}

function usePhoto(path: string | undefined) {
  const [photo, setPhoto] = useState<string>();
  useEffect(() => {
    if (!supabase || !path) return;
    let current = true;
    void supabase.storage
      .from("pet-photos")
      .createSignedUrl(path, 600)
      .then(({ data, error }) => {
        if (current && !error) setPhoto(data?.signedUrl);
      });
    return () => {
      current = false;
    };
  }, [path]);
  return photo;
}

const SPREAD = "(min-width: 900px)";
function useSpread() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(SPREAD);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(SPREAD).matches,
    () => false,
  );
}

/** /pets/:petId/book: a signed-in Guardian's book for one pet. */
export function PetBookPage() {
  const { petId } = useParams();
  const [attempt, setAttempt] = useState(0);
  const pet = usePet(petId, attempt);
  const offers = useRoyalOakOffers(attempt);
  const photo = usePhoto(
    pet.state === "ready" ? pet.record.identity.photoPath : undefined,
  );
  if (pet.state === "loading" || offers.state === "loading")
    return <LoadingState>Opening the ShelterCARD book…</LoadingState>;
  if (pet.state === "missing")
    return (
      <Problem title="This book isn’t available">
        Only a pet’s current Guardians can open its ShelterCARD book. Check that
        you’re signed in to the right account.
      </Problem>
    );
  if (pet.state === "error" || offers.state === "error")
    return (
      <Problem
        title="The book didn’t load"
        retry={() => setAttempt((a) => a + 1)}
      >
        Check your connection and try again.
      </Problem>
    );
  return (
    <ShelterCardBook
      offers={offers.offers}
      pet={pet.record}
      photo={photo}
      redeemed={pet.redeemed}
    />
  );
}

/** /royal-oak/book: the month's front page and booklet, with no pet. */
export function RoyalOakBookPage() {
  const [attempt, setAttempt] = useState(0);
  const offers = useRoyalOakOffers(attempt);
  if (offers.state === "loading")
    return <LoadingState>Opening the ShelterCARD book…</LoadingState>;
  if (offers.state === "error")
    return (
      <Problem
        title="The book didn’t load"
        retry={() => setAttempt((a) => a + 1)}
        back={{ to: "/royal-oak", label: "Back to Royal Oak" }}
      >
        Check your connection and try again.
      </Problem>
    );
  return <ShelterCardBook offers={offers.offers} />;
}

function Problem({
  title,
  children,
  retry,
  back = { to: "/dashboard", label: "Back to your pets" },
}: {
  title: string;
  children: string;
  retry?: () => void;
  back?: { to: string; label: string };
}) {
  return (
    <section className="section shell narrow">
      <h1>{title}</h1>
      <p>{children}</p>
      <p className="scbCoverActions">
        {retry && <Button onClick={retry}>Try again</Button>}
        <Link to={back.to}>{back.label}</Link>
      </p>
    </section>
  );
}

const FILTERS: { key: BookFilter; label: (pet?: string) => string }[] = [
  { key: "all", label: () => "All" },
  { key: "pet", label: (pet) => `For ${pet}` },
  { key: "services", label: () => "Services" },
  { key: "supplies", label: () => "Food and supplies" },
];

export function ShelterCardBook({
  offers,
  pet,
  photo,
  redeemed,
  month = editionMonth(),
}: {
  offers: PublicStructuredOffer[];
  pet?: PetRecord;
  photo?: string;
  redeemed?: number;
  month?: string;
}) {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const spread = useSpread();
  const bookRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<BookFilter>("all");

  const edition = `Royal Oak · ${editionLabel(month)}`;
  const species = pet?.identity.species;
  const slots = useMemo(
    () => bookSlots(offers, { species, placements: [...placements], month }),
    [offers, species, month],
  );
  const newcomers = useMemo(
    () => newPawtners(slots.booklet, month),
    [slots, month],
  );

  const name = pet?.identity.name;
  const pages: BookPage[] = [
    { key: "cover", label: "Cover", to: pathname },
    ...(pet
      ? [{ key: "about", label: `About ${name}`, to: `${pathname}#about` }]
      : []),
    { key: "front", label: "Front page", to: `${pathname}#front` },
    { key: "offers", label: "Offers", to: `${pathname}#offers` },
  ];
  const at = Math.max(
    0,
    pages.findIndex((p) => `#${p.key}` === hash),
  );
  // Phone: one page per screen. From 900px: two-page spreads.
  const per = spread ? 2 : 1;
  const first = at - (at % per);
  const visible = pages.slice(first, first + per);
  const previous = first > 0 ? pages[first - per] : undefined;
  const next = pages[first + per];
  const status =
    visible.length > 1
      ? `Pages ${first + 1} and ${first + 2} of ${pages.length}`
      : `Page ${first + 1} of ${pages.length}`;

  // Bring the book's top into view when the page turns below the fold.
  const turned = visible.map((p) => p.key).join();
  const firstTurn = useRef(true);
  useEffect(() => {
    if (firstTurn.current) {
      firstTurn.current = false;
      return;
    }
    const top = bookRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) bookRef.current?.scrollIntoView({ block: "start" });
  }, [turned]);

  // Read the page from the live URL: a fast second key press can arrive
  // before React re-renders the first turn.
  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable='true']"))
        return;
      const now = Math.max(
        0,
        pages.findIndex((p) => `#${p.key}` === window.location.hash),
      );
      const start = now - (now % per);
      const goTo =
        event.key === "ArrowRight"
          ? pages[start + per]
          : start > 0
            ? pages[start - per]
            : undefined;
      if (!goTo) return;
      event.preventDefault();
      navigate(goTo.to);
    },
    [navigate, pages, per],
  );

  const tailor = speciesNote(species);
  const givingIds = useGivingBackOfferIds(
    useMemo(() => slots.booklet.map((o) => o.offer_id), [slots]),
  );
  // Disclosed placement (issue 583): giving offers first, then the book order.
  const listed = givingFirst(
    slots.booklet.filter((o) => matchesFilter(o, filter, species)),
    givingIds,
  );
  const anyGiving = listed.some((o) => givingIds.has(o.offer_id));
  const filters = FILTERS.filter((f) => f.key !== "pet" || speciesKey(species));

  const render = (key: string) => {
    switch (key) {
      case "cover":
        return (
          <BookCover
            pet={pet}
            edition={edition}
            openTo={(next ?? pages[1]).to}
          />
        );
      case "about":
        return pet ? (
          <BookProfile pet={pet} photo={photo} redeemed={redeemed} />
        ) : null;
      case "front":
        return (
          <FrontPage
            slots={slots}
            edition={edition}
            newcomers={newcomers}
            offersTo={`${pathname}#offers`}
          />
        );
      default:
        return (
          <div className="scbOffers">
            <h2 className="scbPageTitle">
              {name
                ? `${name}’s ${editionLabel(month).split(" ")[0]} offers`
                : "This month’s offers"}
            </h2>
            <p className="scbMuted">
              {slots.booklet.length}{" "}
              {slots.booklet.length === 1 ? "offer" : "offers"} from Royal Oak
              Pawtners.{tailor ? ` ${tailor}, then` : ""}{" "}
              {tailor ? "the" : "The"} biggest Guardian reward of each kind, as
              set by the business.
            </p>
            {slots.booklet.length > 0 && (
              <div className="scbFilters" role="group" aria-label="Show offers">
                {filters.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className="scbFilter"
                    aria-pressed={filter === f.key}
                    onClick={() => setFilter(f.key)}
                  >
                    {f.label(name)}
                  </button>
                ))}
              </div>
            )}
            {anyGiving && <GivingFirstNotice />}
            {listed.length ? (
              <ul className="scbCoupons">
                {listed.map((offer) => (
                  <li key={offer.offer_id}>
                    <OfferCoupon
                      offer={offer}
                      givesBack={givingIds.has(offer.offer_id)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                headingLevel={3}
                title={
                  slots.booklet.length
                    ? "No offers match this filter"
                    : "No ShelterCARD offers yet this month"
                }
              >
                {slots.booklet.length
                  ? "Choose All to see every offer in this month’s book."
                  : "New offers appear here as soon as a Royal Oak business publishes them."}
              </EmptyState>
            )}
          </div>
        );
    }
  };

  return (
    <div className="scb section shell">
      <div className="scbHead">
        {pet && <Link to={`/pets/${pet.petId}`}>Back to {name}’s profile</Link>}
        <h1 className="scbTitle">
          {pet
            ? `${name}’s ShelterCARD Book`
            : "The Royal Oak ShelterCARD Book"}
        </h1>
        <BookContents pages={pages} visible={visible.map((p) => p.key)} />
      </div>
      <div
        ref={bookRef}
        className={`scbBook${visible.length > 1 ? " is-spread" : ""}`}
        role="region"
        aria-label="ShelterCARD book. Left and right arrow keys turn pages."
        onKeyDown={onKeyDown}
      >
        {visible.map((page) => (
          <section
            key={page.key}
            id={page.key === "cover" ? undefined : page.key}
            className={`scbPage scbPage--${page.key}`}
            aria-label={page.label}
          >
            {render(page.key)}
          </section>
        ))}
      </div>
      <BookTurns previous={previous} next={next} status={status} />
    </div>
  );
}
