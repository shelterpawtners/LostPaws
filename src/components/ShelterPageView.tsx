import {
  useEffect,
  useId,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Building2,
  Cat,
  CircleCheck,
  CircleDot,
  CircleX,
  ClipboardList,
  Dog,
  ExternalLink,
  Footprints,
  Gift,
  HandCoins,
  Heart,
  House,
  Megaphone,
  MapPin,
  Navigation,
  Package,
  PawPrint,
  Phone,
  ShieldCheck,
  Signpost,
  TriangleAlert,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import type { Database } from "../../supabase/types/database";
import { Button } from "../design/ui";
import {
  welfareKindFromCode,
  welfareKindLabel,
} from "../lib/directory-listings";
import { isHttpUrl } from "../lib/partner-profile";
import {
  daysWaiting,
  imagePaths,
  loadImages,
  optionLabel,
  readableBrand,
  type Entry,
  type PageContent,
} from "../lib/shelter-page";
import "./shelter-page.css";

type Listing =
  Database["public"]["Functions"]["public_directory_listing"]["Returns"][number];

const longDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long" });

const mapsUrl = (destination: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;

export const directionsUrl = (listing: Listing) =>
  mapsUrl(
    [
      listing.display_name,
      listing.street_address_1,
      listing.city,
      listing.state_province,
      listing.postal_code,
    ]
      .filter(Boolean)
      .join(", "),
  );

/** Colour, word and icon, so a status never depends on colour alone. */
const tones: Record<string, [tone: string, Icon: LucideIcon]> = {
  room: ["ok", CircleCheck],
  taking: ["ok", CircleCheck],
  filling: ["warn", CircleDot],
  appointment: ["warn", CircleDot],
  full: ["bad", CircleX],
  over: ["bad", CircleX],
  not_taking: ["bad", CircleX],
};

function Pill({ field, value }: { field: string; value: string | number }) {
  const [tone, Icon] = tones[value] ?? ["warn", CircleDot];
  return (
    <span className={`shelterPage__pill shelterPage__pill--${tone}`}>
      <Icon aria-hidden="true" />
      {optionLabel(field, value) ?? value}
    </span>
  );
}

function Row({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <li className="shelterPage__row">
      <span className="shelterPage__icon">
        <Icon aria-hidden="true" />
      </span>
      <div>{children}</div>
    </li>
  );
}

const external = { rel: "noopener noreferrer" };

function Pets({
  pets,
  images,
  name: Name,
}: {
  pets: Entry[];
  images: Record<string, string>;
  name: "h3" | "h4";
}) {
  return (
    <ul className="shelterPage__pets">
      {pets.map((pet, index) => {
        const days = daysWaiting(pet.intake_date);
        const photo = images[String(pet.photo ?? "")];
        const species = String(pet.species ?? "").toLowerCase();
        const Icon = species.startsWith("dog")
          ? Dog
          : species.startsWith("cat")
            ? Cat
            : PawPrint;
        return (
          <li key={index}>
            {photo ? (
              <img src={photo} alt={`${pet.name ?? "Pet"}`} loading="lazy" />
            ) : (
              <span className="shelterPage__noPhoto" aria-hidden="true">
                <Icon />
              </span>
            )}
            <div>
              <Name>{pet.name ?? "Unnamed"}</Name>
              <p>{[pet.species, pet.age].filter(Boolean).join(" · ")}</p>
              {days !== null && (
                <p className="shelterPage__meta">
                  {days} {days === 1 ? "day" : "days"} here
                </p>
              )}
              {pet.link && (
                <a href={String(pet.link)} {...external}>
                  Ask about {pet.name ?? "this pet"}
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The published page, from only what the shelter approved. The editor renders
 * the same component as its preview. */
export function ShelterPageView({
  listing,
  content,
  publishedAt,
  headingLevel = 1,
}: {
  listing: Listing;
  content: PageContent;
  publishedAt: string | null;
  headingLevel?: 1 | 2;
}) {
  const [images, setImages] = useState<Record<string, string>>({});
  const paths = imagePaths(content).join("|");
  const id = useId();

  useEffect(() => {
    let current = true;
    void loadImages(paths ? paths.split("|") : [])
      .then((urls) => {
        if (current) setImages(urls);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [paths]);

  const { brand = {}, status = {}, dropoff = {}, links = {} } = content;
  const { adoption = {}, about = {} } = content;
  const Title = headingLevel === 1 ? "h1" : "h2";
  const colour = readableBrand(brand.color);
  const logo = images[String(brand.logo ?? "")];
  const cover = images[String(brand.cover ?? "")];
  const [newest, ...older] = content.posts ?? [];
  const needs = content.needs ?? [];
  const today = new Date();
  const pets = [...(content.pets ?? [])];
  const isNew = (pet: Entry) => {
    const days = daysWaiting(pet.intake_date, today);
    return days !== null && days <= 7;
  };
  const newPets = pets.filter(isNew);
  const otherPets = pets
    .filter((pet) => !isNew(pet))
    .sort(
      (a, b) =>
        (daysWaiting(b.intake_date, today) ?? -1) -
        (daysWaiting(a.intake_date, today) ?? -1),
    );
  const place = [listing.street_address_1, listing.city]
    .filter(Boolean)
    .join(", ");
  const town = [listing.city, listing.state_province]
    .filter(Boolean)
    .join(", ");
  const kind = welfareKindFromCode(listing.organization_type_code);
  const updated = publishedAt ? longDate.format(new Date(publishedAt)) : "";
  const byShelter = `${listing.display_name}${updated ? `, ${updated}` : ""}`;

  const dogs = status.adoptable_dogs;
  const cats = status.adoptable_cats;
  const counted = dogs !== undefined || cats !== undefined;
  const ready = Number(dogs ?? 0) + Number(cats ?? 0);
  const breakdown = [
    dogs !== undefined && `${dogs} ${Number(dogs) === 1 ? "dog" : "dogs"}`,
    cats !== undefined && `${cats} ${Number(cats) === 1 ? "cat" : "cats"}`,
  ]
    .filter(Boolean)
    .join(", ");
  const spaces = (
    [
      ["dog_space", "Dogs"],
      ["cat_space", "Cats"],
    ] as const
  ).filter(([key]) => status[key] !== undefined);
  const hasStatus =
    counted ||
    status.fosters_needed !== undefined ||
    spaces.length > 0 ||
    status.stray_intake !== undefined;

  // A button that stays on this page wins; otherwise the shelter's own link.
  const petsHref = pets.length
    ? `#${id}pets`
    : links.adopt
      ? String(links.adopt)
      : "";
  const wantsItems = needs.length > 0 || Boolean(links.wishlist);
  const helps = links.foster || links.volunteer || links.donate;
  const socials: [label: string, url: string][] = [
    ["Facebook", String(links.facebook ?? "")],
    ["Instagram", String(links.instagram ?? "")],
    [
      "Their website",
      listing.website_url && isHttpUrl(listing.website_url)
        ? listing.website_url
        : "",
    ],
  ];
  const follow = socials.filter(([, url]) => url);

  return (
    <article
      className="shelterPage"
      style={colour ? ({ "--shelter": colour } as CSSProperties) : undefined}
    >
      <div className="shelterPage__top">
        {newest && (
          <aside className="shelterPage__announcement">
            <Megaphone aria-hidden="true" />
            <p>
              <strong>{newest.title}</strong> {newest.body}{" "}
              {newest.link && (
                <a href={String(newest.link)} {...external}>
                  More
                </a>
              )}
            </p>
          </aside>
        )}

        <div className="shelterPage__hero">
          {cover && <img className="shelterPage__cover" src={cover} alt="" />}
          <div className="shelterPage__identity">
            <div className="shelterPage__name">
              {logo && (
                <img
                  className="shelterPage__logo"
                  src={logo}
                  alt={`${listing.display_name} logo`}
                />
              )}
              <div>
                <Title>{listing.display_name}</Title>
                {brand.tagline && <p>{brand.tagline}</p>}
              </div>
            </div>
            <ul className="shelterPage__chips">
              {kind && (
                <li>
                  <Building2 aria-hidden="true" /> {welfareKindLabel[kind]}
                </li>
              )}
              {town && (
                <li>
                  <MapPin aria-hidden="true" /> {town}
                </li>
              )}
              {listing.listing_status === "claimed" && (
                <li>
                  <ShieldCheck aria-hidden="true" /> Claimed page
                </li>
              )}
            </ul>
            <div className="shelterPage__actions">
              {wantsItems && (
                <Button variant="secondary" href={`#${id}needs`}>
                  <Gift aria-hidden="true" /> Donate items
                </Button>
              )}
              {petsHref && (
                <Button variant="secondary" href={petsHref}>
                  <Heart aria-hidden="true" /> Meet the pets
                </Button>
              )}
              {links.foster && (
                <Button variant="secondary" href={String(links.foster)}>
                  <House aria-hidden="true" /> Foster
                </Button>
              )}
              {listing.public_phone && (
                <Button
                  variant="secondary"
                  href={`tel:${listing.public_phone}`}
                >
                  <Phone aria-hidden="true" /> {listing.public_phone}
                </Button>
              )}
            </div>
          </div>
        </div>

        {hasStatus && (
          <section aria-label="Right now" className="shelterPage__now">
            <ul>
              {counted && (
                <li>
                  <span className="shelterPage__label">
                    <PawPrint aria-hidden="true" /> Ready to adopt
                  </span>
                  <span className="shelterPage__num">{ready}</span>
                  <span>{breakdown}</span>
                  {petsHref && <a href={petsHref}>See the pets</a>}
                </li>
              )}
              {status.fosters_needed !== undefined && (
                <li>
                  <span className="shelterPage__label">
                    <House aria-hidden="true" /> Foster homes needed
                  </span>
                  <span className="shelterPage__num">
                    {status.fosters_needed}
                  </span>
                  {links.foster && (
                    <a href={String(links.foster)} {...external}>
                      Offer to foster
                    </a>
                  )}
                </li>
              )}
              {spaces.length > 0 && (
                <li>
                  <span className="shelterPage__label">
                    <Warehouse aria-hidden="true" /> Space
                  </span>
                  {spaces.map(([key, label]) => (
                    <span className="shelterPage__state" key={key}>
                      {label} <Pill field={key} value={status[key]} />
                    </span>
                  ))}
                </li>
              )}
              {status.stray_intake !== undefined && (
                <li>
                  <span className="shelterPage__label">
                    <Signpost aria-hidden="true" /> New strays
                  </span>
                  <span>
                    <Pill field="stray_intake" value={status.stray_intake} />
                  </span>
                </li>
              )}
            </ul>
            {updated && (
              <p>
                <CircleCheck aria-hidden="true" /> Updated by {byShelter}
              </p>
            )}
          </section>
        )}
      </div>

      {older.length > 0 && (
        <section>
          <h2>News and coming up</h2>
          <ul className="shelterPage__card">
            {older.map((post, index) => (
              <Row key={index} icon={Megaphone}>
                <h3>{post.title}</h3>
                <p>{post.body}</p>
                {post.link && (
                  <a href={String(post.link)} {...external}>
                    More
                  </a>
                )}
              </Row>
            ))}
          </ul>
        </section>
      )}

      {pets.length > 0 && (
        <section id={`${id}pets`}>
          <div className="shelterPage__heading">
            <h2>Meet the pets</h2>
            {links.adopt && (
              <a href={String(links.adopt)} {...external}>
                {counted && ready > 0
                  ? `All ${ready} on their listing page`
                  : "Their listing page"}
              </a>
            )}
          </div>
          {newPets.length > 0 && (
            <>
              <h3>New this week</h3>
              <Pets pets={newPets} images={images} name="h4" />
              {otherPets.length > 0 && (
                <h3>Waiting longest: could use extra love</h3>
              )}
            </>
          )}
          {otherPets.length > 0 && (
            <Pets
              pets={otherPets}
              images={images}
              name={newPets.length ? "h4" : "h3"}
            />
          )}
          <p className="shelterPage__meta">
            Shared and approved by {byShelter}.
          </p>
        </section>
      )}

      <div className="shelterPage__split">
        {wantsItems && (
          <section id={`${id}needs`}>
            <h2>What {listing.display_name} needs</h2>
            <div className="shelterPage__card">
              {needs.length > 0 && (
                <ul>
                  {needs.map((need, index) => (
                    <Row key={index} icon={Package}>
                      <h3>
                        {need.label}{" "}
                        {need.priority && (
                          <span
                            className={`shelterPage__pill shelterPage__pill--${need.priority === "urgent" ? "bad" : "warn"}`}
                          >
                            {need.priority === "urgent" && (
                              <TriangleAlert aria-hidden="true" />
                            )}
                            {optionLabel("priority", need.priority)}
                          </span>
                        )}
                      </h3>
                      {need.link && (
                        <Button
                          variant="secondary"
                          size="sm"
                          href={String(need.link)}
                          {...external}
                        >
                          <ExternalLink aria-hidden="true" /> Buy to donate
                          <span className="sr-only">: {need.label}</span>
                        </Button>
                      )}
                    </Row>
                  ))}
                </ul>
              )}
              {links.wishlist && (
                <a href={String(links.wishlist)} {...external}>
                  Full wish list
                </a>
              )}
            </div>
          </section>
        )}
        <section className="shelterPage__card shelterPage__drop">
          <h2>Drop off here</h2>
          <p>
            <strong>{dropoff.address ?? place}</strong>
          </p>
          <Button
            href={
              dropoff.address
                ? mapsUrl(String(dropoff.address))
                : directionsUrl(listing)
            }
            block
          >
            <Navigation aria-hidden="true" /> Get directions
          </Button>
          {dropoff.hours && <p>{dropoff.hours}</p>}
          {dropoff.instructions && <p>{dropoff.instructions}</p>}
          {!(dropoff.address || dropoff.hours || dropoff.instructions) && (
            <p>Call before you bring anything.</p>
          )}
          {dropoff.not_accepted && (
            <p className="shelterPage__meta">
              <strong>Please do not bring:</strong> {dropoff.not_accepted}
            </p>
          )}
        </section>
      </div>

      {helps && (
        <section>
          <h2>Ways to help</h2>
          <ul className="shelterPage__card">
            {links.foster && (
              <Row icon={House}>
                <h3>Foster</h3>
                <a href={String(links.foster)} {...external}>
                  Foster application
                </a>
              </Row>
            )}
            {links.volunteer && (
              <Row icon={Footprints}>
                <h3>Volunteer</h3>
                <a href={String(links.volunteer)} {...external}>
                  Sign up
                </a>
              </Row>
            )}
            {links.donate && (
              <Row icon={HandCoins}>
                <h3>Give money</h3>
                <a href={String(links.donate)} {...external}>
                  Donate on their website
                </a>
              </Row>
            )}
          </ul>
        </section>
      )}

      {(adoption.fee || adoption.process || links.apply) && (
        <section>
          <h2>How to adopt</h2>
          <div className="shelterPage__card">
            {adoption.process && (
              <p className="shelterPage__lines">{adoption.process}</p>
            )}
            {adoption.fee && (
              <p>
                <strong>Fee: {adoption.fee}</strong>
              </p>
            )}
            {links.apply && (
              <Button href={String(links.apply)}>
                <ClipboardList aria-hidden="true" /> Start an application
              </Button>
            )}
          </div>
        </section>
      )}

      {about.story && (
        <section>
          <h2>About {listing.display_name}</h2>
          <div className="shelterPage__card">
            <p className="shelterPage__story">{about.story}</p>
          </div>
        </section>
      )}

      <div className="shelterPage__footer">
        {follow.length > 0 && (
          <>
            <h2>Follow {listing.display_name}</h2>
            <ul>
              {follow.map(([label, url]) => (
                <li key={label}>
                  <Button variant="secondary" href={url} {...external}>
                    {label}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        <p>Published and updated by {byShelter}.</p>
      </div>
    </article>
  );
}
