import type { FilterCriteria } from "../types";

const STORAGE_KEY = "dallas-parcel-intelligence.filters.v1";

type Stored = Record<string, FilterCriteria>;

function readAll(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Stored;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function loadFilter(memoryKey: string): FilterCriteria | null {
  const all = readAll();
  const row = all[memoryKey];
  if (!row) return null;
  return {
    maxZillowValue: Number(row.maxZillowValue),
    minLotSqft: Number(row.minLotSqft),
    maxYearBuilt: Number(row.maxYearBuilt),
    memoryKey: String(row.memoryKey || memoryKey),
  };
}

export function saveFilter(criteria: FilterCriteria): void {
  const all = readAll();
  all[criteria.memoryKey] = { ...criteria };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}
