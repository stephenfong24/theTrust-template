// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyError } from "../../services/notificationService";
import { TrustPlanForm } from "./TrustPlanForm";
import { TrustPlanList } from "./TrustPlanList";
import { mapTrustProductDetailsToPlan as mapPlan } from "../../utils/trustPlanDetailsMapper";
import { buildTrustPlanPayload } from "../../utils/trustPlanPayload";
import { commissionErrors, draftError, formatPercent, nextPhase, rateError, sumRates } from "../../utils/trustPlanRules";

const api = vi.hoisted(() => ({
  getTrustProductDetails: vi.fn(), getTrustProductList: vi.fn(), updateTrustPlan: vi.fn(), createTrustPlan: vi.fn()
}));
vi.mock("../../api/trustPlanApi", async importOriginal => ({
  ...await importOriginal<typeof import("../../api/trustPlanApi")>(), trustPlanApi: api
}));
vi.mock("../../api/lookupApi", () => ({ lookupApi: {
  getTrustCategoriesList: async () => [{ CategoryID: "T", CategoryName: "Trust" }],
  getRankList: async () => ranks.map(RankCode => ({ RankCode, RankName: RankCode }))
} }));
vi.mock("../../services/notificationService", () => ({
  notifyError: vi.fn(), notifyWarning: vi.fn(), notifySuccess: vi.fn()
}));

const ranks = ["TR", "TM", "TD", "GTD", "CTD"];
const tiers = (rates: number[]) => rates.map((Rate, i) => ({
  Rank: ranks[i], CommissionType: i ? "OVERRIDING" : "PERSONAL", Rate
}));

function details(legacy = false) {
  const Phases = [
    { FromYear: 1, ToYear: 1, CommissionMethod: "ONE_OFF_COMMISSION", Tiers: tiers([3, 0.36, 0.24, 0.12, 0.06]) },
    { FromYear: 2, ToYear: 3, CommissionMethod: "MONTHLY_RECURRING_COMMISSION", Tiers: tiers([0.25, 0.03, 0.02, 0.01, 0.005]) }
  ];
  return { ProductCode: "fixture", Steps: {
    Step1BasicInformation: {
      ProductName: legacy ? "MyTrustbyCNB" : "Example", ReferencePrefix: "EX", ProductCategory: "T", ProductDescription: "Example plan",
      ProductStatus: legacy ? "ACTIVE" : "DRAFT", MinimumPlacement: 100000, PlacementIncrement: 10000,
      FundManagementPeriod: 2, FundManagementPeriodUnit: "YEARS", ExecutionRanks: ranks.slice(0, 4)
    },
    Step2PaymentAndFees: { PaymentConfig: { PaymentFrequency: "ONE_OFF" } },
    Step3TenureAndWithdrawal: { LockInPeriod: 1, LockInPeriodUnit: "YEARS", AllowEarlyWithdrawal: true, EarlyWithdrawalFeeType: "PERCENTAGE", EarlyWithdrawalFeeValue: 15 },
    Step4DividendReturn: legacy
      ? { Method: "INVESTMENT_PERIOD_TIER_RATE", Configuration: { Tiers: [{ MinimumPlacement: 100000, MaximumPlacement: null, YearlyRates: { 1: 8, 2: 9 } }] } }
      : { Method: "FIXED_RATE", Configuration: { AnnualRate: 8.88, CalculationBasis: "ORIGINAL_INVESTMENT_AMOUNT" } },
    Step5DividendPayout: { PayoutFrequency: "MONTHLY", CalculationStart: "FROM_COMMENCEMENT_DATE", AllowDividendRedeposit: true },
    Step7CommissionConfiguration: legacy
      ? { Enabled: true, Method: "ONE_OFF_COMMISSION", Configuration: { Tiers: Phases[0].Tiers } }
      : { Enabled: true, Method: "HYBRID_COMMISSION", Configuration: { Phases } },
    Step9ComplimentaryBenefits: { HasComplimentaryBenefits: true, Benefits: [
      { MinimumPlacement: 100000, MaximumPlacement: 249999.99, BenefitName: "First benefit", BenefitValue: 1800, FulfilmentMethod: "MANUAL" },
      { MinimumPlacement: 250000, MaximumPlacement: null, BenefitName: "Second benefit", BenefitValue: 4800, FulfilmentMethod: "MANUAL" }
    ] }
  } };
}

