import type { BenefitTier, CommissionTier, FeeRule, MatrixTier, TrustPlan, TrustPlanRequestDto } from "../types/trustPlan";
import { toReferenceCode } from "./masterData";

const staticFeeTypes = ["Setup Fee", "Admin Fee", "Processing Fee"] as const;

export function buildTrustPlanPayload(plan: TrustPlan): TrustPlanRequestDto {
  return {
    generatedAt: new Date().toISOString(),
    steps: {
      step1BasicInformation: {
        productName: plan.basicInfo.productName,
        referencePrefix: plan.basicInfo.referencePrefix.trim().toUpperCase(),
        productCategory: plan.basicInfo.productCategory,
        productDescription: plan.basicInfo.productDescription,
        minimumPlacement: toPayloadNumber(plan.basicInfo.minimumPlacement),
        placementIncrement: toNullablePayloadNumber(plan.basicInfo.placementIncrement),
        maximumPlacement: getNullableMaximum(plan.basicInfo.noMaximum, plan.basicInfo.maximumPlacement),
        fundManagementPeriod: toPayloadNumber(plan.basicInfo.fundManagementPeriod),
        fundManagementPeriodUnit: toReferenceCode(plan.basicInfo.fundManagementPeriodUnit),
        productStatus: toReferenceCode(plan.basicInfo.productStatus),
        executionRanks: plan.basicInfo.executionRanks
      },
      step2PaymentAndFees: {
        paymentConfig: {
          paymentFrequency: toReferenceCode(plan.paymentConfig.paymentFrequency)
        },
        fees: createStaticFeeRules(plan.fees).map(toFeePayload)
      },
      step3TenureAndWithdrawal: createTenurePayload(plan),
      step4DividendReturn: createDividendPayload(plan),
      step5DividendPayout: {
        payoutFrequency: toReferenceCode(plan.payoutConfig.payoutFrequency),
        calculationStart: toReferenceCode(plan.payoutConfig.calculationStart),
        allowDividendRedeposit: plan.payoutConfig.allowDividendRedeposit
      },
      step6BonusConfiguration: createBonusPayload(plan),
      step7CommissionConfiguration: createCommissionPayload(plan),
      step8CommissionRules: {
        calculationBasis: "GROSS_PLACEMENT_AMOUNT",
        rankDetermination: "RANK_AT_COMPLETED"
      },
      step9ComplimentaryBenefits: createBenefitsPayload(plan)
    }
  };
}

export function getNullableMaximum(noMaximum: boolean, maximumPlacement?: number): number | null {
  return noMaximum ? null : maximumPlacement ?? null;
}

export function createStaticFeeRules(fees: FeeRule[] = []): FeeRule[] {
  return staticFeeTypes.map((feeType) => {
    const existing = fees.find((fee) => fee.feeType === feeType);
    return existing ?? { id: `FEE-${toReferenceCode(feeType)}`, feeType, rateType: "Percentage", value: 0, chargeTiming: "Upon Creation" };
  });
}

function createTenurePayload(plan: TrustPlan): TrustPlanRequestDto["steps"]["step3TenureAndWithdrawal"] {
  return {
    lockInPeriod: plan.tenureConfig.lockInPeriod,
    lockInPeriodUnit: toReferenceCode(plan.tenureConfig.lockInPeriodUnit),
    allowEarlyWithdrawal: plan.tenureConfig.allowEarlyWithdrawal,
    ...(plan.tenureConfig.allowEarlyWithdrawal
      ? {
          earlyWithdrawalFeeType: toReferenceCode(plan.tenureConfig.earlyWithdrawalFeeType),
          earlyWithdrawalFeeValue: plan.tenureConfig.earlyWithdrawalFeeValue
        }
      : {})
  };
}

function createBonusPayload(plan: TrustPlan): TrustPlanRequestDto["steps"]["step6BonusConfiguration"] {
  if (!plan.hasBonusReturn) return { hasBonusReturn: false };
  return {
    hasBonusReturn: true,
    bonusRules: plan.bonusRules.map(({ id: _id, ...rule }) => ({
      ...rule,
      triggerType: toReferenceCode(rule.triggerType),
      bonusRateType: toReferenceCode(rule.bonusRateType),
      bonusValue: toPayloadNumber(rule.bonusValue),
      calculationBasis: toReferenceCode(rule.calculationBasis),
      payoutTiming: toReferenceCode(rule.payoutTiming)
    }))
  };
}

