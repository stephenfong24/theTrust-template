import { expect, it } from "vitest";
import type { TrustApplicationDetail, TrustApplicationListItem } from "../api/trustApplicationApi";
import { mapTrustApplicationViewDetail } from "../pages/TrustListingPage";
import { originalPlan, placementError, planError } from "./trustApplicationPlan";

const detail = {
  ProductCode: "historic", TrustID: 11, ApplicationStatus: "COMPLETED",
  TrustPlan: {
    ProductCode: "historic", ProductName: "Historical plan", ProductCategory: "T", ProductStatus: "INACTIVE",
    MinimumPlacement: 100000, MaximumPlacement: null, PlacementIncrement: 10000,
    FundManagementPeriod: 2, FundManagementPeriodUnit: "YEARS", ReturnMethod: "FIXED_RATE",
    PayoutFrequency: "MONTHLY", CalculationStart: "FROM_COMMENCEMENT_DATE", AllowDividendRedeposit: false
  }
} as TrustApplicationDetail;
const flexi = { ...originalPlan(detail)!, productName: "Flexi+", productStatus: "DRAFT" };
const offset = { ...flexi, minimumPlacement: 15000, maximumPlacement: 35000 };

it.each([
  [flexi, [100000, 110000, 250000, 1000000], [90000, 105000]],
  [offset, [15000, 25000, 35000], [20000, 45000]],
  [{ ...offset, minimumPlacement: 0.1, placementIncrement: 0.2 }, [0.1, 0.3, 100.1], [0.2, 0.29, 0.301]],
  [{ ...offset, placementIncrement: null }, [15000.01, 17000.99], [15000.001, 35000.01]]
] as const)("validates amounts in integer sen for %j", (plan, valid, invalid) => {
  for (const amount of valid) expect(placementError(String(amount), plan)).toBe("");
  for (const amount of [...invalid, "", "NaN", "1e5", "-1", "0"]) expect(placementError(String(amount), plan)).toBeTruthy();
});
it("distinguishes missing values from explicit zero and false", () => {
  for (const change of [{ minimumPlacement: null }, { maximumPlacement: undefined }, { placementIncrement: -1 }, { allowDividendRedeposit: undefined }])
    expect(planError({ ...offset, ...change })).toBeTruthy();
  expect(planError({ ...offset, minimumPlacement: 0, placementIncrement: 0 })).toBe("");
});
it("renders only supplied historical configuration and labels", () => {
  expect(originalPlan(detail)).toMatchObject({ productStatus: "INACTIVE", payoutFrequency: "MONTHLY", calculationStart: "FROM_COMMENCEMENT_DATE", returnMethod: "FIXED_RATE" });
  const view = (data: TrustApplicationDetail) => mapTrustApplicationViewDetail(data, {} as TrustApplicationListItem, new Map(), new Map()).trustPlanInfo.map(item => item.value);
  expect(view(detail)).toEqual(expect.arrayContaining(["Historical plan", "Fixed Rate", "Monthly", "From Commencement Date", "No Maximum", "No"]));
  expect(view({ ...detail, TrustPlan: { ReturnMethod: "INVESTMENT_PERIOD_TIER_RATE" } })).toContain("Investment + Period Tier Rate");
  const missing = view({ ...detail, TrustPlan: null });
  for (const fallback of ["No Maximum", "No", "Active", "RM 0.00"]) expect(missing).not.toContain(fallback);
});
