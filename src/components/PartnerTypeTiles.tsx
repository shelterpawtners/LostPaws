import {
  CalendarHeart,
  Cpu,
  HeartHandshake,
  Network,
  PawPrint,
  Stethoscope,
  Store,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  partnerSignupPath,
  partnerTypes,
  type PartnerTypeId,
} from "../lib/partner-types";
import "./partner-type-tiles.css";

const icons = {
  pet_business: PawPrint,
  local_business: Store,
  veterinary: Stethoscope,
  sponsor: CalendarHeart,
  welfare_network: Network,
  technology: Cpu,
  volunteer: HeartHandshake,
} satisfies Record<PartnerTypeId, typeof Store>;

/** Entry tiles on /register: each one opens signup with that type chosen. */
export function PartnerTypeLinks() {
  return (
    <ul className="partnerTiles">
      {partnerTypes.map((type) => {
        const Icon = icons[type.id];
        return (
          <li key={type.id}>
            <Link className="partnerTile" to={partnerSignupPath(type)}>
              <Icon aria-hidden="true" />
              <b>{type.label}</b>
              <span>{type.copy}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The same tiles as a radio group inside business setup. */
export function PartnerTypeField({
  value,
  onChange,
}: {
  value: PartnerTypeId;
  onChange: (next: PartnerTypeId) => void;
}) {
  return (
    <details className="partnerTypeDisclosure">
      <summary>
        Pawtner type:{" "}
        <b>{partnerTypes.find((type) => type.id === value)?.label}</b>
      </summary>
      <fieldset className="partnerTypeField">
        <legend>What kind of Pawtner are you?</legend>
        <div className="partnerTiles">
          {partnerTypes.map((type) => {
            const Icon = icons[type.id];
            return (
              <label className="partnerTile" key={type.id}>
                <input
                  type="radio"
                  name="partnerType"
                  value={type.id}
                  checked={value === type.id}
                  onChange={() => onChange(type.id)}
                />
                <Icon aria-hidden="true" />
                <b>{type.label}</b>
                <span>{type.copy}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </details>
  );
}
