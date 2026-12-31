import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Link } from "react-router-dom";
import { Maximize, Minus, Plus } from "lucide-react";
import {
  locateAddress,
  type CityMapAddresses,
  type CityMapData,
  type MapPoint,
} from "../../lib/city-map";
import { publicStructuredOfferPath } from "../../lib/marketplace-offers";
import {
  cityLine,
  directionsUrl,
  type PublicShopAddress,
} from "../../lib/shop-address";
import "./city-map.css";

export type MapOffer = {
  id: string;
  title: string;
  business: string;
  addresses: PublicShopAddress[];
};
type Place = {
  key: string;
  business: string;
  address: PublicShopAddress;
  point: MapPoint;
  offers: MapOffer[];
};

/** How far in the map zooms: this many metres across. */
const CLOSEST = 800;

function useMapFiles() {
  const [files, setFiles] = useState<
    { data: CityMapData; addresses: CityMapAddresses } | "error"
  >();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setFiles(undefined);
    const read = async (file: string) => {
      const response = await fetch(`/maps/${file}`);
      if (!response.ok) throw new Error("Map file unavailable");
      return response.json();
    };
    void Promise.all([
      read("royal-oak.json"),
      read("royal-oak-addresses.json"),
    ]).then(
      ([data, addresses]) => current && setFiles({ data, addresses }),
      () => current && setFiles("error"),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  return [files, () => setAttempt((count) => count + 1)] as const;
}

const path = (line: number[]) =>
  "M" + line.slice(0, 2).join(" ") + "L" + line.slice(2).join(" ");

/** Roads people steer by, named even when the whole city is in view. */
const isLandmark = (label: { text: string; length: number }) =>
  label.length > 150 && /Mile Rd|Main St|Woodward Ave|I- ?\d/.test(label.text);

/** "E 11 Mile Rd" and "W 11 Mile Rd" are one road from far away. */
const farName = (text: string) =>
  /Woodward/.test(text)
    ? "Woodward"
    : text.replace(/^[NSEW] /, "").replace(/^Ten /, "10 ");

function onePerRoad<T extends { text: string; length: number }>(labels: T[]) {
  const best = new Map<string, T>();
  for (const label of labels) {
    const name = farName(label.text);
    if (label.length > (best.get(name)?.length ?? 0)) best.set(name, label);
  }
  return [...best.values()];
}

/** One label for each named road, on its longest stretch. */
function roadLabels(data: CityMapData) {
  const best = new Map<
    number,
    { length: number; kind: number; x: number; y: number; angle: number }
  >();
  for (const [kind, name, line] of data.roads) {
    if (name < 0 || kind === 4) continue;
    let length = 0;
    for (let i = 2; i < line.length; i += 2)
      length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
    if (length <= (best.get(name)?.length ?? 0)) continue;
    const [ax, ay] = line;
    const [bx, by] = line.slice(-2);
    const x = (ax + bx) / 2;
    const y = (ay + by) / 2;
    if (x < 0 || y < 0 || x > data.width || y > data.height) continue;
    let angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle < -90) angle += 180;
    best.set(name, {
      length,
      kind,
      x,
      y,
      angle,
    });
  }
  return [...best].map(([name, label]) => ({
    ...label,
    text: data.names[name],
  }));
}

export default function CityMap({ offers }: { offers: MapOffer[] }) {
  const [files, retry] = useMapFiles();
  if (files === "error")
    return (
      <div className="cityMapMessage" role="status">
        <p>The map could not load.</p>
        <button
          type="button"
          className="marketButton marketButtonSecondary"
          onClick={retry}
        >
          Retry
        </button>
      </div>
    );
  if (!files)
    return (
      <p className="cityMapMessage" role="status">
        Loading the map…
      </p>
    );
  return <LoadedMap {...files} offers={offers} />;
}