describe("plan configuration", () => {
  it("round trips phases, unique IDs, zero and small percentages in both response casings", () => {
    const plan = mapPlan(details());
    const camel = JSON.parse(JSON.stringify(details()).replace(/"([A-Z])(\w*)":/g, (_, first, rest) => '"' + first.toLowerCase() + rest + '":'));
    const phases = plan.commissionConfig.hybrid.phases;
    expect(mapPlan(camel).commissionConfig).toEqual(plan.commissionConfig);
    expect(new Set(phases.flatMap(p => [p.id, ...p.tiers.map(t => t.id)])).size).toBe(12);
    expect(phases.map(p => formatPercent(sumRates(p.tiers)))).toEqual(["3.78%", "0.315%"]);
    expect(nextPhase([...phases].reverse(), "new")).toMatchObject({ fromYear: 4, toYear: 4 });
    expect(commissionErrors(plan.commissionConfig, ranks)).toEqual([]);
    plan.returnConfig.fixedRate.annualRate = 0;
    phases[0].tiers[0].rate = 0;
    const steps = buildTrustPlanPayload(plan).steps;
    expect(steps.step4DividendReturn).toEqual({ method: "FIXED_RATE", fixedRate: { annualRate: 0, calculationBasis: "ORIGINAL_INVESTMENT_AMOUNT" } });
    expect(steps.step7CommissionConfiguration).toMatchObject({ method: "HYBRID_COMMISSION", hybrid: { phases: [
      { fromYear: 1, toYear: 1, commissionMethod: "ONE_OFF_COMMISSION" },
      { fromYear: 2, toYear: 3, commissionMethod: "MONTHLY_RECURRING_COMMISSION" }
    ] } });
    expect(steps.step5DividendPayout).toEqual({ payoutFrequency: "MONTHLY", calculationStart: "FROM_COMMENCEMENT_DATE", allowDividendRedeposit: true });
    expect(steps.step9ComplimentaryBenefits.benefits?.[1]).toMatchObject({ maximumPlacement: null, fulfilmentMethod: "MANUAL" });
  });

  it("isolates selected configurations and disabled commission", () => {
    const plan = mapPlan(details(true));
    const other = mapPlan(details());
    plan.commissionConfig.hybrid = other.commissionConfig.hybrid;
    plan.returnConfig.fixedRate = other.returnConfig.fixedRate;
    expect(commissionErrors(plan.commissionConfig, ranks)).toEqual([]);
    // A cleared column from a longer fund period must not leak into the request.
    plan.returnConfig.matrixTiers[0].yearlyRates[3] = undefined;
    const legacy = buildTrustPlanPayload(plan).steps;
    expect(legacy.step4DividendReturn).toEqual({ method: "INVESTMENT_PERIOD_TIER_RATE", matrixTiers: [
      { minimumPlacement: 100000, maximumPlacement: null, yearlyRates: { 1: 8, 2: 9 } }
    ] });
    expect(legacy.step7CommissionConfiguration).not.toHaveProperty("hybrid");
    expect(legacy.step7CommissionConfiguration).toMatchObject({ method: "ONE_OFF_COMMISSION", oneOff: { tiers: expect.any(Array) } });
    plan.basicInfo.productStatus = "Draft";
    plan.returnConfig.method = "Fixed Rate";
    plan.commissionConfig.method = "Hybrid Commission";
    const switched = buildTrustPlanPayload(plan).steps;
    expect(switched.step4DividendReturn).not.toHaveProperty("matrixTiers");
    expect(switched.step7CommissionConfiguration).not.toHaveProperty("oneOff");
    plan.commissionConfig.enabled = false;
    expect(buildTrustPlanPayload(plan).steps.step7CommissionConfiguration).toEqual({ enabled: false });
    const disabled = mapPlan({ ProductCode: "off", Steps: { ...details().Steps, Step7CommissionConfiguration: { Enabled: false, Method: null, Configuration: null } } });
    expect(commissionErrors(disabled.commissionConfig, [])).toEqual([]);
    expect(buildTrustPlanPayload(disabled).steps.step7CommissionConfiguration).toEqual({ enabled: false });
  });

  it("rejects unknown methods instead of substituting legacy configurations", () => {
    const data = details();
    data.Steps.Step7CommissionConfiguration.Method = "UNKNOWN";
    expect(() => mapPlan(data)).toThrow(/commission method/);
    data.Steps.Step4DividendReturn.Method = "OTHER";
    expect(() => mapPlan(data)).toThrow(/dividend method/);
  });

  it("requires Draft for either new method and checks persisted Active status", () => {
    const plan = mapPlan(details(true));
    expect(draftError(plan, "Active")).toBeUndefined();
    plan.commissionConfig.method = "Hybrid Commission";
    expect(draftError(plan)).toMatch(/Draft/);
    plan.commissionConfig.enabled = false;
    expect(draftError(plan)).toBeUndefined();
    plan.returnConfig.method = "Fixed Rate";
    plan.basicInfo.productStatus = "Inactive";
    expect(draftError(plan)).toMatch(/Draft/);
    plan.basicInfo.productStatus = "Draft";
    expect(draftError(plan, "Active")).toMatch(/Active/);
    expect(draftError(plan, "Draft")).toBeUndefined();
  });

  it("checks required numbers without rounding or treating blanks as zero", () => {
    for (const rate of [undefined, -1, 101, 0.00001, 1e-8, NaN]) expect(rateError(rate)).toBeTruthy();
    for (const rate of [0, 100, 9.1234, 0.005, 0.0067]) expect(rateError(rate)).toBeUndefined();
    expect([3, 0.005, 0.0067, 9.1234].map(formatPercent)).toEqual(["3.00%", "0.005%", "0.0067%", "9.1234%"]);
  });

  it("blocks incomplete or inconsistent phases and tiers", () => {
    const config = mapPlan(details()).commissionConfig;
    const [first, second] = config.hybrid.phases;
    for (const patch of [{ fromYear: undefined }, { toYear: undefined }, { fromYear: 0 }, { fromYear: 1.5 }, { toYear: 2.5 },
      { fromYear: 1 }, { fromYear: 3 }, { toYear: 1 }, { commissionMethod: "Yearly Commission" }, { tiers: [] }]) {
      expect(commissionErrors({ ...config, hybrid: { phases: [first, { ...second, ...patch }] } }, ranks).length).toBeGreaterThan(0);
    }
    for (const patch of [{ rank: "" }, { rank: "TM" }, { rank: "OTHER" }, { rate: undefined }, { rate: 100.01 }, { rate: -1 }, { rate: 0.00001 }]) {
      const copy = structuredClone(config);
      Object.assign(copy.hybrid.phases[0].tiers[0], patch);
      expect(commissionErrors(copy, ranks).length).toBeGreaterThan(0);
    }
    first.toYear = 2;
    expect(commissionErrors(config, ranks).join()).toMatch(/one year/);
    config.hybrid.phases = [second];
    expect(commissionErrors(config, ranks).join()).toMatch(/two phases/);
    expect(commissionErrors(config, ranks).join()).toMatch(/Year 1/);
  });
});

