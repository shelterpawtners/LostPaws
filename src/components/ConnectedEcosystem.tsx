import { Link } from "react-router-dom";
import { accountRegistrationPath } from "../domain";
import "./connected-ecosystem.css";

const participants = [
  {
    title: "Guardians and prospective adopters",
    copy: "Keep your pet’s information in a private Digital Pet Passport. Browse offers from participating businesses. Some offers require verified shelter adoption, and each offer has its own terms.",
    action: "Create a Guardian account",
    to: accountRegistrationPath("guardian"),
  },
  {
    title: "Shelters and rescues",
    copy: "Confirm an adoption when asked and help new Guardians carry useful information forward after a pet goes home.",
    action: "Register a shelter or rescue",
    to: accountRegistrationPath("shelter"),
  },
  {
    title: "Pet businesses",
    copy: "Help Guardians discover your products and services. Choose which offers to publish, who qualifies, and when each offer ends.",
    action: "Register a pet business",
    to: accountRegistrationPath("petbiz"),
  },
  {
    title: "Human businesses and event vendors",
    copy: "Use RAVE Shelter’s business registration to explore offering products or services to its music and event community.",
    action: "Register as a RAVE Shelter vendor",
    to: accountRegistrationPath("rave_vendor"),
  },
  {
    title: "Veterinary practices and technology providers",
    copy: "A more continuous pet history can help Guardians ask better care questions. Our long-term aim is to work with existing tools where authorized sharing is possible.",
    action: "Read about the Passport",
    to: "/passport",
  },
  {
    title: "Retailers, sponsors and community groups",
    copy: "Support animal welfare in ways that fit your organization. Start by learning what shelters near you need, from volunteer time to supplies.",
  },
];

export function ConnectedEcosystem() {
  const brandImage = `${import.meta.env.BASE_URL}brand/ShelterPawtners/shelterpawtners.png`;

  return (
    <div className="shell ecosystemLanding">
      <section className="ecosystemHero" aria-labelledby="ecosystem-title">
        <div>
          <p className="eyebrow">Connected Ecosystem</p>
          <h1 id="ecosystem-title">Make shelter adoption easier to choose.</h1>
          <p className="lead">
            ShelterPawtners brings together Guardians, shelters and businesses
            to make lifelong care more affordable and help end avoidable shelter
            euthanasia.
          </p>
          <Link className="btn ecosystemPrimary" to="/register">
            Choose how to participate
          </Link>
        </div>
        <aside aria-labelledby="ecosystem-after-adoption">
          <img src={brandImage} alt="" width="52" height="52" />
          <h2 id="ecosystem-after-adoption">Support after adoption</h2>
          <p>
            A Guardian can keep a pet’s history together, ask a shelter to
            confirm an adoption and find offers for everyday care.
          </p>
          <p>Guardian access to the core platform is free.</p>
        </aside>
      </section>
      <section className="ecosystemSection" aria-labelledby="ecosystem-roles">
        <h2 id="ecosystem-roles">Find your place in the ecosystem</h2>
        <ul className="ecosystemParticipants">
          {participants.map(({ title, copy, action, to }) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{copy}</p>
              {to && (
                <Link className="btn" to={to}>
                  {action}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section
        className="ecosystemSection"
        aria-labelledby="ecosystem-organizations"
      >
        <h2 id="ecosystem-organizations">
          How we work alongside animal welfare organizations
        </h2>
        <p className="lead">
          Shelters and rescues lead placement and adoption. Veterinary practices
          lead clinical care. ShelterPawtners focuses on what families can use
          after adoption, including a place to keep pet records and ways to find
          offers. To foster, volunteer or donate, go directly to the
          organization you want to support.
        </p>
      </section>
    </div>
  );
}