function LoadedMap({
  data,
  addresses,
  offers,
}: {
  data: CityMapData;
  addresses: CityMapAddresses;
  offers: MapOffer[];
}) {
  const { width, height } = data;
  const whole = { x: width / 2, y: height / 2, span: Math.max(width, height) };
  const [view, setView] = useState(whole);
  const [chosen, setChosen] = useState<string>();
  const svg = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const places = useMemo(() => {
    const found = new Map<string, Place>();
    for (const offer of offers)
      for (const address of offer.addresses) {
        const key = `${offer.business}|${address.street}|${address.postal}`;
        const known = found.get(key);
        if (known) {
          known.offers.push(offer);
          continue;
        }
        const point = locateAddress(addresses, address);
        if (point)
          found.set(key, {
            key,
            business: offer.business,
            address,
            point,
            offers: [offer],
          });
      }
    return [...found.values()].sort((a, b) =>
      a.business.localeCompare(b.business),
    );
  }, [offers, addresses]);
  const onMap = new Set(places.flatMap((p) => p.offers.map(({ id }) => id)));
  const elsewhere = offers.filter(({ id }) => !onMap.has(id)).length;

  const roads = useMemo(
    () =>
      [3, 4, 2, 1].map((kind) => ({
        kind,
        d: data.roads
          .filter((road) => road[0] === kind)
          .map((road) => path(road[2]))
          .join(""),
      })),
    [data],
  );
  const labels = useMemo(() => roadLabels(data), [data]);

  const clamp = ({ x, y, span }: typeof whole) => ({
    x: Math.min(Math.max(x, 0), width),
    y: Math.min(Math.max(y, 0), height),
    span: Math.min(Math.max(span, CLOSEST), whole.span),
  });
  const zoom = (factor: number) =>
    setView((now) => clamp({ ...now, span: now.span * factor }));
  const move = (dx: number, dy: number) =>
    setView((now) => clamp({ ...now, x: now.x + dx, y: now.y + dy }));
  /** Metres of map in one screen pixel. */
  const scale = () => {
    const box = svg.current?.getBoundingClientRect();
    return box?.width ? view.span / Math.min(box.width, box.height) : 1;
  };

  function onPointerMove(event: PointerEvent) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const now = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current].find(
      ([id]) => id !== event.pointerId,
    )?.[1];
    pointers.current.set(event.pointerId, now);
    if (other) {
      const was = Math.hypot(before.x - other.x, before.y - other.y);
      const is = Math.hypot(now.x - other.x, now.y - other.y);
      if (was && is) zoom(was / is);
      return;
    }
    const step = scale();
    move((before.x - now.x) * step, (before.y - now.y) * step);
  }
  const release = (event: PointerEvent) =>
    pointers.current.delete(event.pointerId);
  function onKeyDown(event: KeyboardEvent) {
    const step = view.span / 6;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => move(-step, 0),
      ArrowRight: () => move(step, 0),
      ArrowUp: () => move(0, -step),
      ArrowDown: () => move(0, step),
      "+": () => zoom(1 / 1.6),
      "=": () => zoom(1 / 1.6),
      "-": () => zoom(1.6),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  const unit = view.span / 40;
  const close = view.span < whole.span / 2.5;
  const zoomed = view.span < whole.span;
  function show(place: Place) {
    setChosen(place.key);
    setView(clamp({ ...place.point, span: 1800 }));
    svg.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className="cityMap">
      <div className="cityMapFrame">
        <svg
          ref={svg}
          className="cityMapCanvas"
          data-zoomed={zoomed || undefined}
          viewBox={`${view.x - view.span / 2} ${view.y - view.span / 2} ${view.span} ${view.span}`}
          role="application"
          aria-label="Street map of Royal Oak and one mile around it. Arrow keys move it, plus and minus zoom. Businesses are listed below."
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={(event) =>
            pointers.current.set(event.pointerId, {
              x: event.clientX,
              y: event.clientY,
            })
          }
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={release}
        >
          <clipPath id="cityMapArea">
            <rect width={width} height={height} />
          </clipPath>
          <g clipPath="url(#cityMapArea)">
            {data.boundary.map((ring, index) => (
              <path key={index} className="cityMapCity" d={path(ring) + "Z"} />
            ))}
            {roads.map(({ kind, d }) => (
              <path
                key={kind}
                className={`cityMapRoad cityMapRoad${kind}`}
                d={d}
              />
            ))}
            {(close ? labels : onePerRoad(labels.filter(isLandmark))).map(
              (label) => (
                <text
                  key={label.text}
                  className="cityMapLabel"
                  transform={`translate(${label.x} ${label.y}) rotate(${label.angle})`}
                  fontSize={unit * (close ? 0.95 : 1.2)}
                  strokeWidth={unit * 0.3}
                  textAnchor="middle"
                >
                  {label.text}
                </text>
              ),
            )}
          </g>
          {places.map((place, index) => (
            <g
              key={place.key}
              className="cityMapPin"
              data-chosen={chosen === place.key || undefined}
              transform={`translate(${place.point.x} ${place.point.y})`}
              onClick={() => setChosen(place.key)}
              aria-hidden="true"
            >
              <circle r={unit * 1.3} strokeWidth={unit * 0.25} />
              <text fontSize={unit * 1.3} dy="0.35em" textAnchor="middle">
                {index + 1}
              </text>
            </g>
          ))}
        </svg>
        <div className="cityMapControls">
          <button type="button" onClick={() => zoom(1 / 1.6)}>
            <Plus aria-hidden="true" />
            <span className="srOnly">Zoom in</span>
          </button>
          <button type="button" onClick={() => zoom(1.6)}>
            <Minus aria-hidden="true" />
            <span className="srOnly">Zoom out</span>
          </button>
          <button type="button" onClick={() => setView(whole)}>
            <Maximize aria-hidden="true" />
            <span className="srOnly">Show the whole city</span>
          </button>
        </div>
      </div>
      <p className="cityMapNote">
        Pins are placed along the block, so use Directions for the exact door.
        Street data: {data.source}.
        {elsewhere > 0 &&
          ` ${elsewhere} ${elsewhere === 1 ? "offer has" : "offers have"} no street address in this area and ${elsewhere === 1 ? "is" : "are"} only in the list view.`}
      </p>
      <h2 className="srOnly">Businesses on the map</h2>
      {places.length ? (
        <ol className="cityMapPlaces">
          {places.map((place) => (
            <li key={place.key} data-chosen={chosen === place.key || undefined}>
              <h3>{place.business}</h3>
              <p>
                {place.address.street}, {cityLine(place.address)}
              </p>
              <ul>
                {place.offers.map((offer) => (
                  <li key={offer.id}>
                    <Link to={publicStructuredOfferPath(offer.id)}>
                      {offer.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="cityMapActions">
                <button
                  type="button"
                  className="marketButton marketButtonSecondary"
                  onClick={() => show(place)}
                >
                  Show on map
                </button>
                <a
                  className="marketButton marketButtonSecondary"
                  href={directionsUrl(place.business, place.address)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Directions
                </a>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="cityMapMessage">
          No current offers have a street address in this area yet.
        </p>
      )}
    </div>
  );
}
