import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { MapView } from "./components/MapView";
import { PropertySheet } from "./components/PropertySheet";
import type {
  FilterCriteria,
  ParcelCollection,
  ParcelFeature,
  UploadCategory,
} from "./types";
import { DEFAULT_FILTER } from "./types";
import { parseGeoJSONText, prepareParcels, setPoc } from "./lib/geojson";
import { classifyParcel } from "./lib/filterEngine";
import { loadFilter, saveFilter } from "./lib/filterMemory";
import { indexParcels, findRowMatch } from "./lib/parcelIndex";
import { parseWorkbook } from "./lib/parseSpreadsheet";

function categoryToPoc(cat: UploadCategory): {
  comp?: "new" | "land";
  acquisition?: boolean;
} {
  switch (cat) {
    case "crm_opportunity":
      return { acquisition: true };
    case "land_comps_sold":
    case "land_comps_listed":
      return { comp: "land" };
    default:
      return { comp: "new" };
  }
}

function attrsFromFeature(f: ParcelFeature) {
  const p = f.properties as Record<string, unknown>;
  let intel: Record<string, unknown> = {};
  if (p.__intel && typeof p.__intel === "string") {
    try {
      intel = JSON.parse(p.__intel) as Record<string, unknown>;
    } catch {
      intel = {};
    }
  }
  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : Number(String(v).replace(/[$,]/g, ""));
    return Number.isFinite(n) ? n : undefined;
  };
  return {
    zillowValue:
      num(intel.zillowValue) ??
      num(p.USER_zillowValue) ??
      num(p.ZESTIMATE) ??
      num(p.VALUE),
    lotSqft:
      num(intel.lotSqft) ??
      num(p.__lotSqft) ??
      num(p.LOT_SQFT) ??
      num(p.LOTSF),
    yearBuilt:
      num(intel.yearBuilt) ??
      num(p.__yearBuilt) ??
      num(p.YEAR_BUILT),
  };
}

