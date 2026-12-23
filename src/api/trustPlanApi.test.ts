import { beforeEach, expect, it, vi } from "vitest";
import apiClient from "./apiClient";
import { trustPlanApi, type TrustProductListResponse } from "./trustPlanApi";
import { trustApplicationApi } from "./trustApplicationApi";
import { loadEligiblePlans } from "../utils/trustApplicationPlan";

vi.mock("./apiClient", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const data: TrustProductListResponse = { ExecutionRankCode: "TR", TotalRecords: 0, TotalPages: 0, CurrentPage: 1, PageSize: 100, Records: [] };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(apiClient.get).mockResolvedValue({ data: { Status: 0, Data: data } });
});

it("limits eligibility parameters to the application loader", async () => {
  await loadEligiblePlans();
  expect(apiClient.get).toHaveBeenCalledExactlyOnceWith("/trust-plan/get-trust-product-list",
    { params: { ForApplication: true, Status: "ACTIVE", Page: 1, PageSize: 100 } });
});
it.each([
  { Page: 2, PageSize: 10, Search: "test" },
  { Page: 1, PageSize: 100, Status: "ACTIVE" },
  { Page: 1, PageSize: 20, ForApplication: false }
])("preserves generic listing filters %j", async params => {
  expect((await trustPlanApi.getTrustProductList(params)).ExecutionRankCode).toBe("TR");
  expect(apiClient.get).toHaveBeenCalledExactlyOnceWith("/trust-plan/get-trust-product-list", { params });
});
it("uses only the ordinary detail and completion requests", async () => {
  vi.mocked(apiClient.post).mockResolvedValue({ data: { Status: 0, Data: {} } });
  await trustApplicationApi.getTrustApplication(11);
  await trustApplicationApi.submitWorkflowDecision(11, "COMPLETED");
  expect(apiClient.get).toHaveBeenCalledExactlyOnceWith("/trust-application/11");
  expect(apiClient.post).toHaveBeenCalledExactlyOnceWith("/trust-application/11/complete", {});
});
it("keeps the manual snapshot refresh path out of production clients and workflows", () => {
  const files = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.*"], { query: "?raw", eager: true, import: "default" });
  expect(Object.keys(files).length).toBeGreaterThan(0);
  expect(Object.entries(files).filter(([, source]) => /plan-snapshot\/refresh/i.test(String(source))).map(([file]) => file)).toEqual([]);
});
