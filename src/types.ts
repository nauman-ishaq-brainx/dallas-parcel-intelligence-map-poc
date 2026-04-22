import type { Feature, FeatureCollection, Polygon, MultiPolygon } from "geojson";

export type UploadCategory =
  | "new_construction_sold"
  | "new_construction_listed"
  | "land_comps_sold"
  | "land_comps_listed"
  | "houses_sold_1m_plus"
  | "houses_listed_1m_plus"
  | "crm_opportunity";

export type ParcelGeometry = Polygon | MultiPolygon;

export type ParcelFeature = Feature<ParcelGeometry> & {
  id?: string | number;
  properties: Record<string, unknown>;
};

export type ParcelCollection = FeatureCollection<ParcelGeometry>;

export type FilterResult = "pass" | "review" | "fail" | null;

export type CompLayer = "newConstruction" | "landSale";

export interface ParsedRow {
  address?: string;
  parcelId?: string;
  lotSqft?: number;
  zillowValue?: number;
  neighborhood?: string;
  yearBuilt?: number;
  redfinUrl?: string;
  raw: Record<string, unknown>;
}

export interface FilterCriteria {
  maxZillowValue: number;
  minLotSqft: number;
  maxYearBuilt: number;
  /** Key used for saving filter memory in localStorage */
  memoryKey: string;
}

export const DEFAULT_FILTER: FilterCriteria = {
  maxZillowValue: 1_000_000,
  minLotSqft: 5_000,
  maxYearBuilt: 2019,
  memoryKey: "default",
};
