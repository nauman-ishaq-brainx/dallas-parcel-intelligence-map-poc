import type { FilterCriteria, FilterResult } from "../types";

export interface ParcelAttributes {
  zillowValue?: number;
  lotSqft?: number;
  yearBuilt?: number;
}

/**
 * Rule-based three-tier scoring aligned with the scope document.
 * - pass: meets all thresholds.
 * - review: narrowly misses value or lot (close to qualifying); never for \"year clearly over\".
 * - fail: hard fail (year over max, far over value, far under lot).
 */
export function classifyParcel(
  attrs: ParcelAttributes,
  criteria: FilterCriteria
): FilterResult {
  const { maxZillowValue, minLotSqft, maxYearBuilt } = criteria;
  const value = attrs.zillowValue;
  const lot = attrs.lotSqft;
  const year = attrs.yearBuilt;

  const hasYear = year !== undefined && Number.isFinite(year);
  const hasValue = value !== undefined && Number.isFinite(value);
  const hasLot = lot !== undefined && Number.isFinite(lot);

  if (hasYear && (year as number) > maxYearBuilt) return "fail";

  if (hasValue && (value as number) > maxZillowValue * 1.1) return "fail";

  if (hasLot && (lot as number) < minLotSqft * 0.85) return "fail";

  const passValue = !hasValue || (value as number) <= maxZillowValue;
  const passLot = !hasLot || (lot as number) >= minLotSqft;
  const passYear = !hasYear || (year as number) <= maxYearBuilt;

  if (passValue && passLot && passYear) return "pass";

  const nearValue =
    hasValue &&
    (value as number) > maxZillowValue &&
    (value as number) <= maxZillowValue * 1.03;
  const nearLot =
    hasLot &&
    (lot as number) < minLotSqft &&
    (lot as number) >= minLotSqft * 0.9;

  if (nearValue || nearLot) return "review";

  return "fail";
}
