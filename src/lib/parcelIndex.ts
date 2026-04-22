import { normalizeAddress, scoreAddressMatch } from "./addresses";
import type { ParcelFeature } from "../types";

function parcelAddressFromProps(p: Record<string, unknown>): string {
  const candidates = [
    p.ADDRESS,
    p.address,
    p.SITE_ADDRESS,
    p.SITE_ADDR,
    p.PropAddress,
    p.MAIL_ADD,
    p.STREET,
    p.FULLADDRESS,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }
  return "";
}

function parcelIdFromProps(p: Record<string, unknown>): string {
  const candidates = [
    p.PARCEL_ID,
    p.PARCELID,
    p.PIN,
    p.GeoID,
    p.GEO_ID,
    p.ACCOUNT,
    p.OBJECTID,
    p.FID,
  ];
  for (const c of candidates) {
    if (c === null || c === undefined) continue;
    const s = String(c).trim();
    if (s) return s;
  }
  return "";
}

function lotFromProps(p: Record<string, unknown>): number | undefined {
  const keys = [
    "LOT_SQFT",
    "LOTSF",
    "lot_sqft",
    "Lot_SF",
    "LOT_SIZE",
    "Shape_Area",
  ];
  for (const k of keys) {
    const v = p[k];
    const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) {
      if (k === "Shape_Area" && n > 1e7) continue;
      return n;
    }
  }
  return undefined;
}

function yearFromProps(p: Record<string, unknown>): number | undefined {
  for (const k of ["YEAR_BUILT", "year_built", "YearBuilt", "YR_BLT"]) {
    const v = p[k];
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n) && n > 1700 && n < 2100) return n;
  }
  return undefined;
}

export interface IndexedParcel {
  feature: ParcelFeature;
  index: number;
  parcelId: string;
  addressNorm: string;
  addressDisplay: string;
}

export function indexParcels(features: ParcelFeature[]): {
  list: IndexedParcel[];
  byParcelId: Map<string, IndexedParcel>;
  byAddressNorm: Map<string, IndexedParcel[]>;
} {
  const list: IndexedParcel[] = [];
  const byParcelId = new Map<string, IndexedParcel>();
  const byAddressNorm = new Map<string, IndexedParcel[]>();

  features.forEach((f, index) => {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const addressDisplay = parcelAddressFromProps(p);
    const parcelId = parcelIdFromProps(p) || `idx-${index}`;
    const addressNorm = normalizeAddress(addressDisplay);

    const ip: IndexedParcel = {
      feature: f,
      index,
      parcelId,
      addressNorm,
      addressDisplay,
    };
    list.push(ip);
    if (!byParcelId.has(parcelId)) byParcelId.set(parcelId, ip);
    if (addressNorm) {
      const g = byAddressNorm.get(addressNorm) ?? [];
      g.push(ip);
      byAddressNorm.set(addressNorm, g);
    }
  });

  return { list, byParcelId, byAddressNorm };
}

export function attachBaseProps(
  feature: ParcelFeature,
  index?: number
): ParcelFeature {
  const p = { ...(feature.properties ?? {}) } as Record<string, unknown>;
  const fromFile = parcelIdFromProps(p);
  p.__parcelId =
    fromFile || (index !== undefined ? `idx-${index}` : "");
  p.__address = parcelAddressFromProps(p);
  const lot = lotFromProps(p);
  const year = yearFromProps(p);
  p.__lotSqft = lot ?? p.__lotSqft;
  p.__yearBuilt = year ?? p.__yearBuilt;
  return { ...feature, properties: p };
}

export function bestAddressMatch(
  index: ReturnType<typeof indexParcels>,
  address: string
): IndexedParcel | null {
  const n = normalizeAddress(address);
  if (!n) return null;
  const exact = index.byAddressNorm.get(n)?.[0];
  if (exact) return exact;
  let best: { ip: IndexedParcel; score: number } | null = null;
  for (const ip of index.list) {
    const s = scoreAddressMatch(address, ip.addressDisplay);
    if (s === 1) return ip;
    if (s > (best?.score ?? 0)) best = { ip, score: s };
  }
  return best && best.score >= 0.85 ? best.ip : null;
}

export function findRowMatch(
  index: ReturnType<typeof indexParcels>,
  row: { parcelId?: string; address?: string }
): IndexedParcel | null {
  if (row.parcelId) {
    const id = String(row.parcelId).trim();
    const byId = index.byParcelId.get(id);
    if (byId) return byId;
    const loose = index.list.find(
      (ip) => ip.parcelId.replace(/\D/g, "") === id.replace(/\D/g, "")
    );
    if (loose) return loose;
  }
  if (row.address) return bestAddressMatch(index, row.address);
  return null;
}
