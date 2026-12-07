import { describe, expect, it } from "vitest";
import { getTrustAllocationTypeLabel, mapTrustAllocationTypeLabels, parseTrustAllocationType } from "./trustAllocationTypes";

describe("Trust allocation types", () => {
  it("keeps lookup order and Trust rule numbers when lookup IDs differ or are missing", () => {
    const labels = mapTrustAllocationTypeLabels([
      { AssetAllocationTypeID: 1, AssetAllocationCode: "AAC_6", AssetAllocationName: "Custom shares" },
      { AssetAllocationCode: "AAC_1", AssetAllocationName: "Single beneficiary" },
      { AssetAllocationTypeID: 7, AssetAllocationCode: "AAC_7", AssetAllocationName: "Trustee Company" }
    ]);

    expect([...labels.keys()]).toEqual([6, 1, 7]);
    expect(getTrustAllocationTypeLabel(6, labels)).toBe("Custom shares");
    expect(getTrustAllocationTypeLabel(1, labels)).toBe("Single beneficiary");
    expect(getTrustAllocationTypeLabel(7, labels)).toBe("Trustee Company");
    expect(getTrustAllocationTypeLabel(4, labels)).toBe("Type 4");
  });

  it("prefers a row with the matching ID when a lookup code appears twice", () => {
    const labels = mapTrustAllocationTypeLabels([
      { AssetAllocationTypeID: 8, AssetAllocationCode: "AAC_1", AssetAllocationName: "Duplicate" },
      { AssetAllocationTypeID: 1, AssetAllocationCode: "AAC_1", AssetAllocationName: "Single beneficiary" }
    ]);

    expect(getTrustAllocationTypeLabel(1, labels)).toBe("Single beneficiary");
  });

  it("restores numeric selections and labels from older drafts", () => {
    expect(parseTrustAllocationType(7)).toBe(7);
    expect(parseTrustAllocationType("Type 3 - Saved label")).toBe(3);
    expect(parseTrustAllocationType("Type 8 - Unsupported")).toBeUndefined();
  });
});
