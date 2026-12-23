import type { TrustApplicationDetail, TrustApplicationPlanDetail } from "../api/trustApplicationApi";
import { trustPlanApi, type TrustProductListItem } from "../api/trustPlanApi";
import { formatMasterDisplayText } from "./masterData";

export function formatPlacement(value?: number | null) {
  return typeof value === "number" && Number.isFinite(value)
    ? `RM ${value.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "Unavailable";
}

function sen(input: unknown) {
  if (typeof input !== "number" && typeof input !== "string") return null;
  const amount = String(input);
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(amount)) return null;
  const [whole, fraction = ""] = amount.split(".");
  const cents = Number(whole + fraction.padEnd(2, "0"));
  // Step 2 sends a JSON number. Reject amounts that would lose precision in transit.
  const decimal = Number(whole || 0) + "." + fraction.padEnd(2, "0");
  return Number.isSafeInteger(cents) && Number(amount).toFixed(2) === decimal ? cents : null;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function mapPlan(plan: TrustApplicationPlanDetail & Pick<TrustProductListItem, "ProductCategoryName">) {
  return {
    productCode: text(plan.ProductCode),
    productName: text(plan.ProductName),
    productCategory: text(plan.ProductCategoryName) || text(plan.ProductCategory),
    minimumPlacement: plan.MinimumPlacement,
    maximumPlacement: plan.MaximumPlacement,
    placementIncrement: plan.PlacementIncrement,
    productStatus: text(plan.ProductStatus),
    payoutFrequency: text(plan.PayoutFrequency),
    returnMethod: text(plan.ReturnMethod),
    calculationStart: plan.CalculationStart,
    allowDividendRedeposit: plan.AllowDividendRedeposit,
    period: plan.FundManagementPeriod,
    unit: text(plan.FundManagementPeriodUnit)
  };
}

export type ApplicationTrustPlanOption = ReturnType<typeof mapPlan>;

export function planPeriod(plan: ApplicationTrustPlanOption) {
  return plan.period && plan.unit ? `${plan.period} ${formatMasterDisplayText(plan.unit)}` : "";
}

export function planError(plan?: ApplicationTrustPlanOption) {
  if (!plan?.productCode || !plan.productName) return "The selected Trust Plan is unavailable.";
  const { minimumPlacement: min, maximumPlacement: max, placementIncrement: increment } = plan;
  const valid = (value: unknown): value is number => typeof value === "number" && sen(value) !== null;
  if (!valid(min) || (max !== null && (!valid(max) || max < min)) || (increment != null && !valid(increment)))
    return "The Trust Plan placement configuration is missing or invalid.";
  if (typeof plan.allowDividendRedeposit !== "boolean") return "The Trust Plan dividend redeposit configuration is unavailable.";
  if (!plan.payoutFrequency || !plan.returnMethod || !Number.isInteger(plan.period) || !plan.period || plan.period < 0 || !plan.unit)
    return "The Trust Plan period or dividend configuration is unavailable.";
  return "";
}

export function placementError(input: string, plan: ApplicationTrustPlanOption) {
  const config = planError(plan);
  if (config) return config;
  if (!input) return "Trust Asset Amount is required.";
  const amount = sen(input);
  if (!amount) return "Enter a positive amount with up to two decimal places.";
  const min = sen(plan.minimumPlacement)!;
  const max = sen(plan.maximumPlacement);
  const increment = sen(plan.placementIncrement);
  if (amount < min) return `Minimum placement is ${formatPlacement(plan.minimumPlacement)}.`;
  if (max !== null && amount > max) return `Maximum placement is ${formatPlacement(plan.maximumPlacement)}.`;
  if (increment && (amount - min) % increment)
    return `Amounts above ${formatPlacement(plan.minimumPlacement)} must be in increments of ${formatPlacement(plan.placementIncrement)}.`;
  return "";
}

export function originalPlan(detail: TrustApplicationDetail) {
  const code = text(detail.ProductCode);
  return code && detail.TrustPlan && text(detail.TrustPlan.ProductCode) === code ? mapPlan(detail.TrustPlan) : undefined;
}

export async function loadEligiblePlans() {
  const plans = new Map<string, ApplicationTrustPlanOption>();
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const result = await trustPlanApi.getTrustProductList({ ForApplication: true, Status: "ACTIVE", Page: page, PageSize: 100 });
    if (!Number.isSafeInteger(result?.TotalPages) || result.TotalPages < 0 || !Array.isArray(result.Records) ||
        (result.CurrentPage != null && result.CurrentPage !== page))
      throw new Error("Invalid eligible Trust Plan response.");
    pages = Math.max(pages, result.TotalPages);
    for (const item of result.Records) {
      if (text(item?.ProductStatus).toUpperCase() !== "ACTIVE") continue;
      const plan = mapPlan(item);
      if (!plan.productCode || !plan.productName) throw new Error("Missing eligible Trust Plan information.");
      if (!plans.has(plan.productCode)) plans.set(plan.productCode, plan);
    }
  }
  return [...plans.values()];
}
