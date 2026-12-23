import type { CommissionPhase, CommissionTier, TrustPlan, TrustPlanStatus } from "../types/trustPlan";

export const draftNotice = "Trust Plans using Fixed Rate Dividend or Hybrid Commission must remain in Draft status until the calculation engines are ready.";

export function requiresDraft(plan: TrustPlan) {
  return plan.returnConfig.method === "Fixed Rate" ||
    (plan.commissionConfig.enabled && plan.commissionConfig.method === "Hybrid Commission");
}

export function draftError(plan: TrustPlan, originalStatus?: TrustPlanStatus) {
  if (!requiresDraft(plan)) return;
  if (originalStatus === "Active") return "An existing Active plan cannot switch to Fixed Rate Dividend or Hybrid Commission, even when changing its status to Draft.";
  if (plan.basicInfo.productStatus !== "Draft") return draftNotice;
}

export function rateError(rate?: number) {
  if (rate === undefined) return "is required.";
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return "must be between 0% and 100%.";
  if (Number(rate.toFixed(4)) !== rate) return "must have at most four decimal places.";
}

export function formatPercent(value?: number) {
  return value === undefined ? "-" : `${value.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%`;
}

export function sumRates(tiers: CommissionTier[]) {
  return tiers.reduce((sum, tier) => sum + Math.round((tier.rate ?? 0) * 10000), 0) / 10000;
}

export function getHybridRateLabel(method: string) {
  if (method === "Monthly Recurring Commission") return "Monthly Rate (%)";
  return method === "One-Off Commission" ? "One-Off Rate (%)" : "Rate (%)";
}

export function commissionPeriod(phases: CommissionPhase[]) {
  return phases.reduce((end, phase) => Math.max(end, phase.toYear ?? 0), 0);
}

export function nextPhase(phases: CommissionPhase[], id: string): CommissionPhase {
  const year = commissionPeriod(phases) + 1;
  return { id, fromYear: year, toYear: year, commissionMethod: "One-Off Commission", tiers: [] };
}

function tierErrors(tiers: CommissionTier[], ranks: string[]) {
  if (!tiers.length) return ["Add at least one commission tier."];
  const errors: string[] = [];
  const seen = new Set<string>();
  tiers.forEach(({ rank, commissionType, rate }, index) => {
    const label = `Tier ${index + 1}`;
    if (!rank || !ranks.includes(rank)) errors.push(`${label}: Select a valid commission rank.`);
    else if (seen.has(rank)) errors.push(`${label}: Duplicate rank ${rank}.`);
    seen.add(rank);
    if (commissionType !== "PERSONAL" && commissionType !== "OVERRIDING") errors.push(`${label}: Select Personal or Overriding.`);
    const error = rateError(rate);
    if (error) errors.push(`${label}: Commission rate ${error}`);
  });
  return errors;
}

export const hybridCommissionMethodOptions = ["One-Off Commission", "Monthly Recurring Commission"];

export function commissionErrors(config: TrustPlan["commissionConfig"], ranks: string[]) {
  if (!config.enabled) return [];
  if (config.method === "One-Off Commission") return tierErrors(config.oneOff.tiers, ranks);
  if (config.method !== "Hybrid Commission") return ["Select a supported commission method."];

  const phases = config.hybrid?.phases ?? [];
  const errors: string[] = [];
  if (phases.length < 2) errors.push("Hybrid Commission requires at least two phases.");
  for (const method of hybridCommissionMethodOptions) {
    if (!phases.some(phase => phase.commissionMethod === method)) errors.push(`Add at least one ${method} phase.`);
  }
  const ordered = phases.map((phase, index) => ({ phase, index }))
    .sort((a, b) => (a.phase.fromYear ?? 0) - (b.phase.fromYear ?? 0));
  ordered.forEach(({ phase, index }, position) => {
    const { fromYear, toYear, commissionMethod, tiers } = phase;
    const add = (message: string) => errors.push(`Phase ${index + 1}: ${message}`);
    if (!hybridCommissionMethodOptions.includes(commissionMethod)) add("Select One-Off or Monthly Recurring Commission.");
    if (fromYear === undefined || !Number.isInteger(fromYear) || fromYear < 1) add("From Year must be a whole number starting at 1.");
    if (toYear === undefined || !Number.isInteger(toYear)) add("To Year must be a whole number.");
    if (fromYear !== undefined && toYear !== undefined) {
      if (toYear < fromYear) add("To Year cannot be less than From Year.");
      if (commissionMethod === "One-Off Commission" && fromYear !== toYear) add("One-Off Commission must cover one year only.");
      const previousEnd = ordered[position - 1]?.phase.toYear;
      if (!position && fromYear !== 1) add("The first phase must start in Year 1.");
      if (previousEnd !== undefined && fromYear <= previousEnd) add("Commission phases cannot overlap.");
      if (previousEnd !== undefined && fromYear > previousEnd + 1) add("Commission phases cannot contain gaps.");
    }
    tierErrors(tiers, ranks).forEach(add);
  });
  return errors;
}
