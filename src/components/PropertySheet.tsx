import type { ParcelFeature } from "../types";

export interface PropertySheetProps {
  feature: ParcelFeature | null;
  onClose: () => void;
}

function readIntel(f: ParcelFeature): Record<string, string> {
  const raw = f.properties?.__intel;
  if (!raw || typeof raw !== "string") return {};
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(o)) {
      if (v === null || v === undefined) out[k] = "";
      else if (typeof v === "object") out[k] = JSON.stringify(v);
      else out[k] = String(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function PropertySheet({ feature, onClose }: PropertySheetProps) {
  if (!feature?.properties) return null;

  const p = feature.properties as Record<string, unknown>;
  const intel = readIntel(feature);

  const address =
    intel.address ||
    String(p.__address ?? p.ADDRESS ?? p.address ?? p.SITE_ADDRESS ?? "—");
  const parcelId = String(p.__parcelId ?? p.PARCEL_ID ?? p.PIN ?? "—");
  const lot =
    intel.lotSqft ||
    String(p.__lotSqft ?? p.LOT_SQFT ?? p.LOTSF ?? "—");
  const zillow =
    intel.zillowValue ||
    String(p.USER_zillowValue ?? p.__zillow ?? "—");
  const neighborhood =
    intel.neighborhood || String(p.neighborhood ?? p.NEIGHBORHOOD ?? "—");
  const year =
    intel.yearBuilt || String(p.__yearBuilt ?? p.YEAR_BUILT ?? "—");
  const redfin = intel.redfinUrl || String(p.redfinUrl ?? "—");

  return (
    <aside className="property-sheet">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3>Property</h3>
        <button type="button" className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
      <dl className="kv">
        <dt>Address</dt>
        <dd>{address}</dd>
        <dt>Parcel ID</dt>
        <dd>{parcelId}</dd>
        <dt>Lot (sq ft)</dt>
        <dd>{lot}</dd>
        <dt>Zillow est.</dt>
        <dd>{zillow}</dd>
        <dt>Neighborhood</dt>
        <dd>{neighborhood}</dd>
        <dt>Year built</dt>
        <dd>{year}</dd>
        <dt>Redfin</dt>
        <dd>
          {redfin.startsWith("http") ? (
            <a href={redfin} target="_blank" rel="noreferrer">
              Open link
            </a>
          ) : (
            redfin
          )}
        </dd>
      </dl>
      {Object.keys(intel).length > 0 && (
        <>
          <h4 style={{ marginTop: 16, fontSize: "0.85rem" }}>Imported fields</h4>
          <div className="kv">
            {Object.entries(intel).map(([k, v]) => (
              <div key={k} style={{ display: "contents" }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
