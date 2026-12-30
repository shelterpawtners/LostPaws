import { Fragment } from "react";
import { userTerms } from "../lib/user-terms";

export function TermsPage() {
  return (
    <section className="section shell infoPage">
      <h1>Terms of service</h1>
      <p className="lead">{userTerms.label}</p>
      {userTerms.intro.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {userTerms.sections.map((section) => (
        <Fragment key={section.heading}>
          <h2>{section.heading}</h2>
          {section.body.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </Fragment>
      ))}
      {/* Full-size links: ones inside the prose are too small to tap. */}
      <div className="actions">
        <a className="btn quiet" href="/privacy.html">
          Privacy Notice
        </a>
        <a className="btn quiet" href="mailto:contact@shelterpawtners.com">
          contact@shelterpawtners.com
        </a>
      </div>
    </section>
  );
}