export default function App() {
  const [features, setFeatures] = useState<ParcelFeature[]>([]);
  const featuresRef = useRef(features);
  useEffect(() => {
    featuresRef.current = features;
  }, [features]);
  const [parcelsFileName, setParcelsFileName] = useState<string | null>(null);
  const [selected, setSelected] = useState<ParcelFeature | null>(null);
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [polygon, setPolygon] = useState<Feature<Polygon> | null>(null);
  const [criteria, setCriteria] = useState<FilterCriteria>(() => {
    const saved = loadFilter(DEFAULT_FILTER.memoryKey);
    return saved ?? DEFAULT_FILTER;
  });
  const [filterRunning, setFilterRunning] = useState(false);
  const [showCompNew, setShowCompNew] = useState(true);
  const [showCompLand, setShowCompLand] = useState(true);
  const [drawReset, setDrawReset] = useState(0);
  const [uploadLog, setUploadLog] = useState<string | null>(null);
  const [uploadWarn, setUploadWarn] = useState<string | null>(null);
  const [spreadsheetImport, setSpreadsheetImport] = useState<{
    fileName: string;
    matched: number;
    total: number;
  } | null>(null);
  const [results, setResults] = useState<{
    pass: ParcelFeature[];
    review: ParcelFeature[];
    fail: ParcelFeature[];
  } | null>(null);

  const parcelCollection: ParcelCollection | null = useMemo(
    () =>
      features.length
        ? { type: "FeatureCollection", features }
        : null,
    [features]
  );

  const loadParcelsFile = async (file: File) => {
    const text = await file.text();
    const fc = parseGeoJSONText(text);
    const prepared = prepareParcels(fc);
    setFeatures(prepared);
    setParcelsFileName(file.name);
    setPolygon(null);
    setResults(null);
    setSelected(null);
    setUploadLog(`Loaded ${prepared.length} parcels from ${file.name}`);
    setUploadWarn(null);
    setSpreadsheetImport(null);
  };

  const applyUpload = useCallback(async (file: File, category: UploadCategory) => {
      if (!featuresRef.current.length) {
        setSpreadsheetImport(null);
        setUploadLog(null);
        setUploadWarn("Load parcel GeoJSON before importing spreadsheets.");
        return;
      }
      const buf = await file.arrayBuffer();
      const { rows, addressColumn, parcelColumn } = parseWorkbook(buf);
      const { comp, acquisition } = categoryToPoc(category);

      const unmatched: string[] = [];

      setFeatures((prev) => {
        const next = prev.map((f) => ({
          ...f,
          properties: { ...f.properties },
        }));

        for (const row of rows) {
          const hit = findRowMatch(indexParcels(next as ParcelFeature[]), row);
          if (!hit) {
            unmatched.push(row.address || row.parcelId || "Unknown row");
            continue;
          }
          const i = hit.index;
          const intel = {
            address: row.address,
            parcelId: row.parcelId,
            lotSqft: row.lotSqft,
            zillowValue: row.zillowValue,
            neighborhood: row.neighborhood,
            yearBuilt: row.yearBuilt,
            redfinUrl: row.redfinUrl,
          };
          let updated = setPoc(next[i]!, {
            comp: comp ?? "",
            acquisition: acquisition ?? false,
            intel,
          });
          const p = { ...(updated.properties ?? {}) } as Record<string, unknown>;
          if (row.zillowValue !== undefined)
            p.USER_zillowValue = row.zillowValue;
          if (row.lotSqft !== undefined) p.__lotSqft = row.lotSqft;
          if (row.yearBuilt !== undefined) p.__yearBuilt = row.yearBuilt;
          updated = { ...updated, properties: p };
          next[i] = updated;
        }
        return next;
      });

      const matchCount = rows.length - unmatched.length;
      setSpreadsheetImport({
        fileName: file.name,
        matched: matchCount,
        total: rows.length,
      });
      setUploadLog(
        `Imported ${matchCount} of ${rows.length} rows from ${file.name}${
          addressColumn ? ` (address column: ${addressColumn})` : ""
        }${parcelColumn ? `, parcel column: ${parcelColumn}` : ""}`
      );
      if (rows.length > 0 && matchCount === 0) {
        setUploadWarn(
          "No rows matched a parcel. Spreadsheet addresses (or parcel IDs) must line up with the ADDRESS / PIN fields on your GeoJSON—sample-parcels is pre-aligned to the demo Forest Hills rows."
        );
      } else {
        setUploadWarn(
          unmatched.length
            ? `${unmatched.length} unmatched: ${unmatched.slice(0, 8).join("; ")}${
                unmatched.length > 8 ? "…" : ""
              }`
            : null
        );
      }
  }, []);

  const runFilter = useCallback(() => {
    if (!polygon || !features.length) return;
    setFilterRunning(true);
    setTimeout(() => {
      const poly = turf.feature(polygon.geometry);
      const pass: ParcelFeature[] = [];
      const review: ParcelFeature[] = [];
      const fail: ParcelFeature[] = [];

      const next = features.map((f) => {
        let nf = { ...f, properties: { ...f.properties } } as ParcelFeature;
        const centroid = turf.centroid(nf as Feature<Polygon | MultiPolygon>);
        const inside = turf.booleanPointInPolygon(centroid, poly);
        if (!inside) {
          nf = setPoc(nf, { filter: "" });
          return nf;
        }
        const cls = classifyParcel(attrsFromFeature(nf), criteria);
        if (cls === "pass") {
          nf = setPoc(nf, { filter: "pass", acquisition: true });
          pass.push(nf);
        } else if (cls === "review") {
          nf = setPoc(nf, { filter: "review" });
          review.push(nf);
        } else {
          nf = setPoc(nf, { filter: "fail" });
          fail.push(nf);
        }
        return nf;
      });

      setFeatures(next);
      setResults({ pass, review, fail });
      setFilterRunning(false);
    }, 10);
  }, [criteria, features, polygon]);

  const clearFilterColors = () => {
    setFeatures((prev) =>
      prev.map((f) =>
        setPoc({ ...f, properties: { ...f.properties } }, { filter: "" })
      )
    );
    setResults(null);
  };

  const promoteYellow = (f: ParcelFeature) => {
    const id = String(
      (f.properties as Record<string, unknown> | undefined)?.__parcelId ?? ""
    );
    if (!id) return;
    setFeatures((prev) =>
      prev.map((x) => {
        const pid = String(
          (x.properties as Record<string, unknown> | undefined)?.__parcelId ?? ""
        );
        return pid === id
          ? setPoc({ ...x, properties: { ...x.properties } }, {
              filter: "",
              acquisition: true,
            })
          : x;
      })
    );
    setSelected(null);
  };

  const discardYellow = (f: ParcelFeature) => {
    const id = String(
      (f.properties as Record<string, unknown> | undefined)?.__parcelId ?? ""
    );
    if (!id) return;
    setFeatures((prev) =>
      prev.map((x) => {
        const pid = String(
          (x.properties as Record<string, unknown> | undefined)?.__parcelId ?? ""
        );
        return pid === id
          ? setPoc({ ...x, properties: { ...x.properties } }, { filter: "fail" })
          : x;
      })
    );
    setSelected(null);
  };

  const isReview =
    selected &&
    String((selected.properties as Record<string, unknown>).__poc_filter) ===
      "review";

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>Dallas Parcel Intelligence — PoC</h1>
          <p>
            Mapbox + static GeoJSON / spreadsheets. Add a Mapbox token in{" "}
            <code>.env</code>.
          </p>
        </div>
        {parcelsFileName && (
          <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
            Parcels: {parcelsFileName}
          </span>
        )}
      </header>

      <aside className="sidebar">
        <section className="panel stack">
          <h2>1. Parcels (GeoJSON)</h2>
          <input
            type="file"
            accept=".geojson,.json,application/geo+json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadParcelsFile(f);
            }}
          />
          <p style={{ margin: 0, fontSize: "0.75rem", color: "#64748b" }}>
            Upload real county parcel GeoJSON for production. The bundled{" "}
            <strong>sample-parcels.geojson</strong> is seven fake lots in Forest
            Hills (75218) so the demo Excel rows turn <strong>red</strong> when
            matched—geometry is illustrative only.
          </p>
        </section>

        <section className="panel stack">
          <h2>2. Spreadsheet import</h2>
          <label htmlFor="upload-category">Dataset type</label>
          <select id="upload-category" defaultValue="new_construction_sold">
            <option value="new_construction_sold">
              New construction (sold)
            </option>
            <option value="new_construction_listed">
              New construction (listed)
            </option>
            <option value="land_comps_sold">Land comps (sold)</option>
            <option value="land_comps_listed">Land comps (listed)</option>
            <option value="houses_sold_1m_plus">Houses sold $1M+</option>
            <option value="houses_listed_1m_plus">Houses listed $1M+</option>
            <option value="crm_opportunity">CRM / opportunity (blue)</option>
          </select>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              const sel = document.getElementById(
                "upload-category"
              ) as HTMLSelectElement | null;
              if (file && sel)
                void applyUpload(file, sel.value as UploadCategory);
            }}
          />
          {spreadsheetImport && (
            <p style={{ margin: 0, fontSize: "0.8rem", fontWeight: 600 }}>
              Last import: {spreadsheetImport.fileName} —{" "}
              <span
                style={{
                  color:
                    spreadsheetImport.matched === 0 ? "#b91c1c" : "#15803d",
                }}
              >
                {spreadsheetImport.matched}/{spreadsheetImport.total} rows
                matched parcels
              </span>
            </p>
          )}
          <p style={{ margin: 0, fontSize: "0.72rem", color: "#64748b" }}>
            Browsers reset the file picker label to “No file chosen” after
            reading the file; use the import summary above to confirm it ran.
          </p>
          {uploadLog && <div className="notice">{uploadLog}</div>}
          {uploadWarn && (
            <div
              className={
                spreadsheetImport?.matched === 0 && spreadsheetImport.total > 0
                  ? "notice error"
                  : "notice warn"
              }
            >
              {uploadWarn}
            </div>
          )}
        </section>

        <section className="panel stack">
          <h2>3. Layers</h2>
          <label className="toggle">
            <input
              type="checkbox"
              checked={showCompNew}
              onChange={(e) => setShowCompNew(e.target.checked)}
            />
            Show new-construction comps (red)
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={showCompLand}
              onChange={(e) => setShowCompLand(e.target.checked)}
            />
            Show land comps (green)
          </label>
        </section>

        <section className="panel stack">
          <h2>4. Draw & filter</h2>
          <div className="toolbar">
            <button
              type="button"
              className={drawEnabled ? "secondary" : ""}
              onClick={() => setDrawEnabled((d) => !d)}
            >
              {drawEnabled ? "Stop drawing" : "Draw polygon"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setPolygon(null);
                setDrawEnabled(false);
                setDrawReset((n) => n + 1);
              }}
            >
              Clear shape
            </button>
          </div>
          <p style={{ margin: 0, fontSize: "0.75rem", color: "#64748b" }}>
            Click vertices on the map, then double-click the last point or
            press Enter to finish (Mapbox Draw).
          </p>

          <label htmlFor="mem-key">Saved filter key</label>
          <input
            id="mem-key"
            value={criteria.memoryKey}
            onChange={(e) =>
              setCriteria((c) => ({ ...c, memoryKey: e.target.value }))
            }
          />

          <div className="row">
            <div>
              <label>Max Zillow ($)</label>
              <input
                type="number"
                value={criteria.maxZillowValue}
                onChange={(e) =>
                  setCriteria((c) => ({
                    ...c,
                    maxZillowValue: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div>
              <label>Min lot (sq ft)</label>
              <input
                type="number"
                value={criteria.minLotSqft}
                onChange={(e) =>
                  setCriteria((c) => ({
                    ...c,
                    minLotSqft: Number(e.target.value),
                  }))
                }
              />
            </div>
          </div>
          <div>
            <label>Max year built (≤ qualifies)</label>
            <input
              type="number"
              value={criteria.maxYearBuilt}
              onChange={(e) =>
                setCriteria((c) => ({
                  ...c,
                  maxYearBuilt: Number(e.target.value),
                }))
              }
            />
          </div>
          <div className="row">
            <button
              type="button"
              disabled={!polygon || !features.length || filterRunning}
              onClick={runFilter}
            >
              {filterRunning ? "Running…" : "Run filter"}
            </button>
            <button type="button" className="secondary" onClick={clearFilterColors}>
              Clear filter paint
            </button>
          </div>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              saveFilter(criteria);
              setUploadLog(`Saved filter preset "${criteria.memoryKey}"`);
            }}
          >
            Save filter to browser
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              const loaded = loadFilter(criteria.memoryKey);
              if (loaded) setCriteria(loaded);
            }}
          >
            Load saved filter
          </button>
        </section>

        {results && (
          <section className="panel stack">
            <h2>5. Results</h2>
            <div className="results-summary">
              <span className="pill pass">Pass {results.pass.length}</span>
              <span className="pill review">
                Review {results.review.length}
              </span>
              <span className="pill fail">Fail {results.fail.length}</span>
            </div>
            <ResultList
              title="Pass (auto acquisition)"
              items={results.pass}
              onPick={setSelected}
            />
            <ResultList
              title="Review (yellow)"
              items={results.review}
              onPick={setSelected}
            />
            <ResultList
              title="Fail"
              items={results.fail}
              onPick={setSelected}
            />
          </section>
        )}
      </aside>

      <div className="map-wrap">
        <MapView
          parcels={parcelCollection}
          showCompNew={showCompNew}
          showCompLand={showCompLand}
          onParcelClick={(f) => setSelected(f)}
          onDrawComplete={setPolygon}
          drawEnabled={drawEnabled}
          drawReset={drawReset}
        />
        {selected && (
          <PropertySheet feature={selected} onClose={() => setSelected(null)} />
        )}
        {isReview && selected && (
          <div
            style={{
              position: "absolute",
              bottom: 16,
              left: 16,
              display: "flex",
              gap: 8,
              zIndex: 3,
            }}
          >
            <button type="button" onClick={() => promoteYellow(selected)}>
              Promote to acquisition
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => discardYellow(selected)}
            >
              Discard
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ResultList({
  title,
  items,
  onPick,
}: {
  title: string;
  items: ParcelFeature[];
  onPick: (f: ParcelFeature) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="list-block">
      <h4>{title}</h4>
      {items.slice(0, 40).map((f, i) => {
        const p = f.properties as Record<string, unknown>;
        const label = String(p.__address || p.__parcelId || `Parcel ${i}`);
        return (
          <button
            key={`${String(p.__parcelId)}-${i}`}
            type="button"
            className="linkish"
            onClick={() => onPick(f)}
          >
            {label}
          </button>
        );
      })}
      {items.length > 40 && (
        <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
          +{items.length - 40} more…
        </div>
      )}
    </div>
  );
}
