import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Database } from "../../supabase/types/database";
import { Button, Field, Notice } from "../design/ui";
import {
  imagePaths,
  listSections,
  loadDraft,
  loadImages,
  objectSections,
  parseContent,
  publishPage,
  removeUnusedImages,
  saveDraft,
  uploadImage,
  withdrawPage,
  type Entry,
  type FieldSpec,
  type PageContent,
} from "../lib/shelter-page";
import { ShelterPageView } from "./ShelterPageView";

type Listing =
  Database["public"]["Functions"]["public_directory_listing"]["Returns"][number];

type Images = Record<string, string>;

function Control({
  spec,
  name,
  value,
  onChange,
  images,
  onUpload,
}: {
  spec: FieldSpec;
  name: string;
  value: string | number | undefined;
  onChange: (value: string | number | undefined) => void;
  images: Images;
  onUpload: (file: File) => void;
}) {
  const text = value === undefined ? "" : String(value);
  const set = (next: string) => onChange(next === "" ? undefined : next);

  if (spec.type === "image")
    return (
      <div className="shelterEditor__image">
        {images[text] && <img src={images[text]} alt={`Current ${name}`} />}
        <Field label={value ? `Replace ${name}` : spec.label}>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUpload(file);
              event.target.value = "";
            }}
          />
        </Field>
        {value !== undefined && (
          <Button variant="cancel" onClick={() => onChange(undefined)}>
            Remove {name}
          </Button>
        )}
      </div>
    );

  return (
    <Field label={spec.label}>
      {spec.options ? (
        <select value={text} onChange={(event) => set(event.target.value)}>
          <option value="">Not shared</option>
          {spec.options.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      ) : spec.type === "long" ? (
        <textarea
          rows={4}
          maxLength={spec.max}
          value={text}
          onChange={(event) => set(event.target.value)}
        />
      ) : spec.type === "number" ? (
        <input
          type="number"
          min={0}
          max={9999}
          value={text}
          onChange={(event) =>
            onChange(
              event.target.value === ""
                ? undefined
                : Math.max(0, Math.floor(Number(event.target.value))),
            )
          }
        />
      ) : (
        <input
          type={
            spec.type === "link"
              ? "url"
              : spec.type === "date" || spec.type === "color"
                ? spec.type
                : "text"
          }
          maxLength={spec.max}
          value={text}
          onChange={(event) => set(event.target.value)}
        />
      )}
    </Field>
  );
}

const withValue = (
  entry: Entry,
  key: string,
  value: string | number | undefined,
): Entry => {
  const next = { ...entry };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
};

/** Private draft, preview, then approve and publish. Only people who manage the
 * claimed organization reach it, and the database checks that again. */
