// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TrustApplicationPage } from "./TrustApplicationPage";
import { notifyError } from "../services/notificationService";

const api = vi.hoisted(() => ({ getTrustApplication: vi.fn(), saveStep: vi.fn(), getTrustProductList: vi.fn() }));
vi.mock("../api/trustApplicationApi", () => ({ trustApplicationApi: api }));
vi.mock("../api/trustPlanApi", () => ({ trustPlanApi: api }));
vi.mock("../api/lookupApi", () => ({ lookupApi: {
  getCountryList: async () => [], getBankList: async () => [], getRelationshipList: async () => [],
  getSpecialCircumstancesRelationshipList: async () => [], getAssetAllocationTypeList: async () => []
} }));
vi.mock("../services/notificationService", () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));
const session = { role: "AG", userId: "1", referenceCodes: [
  { ReferenceID: 41, Type: "V", ReferralCode: "V010219" }, { ReferenceID: 52, Type: "W", ReferralCode: "W004616" }
] };
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ session }) }));

const plan = {
  ProductCode: "A", ProductName: "MyTrustbyCNB", ProductCategory: "MYTRUST", ProductStatus: "ACTIVE",
  MinimumPlacement: 10000, PlacementIncrement: 10000, MaximumPlacement: null, FundManagementPeriod: 2,
  FundManagementPeriodUnit: "YEARS", ReturnMethod: "INVESTMENT_PERIOD_TIER_RATE", PayoutFrequency: "QUARTERLY",
  AllowDividendRedeposit: true
};
const other = { ...plan, ProductCode: "B", ProductName: "Second product" };
const detail = {
  TrustID: 11, ApplicationStatus: "DRAFT", ProductCode: "A", CurrentStep: 8, LastCompletedStep: 6,
  TrustPlan: { ...plan, ProductStatus: "INACTIVE" }, Network: { CanEdit: false, ReferenceID: 41 },
  Step1: { ProductCode: "B", SourceOfFunds: [{ SourceCode: "SALARY" }] },
  Step2: { TrustAssetAmount: 10000, GuaranteedReturnOption: "REDEPOSIT_AS_TRUST_ASSET" }
};
let root: Root;
let router: ReturnType<typeof createMemoryRouter>;
const path = (id: string, step = "personal-details") => "/trust/applications/" + id + "/" + step;
async function open(id = "new", step?: string) {
  router = createMemoryRouter([{ path: "/trust/applications/:applicationId/:step", element: <TrustApplicationPage /> }],
    { initialEntries: [path(id, step)] });
  await act(async () => root.render(<RouterProvider router={router} />));
}
const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"));
const save = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const submit = () => act(async () => { save().form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const radios = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[name="guaranteedReturnInstruction"]'));
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  localStorage.clear();
  session.role = "AG";
  session.userId = "1";
  root = createRoot(document.body.appendChild(document.createElement("div")));
  api.getTrustApplication.mockResolvedValue(detail);
  api.getTrustProductList.mockResolvedValue({ TotalPages: 1, Records: [plan] });
  api.saveStep.mockResolvedValue(detail);
});
afterEach(() => {
  act(() => root.unmount());
  router.dispose();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("selects a single active product and excludes drafts and inactive plans", async () => {
  api.getTrustProductList.mockResolvedValue({ TotalPages: 1, Records: [plan, { ...other, ProductStatus: "DRAFT" }, { ...other, ProductStatus: "INACTIVE" }] });
  await open();
  expect(api.getTrustProductList).toHaveBeenCalledExactlyOnceWith({ ForApplication: true, Status: "ACTIVE", Page: 1, PageSize: 100 });
  expect(buttons()).toHaveLength(1);
  expect(buttons()[0].getAttribute("aria-pressed")).toBe("true");
  expect(save().disabled).toBe(false);
});

it("requires explicit selection across pages and keeps it through W/V changes and creation", async () => {
  localStorage.setItem("theTrust.applicationDrafts", JSON.stringify({ new: { sourceOfFunds: ["Salary"] } }));
  api.getTrustProductList.mockResolvedValueOnce({ TotalPages: 2, Records: [other] }).mockResolvedValueOnce({ TotalPages: 2, Records: [plan, other] });
  await open();
  expect(buttons()).toHaveLength(2);
  expect(save().disabled).toBe(true);
  act(() => buttons()[1].click());
  const network = Array.from(document.querySelectorAll("select")).find(s => s.textContent?.includes("W004616"))!;
  for (const value of ["52", "41"]) {
    act(() => { network.value = value; network.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(buttons()[1].getAttribute("aria-pressed")).toBe("true");
  }
  expect(api.getTrustProductList).toHaveBeenCalledTimes(2);
  expect(api.getTrustProductList).toHaveBeenLastCalledWith({ Page: 2, PageSize: 100, ForApplication: true, Status: "ACTIVE" });
  await submit();
  expect(api.saveStep).toHaveBeenCalledWith(1, expect.objectContaining({ ProductCode: "A", ReferenceID: 41 }));
  await act(async () => { await router.navigate(path("11")); });
  expect(buttons()[0].disabled).toBe(true);
});

it("rejects a stale local selection without substituting the only plan", async () => {
  localStorage.setItem("theTrust.applicationDrafts", JSON.stringify({ new: { trustPlanId: "B" } }));
  await open();
  expect(save().disabled).toBe(true);
  expect(buttons()[0].getAttribute("aria-pressed")).toBe("false");
});

it("fails closed on a second-page error and distinguishes a successful empty retry", async () => {
  api.getTrustProductList.mockResolvedValueOnce({ TotalPages: 2, Records: [plan] }).mockRejectedValueOnce(new Error("Rank unavailable"))
    .mockResolvedValueOnce({ TotalPages: 0, Records: [] });
  await open();
  expect(notifyError).toHaveBeenCalledWith("Rank unavailable", expect.anything());
  expect(document.body.textContent).toContain("Rank unavailable");
  expect(buttons()).toHaveLength(0);
  expect(save().disabled).toBe(true);
  await act(async () => Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Retry")!.click());
  expect(document.body.textContent).toContain("No eligible Trust Plans available.");
  expect(save().disabled).toBe(true);
});

it.each([["AG", "DRAFT"], ["AG", "REJECTED"], ["SA", "COMPLETED"], ["AD", "COMPLETED"]])("locks the header product for %s %s", async (role, ApplicationStatus) => {
  session.role = role;
  api.getTrustApplication.mockResolvedValue({ ...detail, ApplicationStatus });
  await open("11");
  expect(buttons()).toHaveLength(1);
  expect(buttons()[0].disabled).toBe(true);
  expect(buttons()[0].textContent).toContain("Inactive");
  expect(buttons()[0].textContent).toContain("MyTrustbyCNB");
  expect(api.getTrustProductList).not.toHaveBeenCalled();
  await submit();
  expect(api.saveStep).toHaveBeenCalledWith(1, expect.objectContaining({ ProductCode: "A" }));
});

it("ignores late eligibility after navigating to existing review", async () => {
  let resolve!: (value: unknown) => void;
  api.getTrustProductList.mockReturnValue(new Promise(done => { resolve = done; }));
  await open();
  expect(save().disabled).toBe(true);
  await act(async () => { await router.navigate(path("11", "review")); });
  await act(async () => resolve({ TotalPages: 1, Records: [other] }));
  expect(document.body.textContent).toContain("MyTrustbyCNB");
  expect(document.body.textContent).toContain("Quarterly");
  expect(document.body.textContent).not.toContain("Second product");
});

it.each([null, other])("blocks missing or inconsistent details %j", async TrustPlan => {
  api.getTrustApplication.mockResolvedValue({ ...detail, TrustPlan });
  await open("11");
  expect(document.body.textContent).toContain("does not match");
  expect(buttons()).toHaveLength(0);
});

it.each([true, false, undefined])("applies explicit redeposit permission %s", async AllowDividendRedeposit => {
  api.getTrustApplication.mockResolvedValue({ ...detail, TrustPlan: { ...plan, AllowDividendRedeposit } });
  await open("11", "trust-asset");
  expect(radios()[1].disabled).toBe(AllowDividendRedeposit !== true);
  expect(radios()[1].checked).toBe(AllowDividendRedeposit !== false);
  expect(radios()[0].checked).toBe(false);
  if (AllowDividendRedeposit === false) expect(notifyError).toHaveBeenCalledWith(expect.stringContaining("Dividend redeposit"), expect.anything());
  await submit();
  expect(api.saveStep).toHaveBeenCalledTimes(AllowDividendRedeposit ? 1 : 0);
});

it.each(["COMPLETED", "MATURED", "EARLY_WITHDRAWN"])("preserves locked historical amounts and instructions for %s", async ApplicationStatus => {
  session.role = "SA";
  api.getTrustApplication.mockResolvedValue({ ...detail, ApplicationStatus, TrustPlan: { ...plan, MinimumPlacement: 15000, AllowDividendRedeposit: false } });
  await open("11", "trust-asset");
  expect(radios()[1].disabled && radios()[1].checked).toBe(true);
  await submit();
  expect(api.saveStep).toHaveBeenCalledWith(2, expect.objectContaining({ TrustAssetAmount: 10000, GuaranteedReturnOption: "REDEPOSIT_AS_TRUST_ASSET" }));
});

it("ignores a delayed detail response after the login changes", async () => {
  let resolve!: (value: unknown) => void;
  api.getTrustApplication.mockReturnValueOnce(new Promise(done => { resolve = done; }))
    .mockResolvedValueOnce({ ...detail, ProductCode: "B", TrustPlan: other });
  await open("11");
  session.userId = "2";
  await act(async () => { await router.navigate(path("11") + "?newSession"); });
  await act(async () => resolve(detail));
  expect(buttons()[0].textContent).toContain("Second product");
});

it("blocks an off-increment amount even if native validation is skipped", async () => {
  api.getTrustApplication.mockResolvedValue({ ...detail, TrustPlan: { ...plan, MinimumPlacement: 15000 },
    Step2: { ...detail.Step2, TrustAssetAmount: 20000 } });
  await open("11", "trust-asset");
  const amount = document.querySelector<HTMLInputElement>('input[type="number"]')!;
  expect(amount.min).toBe("15000");
  expect(amount.step).toBe("10000");
  expect(document.body.textContent).toContain("must be in increments");
  await submit();
  expect(api.saveStep).not.toHaveBeenCalled();
});
