// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommissionPage } from "./CommissionPage";
import type { TrustCommissionDetail, TrustCommissionListItem } from "../api/trustCommissionApi";

const api = vi.hoisted(() => ({ getCommissionList: vi.fn(), getCommissionDetail: vi.fn() }));
vi.mock("../api/trustCommissionApi", () => ({ trustCommissionApi: api }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ session: { role: "AC" } }) }));

const record = {
  CommissionID: 16, TrustNo: "0016", ProductCategory: "MYTRUST", CommissionStatus: "CALCULATED",
  Settlor: { FullName: "TAN JIA LE", IdentityNo: "870215106213" },
  RequiredRankCode: "TD", RecipientRankCode: "TM"
};

describe("Commission report submission network", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  async function renderReport(network?: string | null, detailNetwork: string | null = network ?? null,
    fields: Partial<TrustCommissionListItem> = {}, detail: Partial<TrustCommissionDetail> = {}) {
    const item = { ...record, ...fields, ...(network === undefined ? {} : { NetworkType: network }) };
    api.getCommissionList.mockResolvedValue({
      records: [item], pagination: { Page: 1, PageSize: 10, TotalRecords: 11, TotalPages: 2 },
      totalStatistics: {}, searchStatistics: {}
    });
    api.getCommissionDetail.mockResolvedValue({ ...item, ...(network === undefined ? {} : { NetworkType: detailNetwork }), ...detail });
    await act(async () => root.render(<CommissionPage />));
  }

  async function click(selector: string) {
    await act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
  }

  it.each([
    ["V", "V Code", "theTrust (V)"],
    ["W", "W Code", "theWill (W)"],
    [null, "", "—"],
    [undefined, "", "—"],
    ["UNKNOWN", "", "—"]
  ] as const)("renders %s without changing trust, settlor or commission ranks", async (network, badge, label) => {
    await renderReport(network);
    const row = container.querySelector("tbody tr")!;
    const trust = row.querySelector("strong")!;
    expect(trust.textContent).toBe("MYTRUST / 0016");
    expect(trust.nextElementSibling?.textContent ?? "").toBe(badge);
    expect(trust.closest("td")?.textContent).toContain("TAN JIA LE870215106213");
    expect(row.textContent).toContain("TM");
    await click('[aria-label="View commission 16"]');
    const drawer = container.querySelector('[role="dialog"]')!;
    expect(drawer.textContent).toContain("Submission Network" + label);
    expect(drawer.textContent).toContain("Required TierTD");
    expect(drawer.textContent).toContain("Recipient Trust RankTM");
    expect(drawer.textContent).toContain("Actual Agent Rank—");
    expect(drawer.textContent).not.toContain("Bank Information Source");
  });

  const captured = "2026-12-21T17:48:46.475746";
  const bank = {
    BankID: 1, BankNameDetail: "Example Bank", AccountName: "A. Tan", AccountNumber: "****1234",
    BankBranch: "Hidden Branch", SwiftCode: "Hidden Swift", IBAN: "Hidden IBAN", BankCountry: "Hidden Country"
  };

  function expectSupportedBankFields(text: string | null) {
    expect(text).toContain("Bank NameExample Bank");
    expect(text).toContain("Account HolderA. Tan");
    expect(text).toContain("Account Number****1234");
    expect(text).not.toMatch(/Bank Branch|SWIFT Code|IBAN|Bank Country|Hidden (Branch|Swift|Country)/);
  }

  it("identifies a migrated Trust Manager record and explains the timestamp", async () => {
    await renderReport("V", "V", {
      CommissionID: 140, CommissionStatus: "PAID", RecipientActualRankCode: "TM", RecipientActualRankName: "Trust Manager"
    }, {
      BankInformationSource: "LEGACY_MIGRATION", BankMerchantID: "814152", BankSnapshotCapturedAt: captured, RecipientBank: bank
    });
    await click('[aria-label="View commission 140"]');
    const text = container.querySelector('[role="dialog"]')!.textContent;
    expect(text).toContain("Actual Agent RankTrust Manager\u00a0TM");
    expect(text).toContain("Historical Bank Record (Migrated)");
    expect(text).toContain("Bank NetworktheTrust (V)");
    expect(text).toContain("Snapshot Captured At21 Dec 2026, 05:48 pm");
    expect(text).toContain("reconstructed during migration and may not represent the account originally used for payment.");
    expectSupportedBankFields(text);
  });

  it("shows the actual Will rank and payment snapshot without replacing the required tier", async () => {
    await renderReport("W", "W", {
      CommissionID: 221, CommissionStatus: "PAID", RecipientRankCode: "TD", CommissionType: "OVERRIDING",
      RecipientActualRankCode: "LD", RecipientActualRankName: "Legacy Director"
    }, {
      RequiredRankName: "Trust Director", RecipientRankName: "Trust Director", CommissionMethod: "ONE_OFF_COMMISSION",
      PlacementAmount: 20000, CommissionRate: 0.2, CommissionAmount: 40,
      NetworkLevel: 2, IsCompressed: true, CompressedLevels: 1, CalculationBasis: "GROSS_PLACEMENT_AMOUNT",
      BankInformationSource: "PAYMENT_CONFIRMATION", BankMerchantID: "378459", BankSnapshotCapturedAt: captured, RecipientBank: bank
    });
    expect(container.querySelector("tbody tr")!.textContent).toContain("LD");
    expect(container.querySelector("tbody tr")!.textContent).not.toContain("TD");
    await click('[aria-label="View commission 221"]');
    const text = container.querySelector('[role="dialog"]')!.textContent;
    const calculation = Array.from(container.querySelectorAll('[role="dialog"] section'))
      .find(section => section.querySelector("h3")?.textContent === "Calculation")!;
    expect(calculation.textContent).toContain("MethodOne Off CommissionTypeOverriding");
    expect(calculation.textContent).toContain("Required TierTrust Director\u00a0TD");
    expect(calculation.textContent).toContain("Recipient Trust RankTrust Director\u00a0TD");
    expect(calculation.textContent).toContain("Actual Agent RankLegacy Director\u00a0LD");
    expect(calculation.textContent).toContain("Placement AmountRM 20,000.00Commission Rate0.2%Commission AmountRM 40.00");
    expect(calculation.textContent).toContain("Network Level2CompressedYes (1)Period-Calculation BasisGross Placement Amount");
    expect(text).toContain("Bank Details at Payment Confirmation");
    expect(text).toContain("Bank NetworktheWill (W)");
    expect(text).toContain("Snapshot Captured At21 Dec 2026, 05:48 pm");
    expect(text).toContain("saved when this commission was marked as paid.");
    expectSupportedBankFields(text);
  });

  it("shows a code-only rank and current bank for a personal commission", async () => {
    await renderReport("W", "W", {
      CommissionID: 220, CommissionType: "PERSONAL", RecipientRankCode: "TD", RequiredRankCode: "TR", RecipientActualRankCode: "LD"
    }, {
      RequiredRankName: null, RecipientRankName: null, RecipientActualRankName: null,
      BankInformationSource: "CURRENT_BANK", BankMerchantID: "378459", BankSnapshotCapturedAt: null, RecipientBank: bank
    });
    await click('[aria-label="View commission 220"]');
    const text = container.querySelector('[role="dialog"]')!.textContent;
    expect(text).toContain("TypePersonalRequired TierTRRecipient Trust RankTDActual Agent RankLD");
    expect(text).toContain("Current Registered Bank");
    expect(text).toContain("currently registered bank account.");
    expectSupportedBankFields(text);
    expect(text).not.toContain("Snapshot Captured At");
  });

  it.each([null, bank])("never shows current bank data for a missing payment snapshot (%j)", async RecipientBank => {
    await renderReport("W", "W", { CommissionStatus: "PAID" }, { BankInformationSource: "MISSING_SNAPSHOT", RecipientBank });
    await click('[aria-label="View commission 16"]');
    const text = container.querySelector('[role="dialog"]')!.textContent;
    expect(text).toContain("Payment Bank Record Unavailable");
    expect(text).toContain("Payment bank record is unavailable.");
    expect(text).not.toMatch(/1234|Account Number|undefined|null/);
  });

  it.each([null, "unknown"])("does not infer a bank network from the commission for merchant %s", async BankMerchantID => {
    await renderReport("V", "V", {}, { BankInformationSource: "PAYMENT_CONFIRMATION", BankMerchantID, RecipientBank: null });
    await click('[aria-label="View commission 16"]');
    const text = container.querySelector('[role="dialog"]')!.textContent;
    expect(text).toContain("Bank Network—");
    expect(text).not.toMatch(/Snapshot Captured At|undefined|null/);
  });

  it("respects a null detail network even when the listing has a badge", async () => {
    await renderReport("V", null);
    await click('[aria-label="View commission 16"]');
    expect(container.textContent).toContain("Submission Network—");
  });

  it("retains the trust search across pages and opens the calculated commission action", async () => {
    await renderReport("W");
    const input = container.querySelector<HTMLInputElement>('[placeholder="Search trust ID"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "0016");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click('button[type="submit"]');
    expect(api.getCommissionList).toHaveBeenLastCalledWith(expect.objectContaining({ trustSearch: "0016", page: 1 }));
    const next = Array.from(container.querySelectorAll("button")).find(button => button.textContent === "2")!;
    await act(async () => next.click());
    expect(api.getCommissionList).toHaveBeenLastCalledWith(expect.objectContaining({ trustSearch: "0016", page: 2 }));
    await click('[aria-label="Update commission 16"]');
    expect(container.textContent).toContain("Update Commission Status");
  });
});
