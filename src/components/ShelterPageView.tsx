import { useEffect, useState, type CSSProperties } from "react";
import {
  ExternalLink,
  HandHeart,
  Heart,
  House,
  Megaphone,
  MapPin,
  PawPrint,
  Phone,
} from "lucide-react";
import type { Database } from "../../supabase/types/database";
import { Button } from "../design/ui";
import {
  daysWaiting,
  imagePaths,
  loadImages,
  objectSections,
  optionLabel,
  readableBrand,
  type Entry,
  type PageContent,
} from "../lib/shelter-page";
import "./shelter-page.css";

type Listing =
  Database["public"]["Functions"]["public_directory_listing"]["Returns"][number];

const longDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long" });

export const directionsUrl = (listing: Listing) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    [
      listing.display_name,
      listing.street_address_1,
      listing.city,
      listing.state_province,
      listing.postal_code,
    ]
      .filter(Boolean)
      .join(", "),
  )}`;

const linkLabels = Object.fromEntries(
  objectSections
    .find((section) => section.key === "links")!
    .fields.map((field) => [field.key, field.label]),
);

const statusLabels: [key: string, label: string][] = [
  ["adoptable_dogs", "Dogs ready to adopt"],
  ["adoptable_cats", "Cats ready to adopt"],
  ["fosters_needed", "Foster homes needed"],
  ["dog_space", "Dog space"],
  ["cat_space", "Cat space"],
  ["stray_intake", "New strays"],
];

function Pets({
  pets,
  images,
}: {
  pets: Entry[];
  images: Record<string, string>;
}) {
  return (
    <ul className="shelterPage__pets">
      {pets.map((pet, index) => {
        const days = daysWaiting(pet.intake_date);
        const photo = images[String(pet.photo ?? "")];
        return (
          <li key={index}>
            {photo ? (
              <img src={photo} alt={`${pet.name ?? "Pet"}`} loading="lazy" />
            ) : (
              <span className="shelterPage__noPhoto" aria-hidden="true">
                <PawPrint />
              </span>
            )}
            <h3>{pet.name ?? "Unnamed"}</h3>
            <p>{[pet.species, pet.age].filter(Boolean).join(", ")}</p>
            {days !== null && (
              <p>
                Waiting {days} {days === 1 ? "day" : "days"}
              </p>
            )}
            {pet.link && (
              <a href={String(pet.link)} rel="noopener noreferrer">
                Ask about {pet.name ?? "this pet"}
              </a>
            )}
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
  const facts = statusLabels.filter(([key]) => status[key] !== undefined);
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
  const linkList = Object.entries(links).filter(
    ([key]) => key !== "adopt" && key !== "apply",
  );

  return (
    <article
      className="shelterPage"
      style={colour ? ({ "--shelter": colour } as CSSProperties) : undefined}
    >
      {newest && (
        <aside className="shelterPage__announcement">
          <Megaphone aria-hidden="true" />
          <p>
            <strong>{newest.title}</strong> {newest.body}{" "}
            {newest.link && (
              <a href={String(newest.link)} rel="noopener noreferrer">
                More
              </a>
            )}
          </p>
        </aside>
      )}

      <div className="shelterPage__hero">
        {cover && <img className="shelterPage__cover" src={cover} alt="" />}
        <div className="shelterPage__identity">
          {logo && (
            <img
              className="shelterPage__logo"
              src={logo}
              alt={`${listing.display_name} logo`}
            />
          )}
          <Title>{listing.display_name}</Title>
          {brand.tagline && <p>{brand.tagline}</p>}
          <div className="shelterPage__actions">
            <Button variant="secondary" href={directionsUrl(listing)}>
              <MapPin aria-hidden="true" /> Get directions
            </Button>
            {links.adopt && (
              <Button variant="secondary" href={String(links.adopt)}>
                <PawPrint aria-hidden="true" /> Meet the pets
              </Button>
            )}
            {links.donate && (
              <Button variant="secondary" href={String(links.donate)}>
                <Heart aria-hidden="true" /> Donate
              </Button>
            )}
            {listing.public_phone && (
              <Button variant="secondary" href={`tel:${listing.public_phone}`}>
                <Phone aria-hidden="true" /> {listing.public_phone}
              </Button>
            )}
          </div>
        </div>
      </div>

      {facts.length > 0 && (
        <section aria-label="Right now" className="shelterPage__now">
          <dl>
            {facts.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{optionLabel(key, status[key]) ?? status[key]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {older.length > 0 && (
        <section>
          <h2>News and coming up</h2>
          <ul>
            {older.map((post, index) => (
              <li key={index}>
                <strong>{post.title}</strong> {post.body}{" "}
                {post.link && (
                  <a href={String(post.link)} rel="noopener noreferrer">
                    More
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {newPets.length > 0 && (
        <section>
          <h2>New this week</h2>
          <Pets pets={newPets} images={images} />
        </section>
      )}
      {otherPets.length > 0 && (
        <section>
          <h2>{newPets.length ? "Waiting longest" : "Meet the pets"}</h2>
          <Pets pets={otherPets} images={images} />
        </section>
      )}

      <div className="shelterPage__columns">
        {(content.needs || links.wishlist) && (
          <section>
            <h2>
              <HandHeart aria-hidden="true" /> What we need
            </h2>
            <ul>
              {content.needs?.map((need, index) => (
                <li key={index}>
                  {need.label}
                  {need.priority === "urgent" && (
                    <strong className="shelterPage__urgent"> Urgent</strong>
                  )}
                  {need.link && (
                    <>
                      {" "}
                      <a href={String(need.link)} rel="noopener noreferrer">
                        Buy <ExternalLink aria-hidden="true" />
                        <span className="sr-only"> {need.label}</span>
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2>
            <House aria-hidden="true" /> Drop off here
          </h2>
          {dropoff.address || dropoff.hours || dropoff.instructions ? (
            <>
              <p>
                <strong>{dropoff.address ?? place}</strong>
              </p>
              {dropoff.hours && <p>{dropoff.hours}</p>}
              {dropoff.instructions && <p>{dropoff.instructions}</p>}
            </>
          ) : (
            <p>Call before you bring anything.</p>
          )}
          {dropoff.not_accepted && <p>Cannot accept: {dropoff.not_accepted}</p>}
        </section>
      </div>

      {(adoption.fee || adoption.process || links.apply) && (
        <section>
          <h2>How to adopt</h2>
          {adoption.process && <p>{adoption.process}</p>}
          {adoption.fee && <p>Fee: {adoption.fee}</p>}
          {links.apply && (
            <Button href={String(links.apply)}>Apply to adopt</Button>
          )}
        </section>
      )}

      {about.story && (
        <section>
          <h2>About</h2>
          <p className="shelterPage__story">{about.story}</p>
        </section>
      )}

      {linkList.length > 0 && (
        <section>
          <h2>Help and follow</h2>
          <ul className="shelterPage__links">
            {linkList.map(([key, url]) => (
              <li key={key}>
                <a href={String(url)} rel="noopener noreferrer">
                  {linkLabels[key]}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="shelterPage__source">
        Published and updated by {listing.display_name}
        {publishedAt ? `, ${longDate.format(new Date(publishedAt))}` : ""}.
      </p>
    </article>
  );
}
