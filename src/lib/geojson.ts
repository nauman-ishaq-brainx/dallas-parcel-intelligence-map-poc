import type { FeatureCollection } from "geojson";
import type { ParcelFeature, ParcelGeometry } from "../types";
import { attachBaseProps } from "./parcelIndex";

export function parseGeoJSONText(text: string): FeatureCollection<ParcelGeometry> {
  const parsed = JSON.parse(text) as FeatureCollection<ParcelGeometry>;
  if (!parsed || parsed.type !== "FeatureCollection" || !Array.isArray(parsed.features)) {
    throw new Error("Invalid GeoJSON: expected a FeatureCollection.");
  }
  return parsed;
}

export function prepareParcels(
  fc: FeatureCollection<ParcelGeometry>
): ParcelFeature[] {
  return fc.features.map((f, index) =>
    attachBaseProps(
      {
        ...f,
        type: "Feature",
        geometry: f.geometry,
        properties: { ...(f.properties as object) },
      } as ParcelFeature,
      index
    )
  );
}

export function clearPocProps(f: ParcelFeature): ParcelFeature {
  const p = { ...(f.properties ?? {}) } as Record<string, unknown>;
  delete p.__poc_comp;
  delete p.__poc_acquisition;
  delete p.__poc_filter;
  delete p.__intel;
  return { ...f, properties: p };
}

export function setPoc(
  f: ParcelFeature,
  patch: Partial<{
    comp: "" | "new" | "land";
    acquisition: boolean;
    filter: "" | "pass" | "review" | "fail";
    intel: Record<string, unknown>;
  }>
): ParcelFeature {
  const p = { ...(f.properties ?? {}) } as Record<string, unknown>;
  if (patch.comp !== undefined) {
    if (patch.comp) p.__poc_comp = patch.comp;
    else delete p.__poc_comp;
  }
  if (patch.acquisition !== undefined) {
    p.__poc_acquisition = patch.acquisition ? "1" : "";
    if (!patch.acquisition) delete p.__poc_acquisition;
  }
  if (patch.filter !== undefined) {
    if (patch.filter) p.__poc_filter = patch.filter;
    else delete p.__poc_filter;
  }
  if (patch.intel !== undefined) {
    if (patch.intel && Object.keys(patch.intel).length)
      p.__intel = JSON.stringify(patch.intel);
    else delete p.__intel;
  }
  return { ...f, properties: p };
}