describe("Trust Plan screens with mocked API responses", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    api.getTrustProductDetails.mockResolvedValue(details());
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  async function render(list = false) {
    await act(async () => root.render(
      <MemoryRouter initialEntries={["/edit/fixture"]}>
        <Routes><Route path="/edit/:id" element={list ? <TrustPlanList /> : <TrustPlanForm />} /></Routes>
      </MemoryRouter>
    ));
  }
  function button(label: string) {
    const found = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes(label));
    if (!found) throw new Error("Button missing: " + label);
    return found;
  }
  async function click(label: string) {
    await act(async () => button(label).click());
  }
  function change(input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
      input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    });
  }

  it("configures a Draft from an empty wizard with independent commission ranks", async () => {
    await act(async () => root.render(<MemoryRouter><TrustPlanForm /></MemoryRouter>));
    const field = (label: string) => Array.from(container.querySelectorAll("label"))
      .find(item => item.textContent?.startsWith(label))!;
    const fill = (label: string, value: string) => change(
      field(label).querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea")!, value
    );
    fill("Product Category", "T");
    fill("Product Name", "Example");
    fill("Reference Prefix", "EX");
    fill("Product Description", "Test plan");
    fill("Minimum Placement", "100000");
    fill("Fund Management Period", "2");
    act(() => field("CTD").querySelector("input")!.click());
    await click("Tenure & Withdrawal");
    fill("Lock-In Period", "1");
    await click("Continue");
    await click("Fixed Rate");
    fill("Annual Return Rate", "0");
    await click("Continue");
    fill("Payout Frequency", "Monthly");
    await click("Commission Configuration");
    await click("Hybrid Commission");
    await click("Add Commission Phase");
    await click("Add Commission Tier");
    const lastTier = () => Array.from(container.querySelectorAll("tbody tr")).pop()!;
    change(lastTier().querySelector("select")!, "CTD");
    change(lastTier().querySelector("input")!, "3");
    expect(lastTier().querySelector("input")!.value).toBe("3.00");
    await click("Add Commission Phase");
    const methods = Array.from(container.querySelectorAll<HTMLSelectElement>('select:has(option[value="Monthly Recurring Commission"])'));
    expect(methods).toHaveLength(2);
    change(methods[1], "Monthly Recurring Commission");
    const addTier = Array.from(container.querySelectorAll("button")).filter(b => b.textContent?.includes("Add Commission Tier"));
    act(() => addTier[1].click());
    change(lastTier().querySelector("input")!, "0.005");
    await click("Review");
    api.createTrustPlan.mockResolvedValue({ ProductCode: "mock" });
    await click("Submit");
    const { steps } = api.createTrustPlan.mock.calls[0][0];
    expect(steps.step1BasicInformation.productStatus).toBe("DRAFT");
    expect(steps.step1BasicInformation.executionRanks).not.toContain("CTD");
    expect(steps.step4DividendReturn.fixedRate.annualRate).toBe(0);
    expect(steps.step7CommissionConfiguration.hybrid.phases[0].tiers[0].rank).toBe("CTD");
  });

  it("selects supported editors, edits a monthly rate and previews the submitted steps", async () => {
    await render();
    await click("Dividend / Return");
    expect(button("Investment Tier Rate").disabled).toBe(true);
    await click("Investment + Period Tier Rate");
    await click("Fixed Rate");
    const annual = container.querySelector<HTMLInputElement>('input[type="number"]')!;
    expect(annual.value).toBe("8.88");
    change(annual, "");
    await click("Continue");
    expect(container.textContent).toContain("Annual Return Rate is required");
    change(annual, "9.1234");
    await click("Commission Configuration");
    expect(button("Yearly Commission").disabled).toBe(true);
    expect(button("Monthly Recurring Commission").disabled).toBe(true);
    await click("One-Off Commission");
    await click("Hybrid Commission");
    expect(container.textContent).toContain("extends beyond");
    const rate = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="number"]')).find(i => i.value === "0.005")!;
    change(rate, "0.0067");
    expect(rate.value).toBe("0.0067");
    await click("Review");
    expect(container.textContent).toContain("0.0067%");
    expect(container.textContent).toContain("0.3167%");
    expect(container.textContent).toContain("9.1234%");
    expect(container.textContent).toContain("Second benefit");
    await click("Payload");
    const { steps } = JSON.parse(container.querySelector("pre")!.textContent!);
    expect(steps.step7CommissionConfiguration.hybrid.phases[1].tiers[4]).toEqual({ rank: "CTD", commissionType: "OVERRIDING", rate: 0.0067 });
    expect(steps.step4DividendReturn.fixedRate.annualRate).toBe(9.1234);
    await click("Close");
    api.updateTrustPlan.mockRejectedValueOnce(new Error("Plan in use"));
    await click("Submit");
    expect(api.updateTrustPlan).toHaveBeenCalledWith("fixture", expect.objectContaining({ steps }));
    expect(notifyError).toHaveBeenCalledWith("Plan in use", "trust-plan-update-error");
  });

  it("keeps an Active matrix and one-off plan protected after changing the status selector", async () => {
    api.getTrustProductDetails.mockResolvedValue(details(true));
    await render();
    await click("Review");
    expect(container.textContent).toContain("MyTrustbyCNB");
    expect(container.textContent).toContain("9.00%");
    expect(container.textContent).toContain("3.78%");
    await click("Basic Information");
    change(container.querySelector<HTMLSelectElement>('select:has(option[value="Draft"])')!, "Draft");
    await click("Dividend / Return");
    expect(button("Fixed Rate").disabled).toBe(true);
    await click("Commission Configuration");
    expect(button("Hybrid Commission").disabled).toBe(true);
    expect(api.updateTrustPlan).not.toHaveBeenCalled();
  });

  it("allows a shorter commission period and preserves the phases when the fund duration changes", async () => {
    await render();
    const fund = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="number"]')).find(i => i.value === "2")!;
    change(fund, "4");
    await click("Review");
    expect(container.textContent).toContain("3 Years");
    expect(container.textContent).not.toContain("extends beyond");
    expect(container.textContent).toContain("0.005%");
    await click("Commission Configuration");
    await click("Add Commission Phase");
    expect(container.textContent).toContain("Phase 3");
    expect(Array.from(container.querySelectorAll("input")).filter(i => i.value === "4")).toHaveLength(2);
    await click("Continue");
    expect(container.textContent).toContain("Phase 3: Add at least one commission tier");
  });

  it.each([0.005, 0.0067])("lists the draft and displays %s in the details drawer", async rate => {
    const data = details();
    data.Steps.Step7CommissionConfiguration.Configuration.Phases![1].Tiers[4].Rate = rate;
    api.getTrustProductDetails.mockResolvedValue(data);
    api.getTrustProductList.mockResolvedValue({ TotalRecords: 1, TotalPages: 1, Records: [
      { ...data.Steps.Step1BasicInformation, ProductCode: data.ProductCode, ReturnMethod: "FIXED_RATE", CommissionMethod: "HYBRID_COMMISSION" }
    ] });
    await render(true);
    expect(container.textContent).toContain("Fixed Rate");
    expect(container.textContent).toContain("Hybrid Commission");
    expect(container.textContent).toContain("Draft");
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Actions for Example"]')!.click());
    await click("View");
    expect(container.textContent).toContain(formatPercent(rate));
    expect(container.textContent).toContain("8.88%");
    expect(container.textContent).toContain("Maximum Total Monthly Commission");
  });
});
