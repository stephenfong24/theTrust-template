import type { AssetAllocationTypeLookupItem } from "../api/lookupApi";

export const defaultTrustAllocationType = 1;

export function parseTrustAllocationType(value: unknown) {
  // Older browser drafts stored a label beginning with "Type N -".
  const numericValue = typeof value === "string"
    ? Number(/^Type (\d+)\s*-/.exec(value)?.[1] ?? value)
    : value;
  return typeof numericValue === "number" && Number.isInteger(numericValue) && numericValue >= 1 && numericValue <= 7
    ? numericValue
    : undefined;
}

export function mapTrustAllocationTypeLabels(items: AssetAllocationTypeLookupItem[]) {
  const labels = new Map<number, string>();
  for (const item of items) {
    const trustType = parseTrustAllocationType(/^AAC_([1-7])$/.exec(item.AssetAllocationCode)?.[1]);
    const label = item.AssetAllocationName?.trim();
    if (trustType === undefined || !label) continue;

    // Prefer an ID that matches the Trust rule. The code also supports different or missing IDs.
    if (item.AssetAllocationTypeID === trustType || !labels.has(trustType)) {
      labels.set(trustType, label);
    }
  }
  return labels;
}

export function getTrustAllocationTypeLabel(type: number | null | undefined, labels: ReadonlyMap<number, string>) {
  return type ? labels.get(type) ?? `Type ${type}` : "";
}
