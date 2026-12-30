import { Fragment } from "react";
import { userTerms } from "../lib/user-terms";

const linked =
  /(contact@shelterpawtners\.com|shelterpawtners\.com\/privacy\.html)/;

/** Keeps the approved words and turns the two addresses into links. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(linked).map((part, index) =>
        index % 2 === 0 ? (
          <Fragment key={index}>{part}</Fragment>
        ) : (
          <a
            key={index}
            href={part.includes("@") ? `mailto:${part}` : "/privacy.html"}
          >
            {part}
          </a>
        ),
      )}
    </>
  );
}

export function TermsPage() {
  return (
    <section className="section shell infoPage">
      <h1>Terms of service</h1>
      <p className="lead">{userTerms.label}</p>
      {userTerms.intro.map((text) => (
        <p key={text}>
          <Words text={text} />
        </p>
      ))}
      {userTerms.sections.map((section) => (
        <Fragment key={section.heading}>
          <h2>{section.heading}</h2>
          {section.body.map((text) => (
            <p key={text}>
              <Words text={text} />
            </p>
          ))}
        </Fragment>
      ))}
    </section>
  );
}