function requiredNumber(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) throw new Error("A required number is missing.");
  return value;
}

function createDividendPayload({ returnConfig: config, basicInfo }: TrustPlan): TrustPlanRequestDto["steps"]["step4DividendReturn"] {
  if (config.method === "Investment + Period Tier Rate") {
    const years = basicInfo.fundManagementPeriodUnit === "Years" ? basicInfo.fundManagementPeriod : undefined;
    return {
      method: "INVESTMENT_PERIOD_TIER_RATE",
      matrixTiers: config.matrixTiers.map(tier => toMatrixTierPayload(tier, years))
    };
  }
  if (config.method !== "Fixed Rate") throw new Error("Unsupported dividend method.");
  if (config.fixedRate.calculationBasis !== "Original Investment Amount") throw new Error("Unsupported fixed rate calculation basis.");
  return {
    method: "FIXED_RATE",
    fixedRate: { annualRate: requiredNumber(config.fixedRate.annualRate), calculationBasis: "ORIGINAL_INVESTMENT_AMOUNT" }
  };
}

function createCommissionPayload({ commissionConfig: config }: TrustPlan): TrustPlanRequestDto["steps"]["step7CommissionConfiguration"] {
  if (!config.enabled) return { enabled: false };
  if (config.method === "One-Off Commission") {
    return { enabled: true, method: "ONE_OFF_COMMISSION", oneOff: { tiers: config.oneOff.tiers.map(toCommissionTierPayload) } };
  }
  if (config.method !== "Hybrid Commission") throw new Error("Unsupported commission method.");
  return {
    enabled: true,
    method: "HYBRID_COMMISSION",
    hybrid: {
      phases: config.hybrid.phases.map((phase) => {
        const method = toReferenceCode(phase.commissionMethod);
        if (method !== "ONE_OFF_COMMISSION" && method !== "MONTHLY_RECURRING_COMMISSION") {
          throw new Error("Unsupported hybrid phase method.");
        }
        return {
          fromYear: requiredNumber(phase.fromYear),
          toYear: requiredNumber(phase.toYear),
          commissionMethod: method,
          tiers: phase.tiers.map(toCommissionTierPayload)
        };
      })
    }
  };
}

function createBenefitsPayload(plan: TrustPlan): TrustPlanRequestDto["steps"]["step9ComplimentaryBenefits"] {
  if (!plan.hasComplimentaryBenefits) return { hasComplimentaryBenefits: false };
  return {
    hasComplimentaryBenefits: true,
    benefits: plan.benefits.map(toBenefitPayload)
  };
}

function toFeePayload(fee: FeeRule) {
  return {
    feeType: toReferenceCode(fee.feeType),
    rateType: toReferenceCode(fee.rateType),
    value: toPayloadNumber(fee.value),
    chargeTiming: toReferenceCode(fee.chargeTiming)
  };
}

function toMatrixTierPayload(tier: MatrixTier, years?: number) {
  return {
    minimumPlacement: toPayloadNumber(tier.minimumPlacement),
    maximumPlacement: getNullableMaximum(tier.noMaximum, tier.maximumPlacement),
    yearlyRates: Object.fromEntries(Object.entries(tier.yearlyRates)
      .filter(([year]) => years === undefined || Number(year) <= years)
      .map(([year, rate]) => [year, requiredNumber(rate)]))
  };
}

function toCommissionTierPayload(tier: CommissionTier) {
  return {
    rank: tier.rank,
    commissionType: tier.commissionType,
    rate: requiredNumber(tier.rate)
  };
}

function toBenefitPayload(benefit: BenefitTier) {
  return {
    minimumPlacement: toPayloadNumber(benefit.minimumPlacement),
    maximumPlacement: getNullableMaximum(benefit.noMaximum, benefit.maximumPlacement),
    benefitName: benefit.benefitName,
    benefitValue: toPayloadNumber(benefit.benefitValue),
    fulfilmentMethod: toReferenceCode(benefit.fulfilmentMethod)
  };
}

function toPayloadNumber(value: number | undefined): number {
  return Number(value ?? 0);
}

function toNullablePayloadNumber(value: number | undefined): number | null {
  if (value === undefined) return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

