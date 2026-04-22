import * as XLSX from "xlsx";
import type { ParsedRow } from "../types";
import { guessAddressColumn, guessParcelIdColumn } from "./addresses";

function toNumber(v: unknown): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.replace(/[$,]/g, ""));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function pick(
  row: Record<string, unknown>,
  headers: string[],
  predicates: ((h: string) => boolean)[]
): unknown {
  for (const pred of predicates) {
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      if (!h) continue;
      if (pred(h.toLowerCase())) return row[h];
    }
  }
  return undefined;
}

function composeStreetWithMunicipality(
  row: Record<string, unknown>,
  headers: string[],
  street: string | undefined
): string | undefined {
  const s = street?.trim();
  if (!s) return undefined;
  const city = pick(row, headers, [
    (h) => h === "property city",
    (h) => h.endsWith(" city") && h.includes("property"),
    (h) => h === "city" && !h.includes("property"),
  ])?.toString().trim();
  const state = pick(row, headers, [
    (h) => h === "property state",
    (h) => h === "state",
  ])?.toString().trim();
  const zip = pick(row, headers, [
    (h) => h === "property zip",
    (h) => h.includes("zip"),
    (h) => h === "postal",
  ])?.toString().trim();
  const tail = [city, state, zip].filter(Boolean);
  if (!tail.length) return s;
  return `${s}, ${tail.join(" ")}`.replace(/\s+,/g, ",").trim();
}

function rowToParsed(
  row: Record<string, unknown>,
  headers: string[],
  addressCol: string | null,
  parcelCol: string | null
): ParsedRow {
  const streetOnly =
    (addressCol ? row[addressCol] : undefined)?.toString().trim() ||
    pick(row, headers, [
      (h) => h === "address",
      (h) => h.includes("address"),
      (h) => h.includes("site"),
    ])?.toString();

  const address =
    composeStreetWithMunicipality(row, headers, streetOnly) ?? streetOnly;

  const parcelId =
    (parcelCol ? row[parcelCol] : undefined)?.toString().trim() ||
    pick(row, headers, [
      (h) => h.includes("parcel"),
      (h) => h === "pin",
      (h) => h.includes("geo id"),
    ])?.toString();

  const lotSqft = toNumber(
    pick(row, headers, [
      (h) => (h.includes("lot") && h.includes("size")) || h === "lot size",
      (h) => h.includes("lot") && (h.includes("sq") || h.includes("sf")),
      (h) => h.includes("lotsize"),
      (h) => h === "lot sqft",
      (h) => h.includes("lot") && h.includes("acre"),
    ])
  );

  const zillowValue = toNumber(
    pick(row, headers, [
      (h) => h === "price" || h.endsWith(" price") || h.startsWith("price"),
      (h) => h.includes("zillow"),
      (h) => h.includes("zestimate"),
      (h) => h.includes("list price") || h.includes("sale price"),
      (h) => h.includes("value") && !h.includes("square"),
      (h) => h.includes("sold"),
      (h) => h.includes("list"),
    ])
  );

  const yearBuilt = toNumber(
    pick(row, headers, [
      (h) => h.includes("year") && h.includes("built"),
      (h) => h === "yr blt",
      (h) => h === "yearbuilt",
    ])
  );

  const neighborhood = pick(row, headers, [
    (h) => h.includes("neighborhood"),
    (h) => h.includes("subdivision"),
    (h) => h.includes("n\'hood"),
    (h) => h === "city",
  ])?.toString();

  const redfinUrl = pick(row, headers, [
    (h) => h.includes("redfin"),
    (h) => h.includes("url"),
    (h) => h.includes("link"),
  ])?.toString();

  return {
    address,
    parcelId,
    lotSqft,
    zillowValue,
    neighborhood,
    yearBuilt,
    redfinUrl,
    raw: row,
  };
}

export function parseWorkbook(file: ArrayBuffer): {
  rows: ParsedRow[];
  sheetName: string;
  addressColumn: string | null;
  parcelColumn: string | null;
} {
  const wb = XLSX.read(file, { type: "array" });
  const sheetName = wb.SheetNames[0] ?? "Sheet1";
  const sheet = wb.Sheets[sheetName]!;
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  if (!json.length) {
    return { rows: [], sheetName, addressColumn: null, parcelColumn: null };
  }
  const headers = Object.keys(json[0] ?? {});
  let addressColumn = guessAddressColumn(headers);
  let parcelColumn = guessParcelIdColumn(headers);

  if (!addressColumn) {
    addressColumn =
      headers.find((h) => h.toLowerCase().includes("addr")) ?? headers[0] ?? null;
  }

  const rows = json.map((r) =>
    rowToParsed(r, headers, addressColumn, parcelColumn)
  );

  return { rows, sheetName, addressColumn, parcelColumn };
}
