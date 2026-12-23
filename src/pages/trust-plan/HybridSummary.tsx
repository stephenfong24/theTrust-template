import type { CommissionPhase, TrustPlan } from "../../types/trustPlan";
import { commissionPeriod, formatPercent, sumRates } from "../../utils/trustPlanRules";

export function CommissionPeriods({ plan }: { plan: TrustPlan }) {
  const years = commissionPeriod(plan.commissionConfig.hybrid.phases);
  const { fundManagementPeriod: period, fundManagementPeriodUnit: unit } = plan.basicInfo;
  const extendsBeyond = period !== undefined && years * 12 > period * (unit === "Years" ? 12 : 1);
  return (
    <div className="grid gap-2 rounded-lg bg-soft p-4 text-sm text-textSecondary sm:grid-cols-2">
      <span>Fund Management Period: <strong>{period} {unit}</strong></span>
      <span>Commission Period: <strong>{years ? `${years} ${years === 1 ? "Year" : "Years"}` : "-"}</strong></span>
      {extendsBeyond && <p className="sm:col-span-2">The configured commission period extends beyond the fund management period.</p>}
    </div>
  );
}

export function HybridPhaseSummary({ phase }: { phase: CommissionPhase }) {
  const monthly = phase.commissionMethod === "Monthly Recurring Commission";
  if (!monthly && phase.commissionMethod !== "One-Off Commission") return null;
  return (
    <div className="flex justify-between gap-4 rounded-lg bg-soft p-4 text-sm font-semibold text-textSecondary">
      <span>Maximum Total {monthly ? "Monthly" : "One-Off"} Commission</span>
      <span className="text-textPrimary">{formatPercent(sumRates(phase.tiers))}</span>
    </div>
  );
}