export function ShelterPageEditor({
  listing,
  returnPath,
}: {
  listing: Listing;
  returnPath: string;
}) {
  const id = listing.listing_id;
  const [content, setContent] = useState<PageContent>();
  const [live, setLive] = useState<string | null>(null);
  const [images, setImages] = useState<Images>({});
  const [stamp, setStamp] = useState<string | null>(null);
  const [held, setHeld] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  useEffect(() => {
    let current = true;
    void loadDraft(id)
      .then(async (draft) => {
        const urls = await loadImages(imagePaths(draft.content));
        if (!current) return;
        setContent(draft.content);
        setLive(draft.publishedAt);
        setImages(urls);
        setStamp(draft.stamp);
        setHeld(draft.held);
      })
      .catch(() => {
        if (current)
          setMessage({ ok: false, text: "Your draft could not load." });
      });
    return () => {
      current = false;
    };
  }, [id]);

  if (!content)
    return (
      <p role="status">{message ? message.text : "Loading your draft…"}</p>
    );

  // Takes a function so an edit made during an upload is not lost.
  const change = (next: (current: PageContent) => PageContent) => {
    setContent((current) => next(current ?? {}));
    setConfirmed(false);
    setMessage(undefined);
  };

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMessage(undefined);
    try {
      setMessage({ ok: true, text: await work() });
    } catch (error) {
      setMessage({
        ok: false,
        text:
          (error as { message?: string }).message ??
          "That did not work. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  const upload = (file: File, apply: (path: string) => void) =>
    void run(async () => {
      const path = await uploadImage(id, file);
      const urls = await loadImages([path]);
      setImages((current) => ({ ...current, ...urls }));
      apply(path);
      return "Image added to your draft. Save or publish to keep it.";
    });

  const save = async () => {
    const next = await saveDraft(id, content, stamp);
    setStamp(next);
    return next;
  };

  const publish = () =>
    void run(async () => {
      await publishPage(id, await save());
      // Files taken off the page are deleted, not kept.
      await removeUnusedImages(id, content).catch(() => {});
      setLive(new Date().toISOString());
      setConfirmed(false);
      return "Published. Your page is live.";
    });

  return (
    <div className="shelterEditor">
      <h1 className="sp-page-header__title">Review your page</h1>
      <p>
        {listing.display_name}.{" "}
        {live
          ? "Your page is live. Changes stay private until you publish again."
          : "Private draft. Nothing is public until you approve it."}
      </p>
      {held && (
        <Notice tone="warning">
          ShelterPawtners has taken this page down. Contact us before publishing
          again.
        </Notice>
      )}
      <p>
        <Link to={returnPath}>Back to the public page</Link>
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          publish();
        }}
      >
        {objectSections.map((section) => (
          <fieldset key={section.key}>
            <legend>{section.heading}</legend>
            {section.help && <p>{section.help}</p>}
            <div className="shelterEditor__fields">
              {section.fields.map((spec) => {
                const set = (value: string | number | undefined) =>
                  change((current) => ({
                    ...current,
                    [section.key]: withValue(
                      current[section.key] ?? {},
                      spec.key,
                      value,
                    ),
                  }));
                return (
                  <Control
                    key={spec.key}
                    spec={spec}
                    name={spec.label.toLowerCase()}
                    value={content[section.key]?.[spec.key]}
                    onChange={set}
                    images={images}
                    onUpload={(file) => upload(file, set)}
                  />
                );
              })}
            </div>
          </fieldset>
        ))}

        {listSections.map((section) => {
          const items = content[section.key] ?? [];
          const setItems = (next: Entry[]) =>
            change((current) => ({ ...current, [section.key]: next }));
          return (
            <fieldset key={section.key}>
              <legend>{section.heading}</legend>
              {items.map((item, index) => (
                <div
                  key={index}
                  className="shelterEditor__item"
                  role="group"
                  aria-label={`${section.item} ${index + 1}`}
                >
                  <div className="shelterEditor__fields">
                    {section.fields.map((spec) => {
                      const set = (value: string | number | undefined) =>
                        change((current) => ({
                          ...current,
                          [section.key]: (current[section.key] ?? []).map(
                            (old, at) =>
                              at === index
                                ? withValue(old, spec.key, value)
                                : old,
                          ),
                        }));
                      return (
                        <Control
                          key={spec.key}
                          spec={spec}
                          name={`${section.item} ${spec.label.toLowerCase()}`}
                          value={item[spec.key]}
                          onChange={set}
                          images={images}
                          onUpload={(file) => upload(file, set)}
                        />
                      );
                    })}
                  </div>
                  <Button
                    variant="cancel"
                    onClick={() =>
                      setItems(items.filter((_, at) => at !== index))
                    }
                  >
                    Remove {section.item} {index + 1}
                  </Button>
                </div>
              ))}
              {items.length < section.limit && (
                <Button
                  variant="secondary"
                  onClick={() => setItems([...items, {}])}
                >
                  Add {section.item}
                </Button>
              )}
            </fieldset>
          );
        })}

        <div className="shelterEditor__actions">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await save();
                return "Draft saved. It is not public.";
              })
            }
          >
            Save draft
          </Button>
          <Button
            variant="secondary"
            aria-expanded={preview}
            onClick={() => setPreview((value) => !value)}
          >
            {preview ? "Hide preview" : "Preview"}
          </Button>
        </div>

        {preview && (
          <div className="shelterEditor__preview">
            <ShelterPageView
              listing={listing}
              content={parseContent(content)}
              publishedAt={null}
              headingLevel={2}
            />
          </div>
        )}

        <label className="shelterEditor__confirm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            I am authorized to speak for this organization, we have the right to
            share every item on this page, and what it says is current.
          </span>
        </label>
        <div className="shelterEditor__actions">
          <Button
            type="submit"
            variant="publish"
            disabled={!confirmed || busy || held}
          >
            Approve and publish
          </Button>
          {live && (
            <Button
              variant="cancel"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await withdrawPage(id);
                  setLive(null);
                  return "Your page is no longer public. Your draft is kept.";
                })
              }
            >
              Unpublish
            </Button>
          )}
        </div>
        {message && (
          <Notice tone={message.ok ? "success" : "danger"}>
            {message.text}
          </Notice>
        )}
      </form>
    </div>
  );
}
