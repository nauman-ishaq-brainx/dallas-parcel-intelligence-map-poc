const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(tx|texas)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();

export function normalizeAddress(input: string | undefined | null): string {
  if (!input || typeof input !== "string") return "";
  return norm(input);
}

export function scoreAddressMatch(a: string, b: string): number {
  const x = normalizeAddress(a);
  const y = normalizeAddress(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.85;
  return 0;
}

export function guessAddressColumn(headers: string[]): string | null {
  const lower = headers.map((h) => h.toLowerCase());
  const preferred = [
    "address",
    "site address",
    "property address",
    "full address",
    "street address",
    "mailing address",
  ];
  for (const p of preferred) {
    const idx = lower.findIndex((h) => h.includes(p) || p.includes(h));
    if (idx >= 0) return headers[idx] ?? null;
  }
  for (let i = 0; i < lower.length; i++) {
    if (lower[i]?.includes("addr")) return headers[i] ?? null;
  }
  return null;
}

export function guessParcelIdColumn(headers: string[]): string | null {
  const lower = headers.map((h) => h.toLowerCase());
  const keys = [
    "parcel id",
    "parcelid",
    "pin",
    "parcel_number",
    "parcel no",
    "account",
    "geo id",
    "geoid",
  ];
  for (const k of keys) {
    const idx = lower.findIndex((h) => h === k || h.includes(k));
    if (idx >= 0) return headers[idx] ?? null;
  }
  return null;
}
