import { ArrowUpRight, MapPin } from "lucide-react";
import {
  cityLine,
  directionsUrl,
  type PublicShopAddress,
} from "../lib/shop-address";
import "./shop-address.css";

/** Where to go: each address with a directions link. */
export function ShopAddressList({
  name,
  addresses,
}: {
  name: string;
  addresses: PublicShopAddress[];
}) {
  return (
    <ul className="shopAddressList">
      {addresses.map((address) => (
        <li key={`${address.street}|${address.street2}|${address.postal}`}>
          <address>
            {address.street}
            {address.street2 && `, ${address.street2}`}
            <br />
            {cityLine(address)}
          </address>
          <a
            className="shopAddressDirections"
            href={directionsUrl(name, address)}
            target="_blank"
            rel="noreferrer"
            aria-label={`Get directions to ${name}, ${address.street}`}
          >
            <MapPin aria-hidden="true" /> Get directions{" "}
            <ArrowUpRight aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  );
}
