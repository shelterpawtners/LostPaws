import { Link } from "react-router-dom";
import { Card, PageHeader } from "../design/ui";
import { AnimalWelfareDirectory } from "./AnimalWelfareDirectory";
import "./partner-directory.css";
import "./animal-welfare-directory.css";

type Foundation = {
  title: string;
  copy: string;
  points: string[];
  learn: { label: string; to: string };
  primary: { label: string; to: string };
};

/** `/shelters`: the public list of Michigan shelters and rescues first, then
 * the invitation for an organization to register or claim its page. */
export function SheltersPage({ foundation }: { foundation: Foundation }) {
  return (
    <section className="section shell dirPage">
      <PageHeader
        title="Michigan shelters and rescues"
        lead="Find the animal shelters and rescues near you. Each page is prepared from information the organization publishes, and the organization can claim it at any time."
      />
      <AnimalWelfareDirectory />
      <Card as="section" aria-labelledby="shelter-register-title">
        <div className="dirShelterRegister">
          <h2 id="shelter-register-title">{foundation.title}</h2>
          <p>{foundation.copy}</p>
          <ul>
            {foundation.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <div className="actions">
            <Link className="btn" to={foundation.primary.to}>
              {foundation.primary.label}
            </Link>
            <Link className="btn quiet" to={foundation.learn.to}>
              {foundation.learn.label}
            </Link>
          </div>
        </div>
      </Card>
    </section>
  );
}
