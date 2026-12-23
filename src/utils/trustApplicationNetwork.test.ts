import { describe, expect, it } from "vitest";
import { getSubmissionNetworkSnapshotDisplay, mapSubmissionNetworkOptions, parseSubmissionNetworkReferenceId, resolveSubmissionNetworkReference } from "./trustApplicationNetwork";

describe("Step 1 submission network", () => {
  const trust = { ReferenceID: 41, Type: "V", ReferralCode: "V010219" };
  const will = { ReferenceID: "52", NetworkType: "W", ReferralCode: "W004616" };
  const session = mapSubmissionNetworkOptions([trust, will]);

  it("keeps both dropdown labels and requires an explicit selection", () => {
    expect(session.map(option => option.label)).toEqual(["theTrust (V) - V010219", "theWill (W) - W004616"]);
    expect(resolveSubmissionNetworkReference("", session, true, null)).toMatch(/select/i);
    expect(resolveSubmissionNetworkReference("41", session, true, null)).toBe(41);
    expect(resolveSubmissionNetworkReference("52", session, true, null)).toBe(52);
    expect(resolveSubmissionNetworkReference("99", session, true, null)).toMatch(/no longer available/);
  });

  it.each([0, -1, 1.5, NaN, Infinity, "0x29", "4.1e1", "41.000000000000001", "9007199254740993", null, ""])("excludes invalid ID %s", ReferenceID => {
    expect(parseSubmissionNetworkReferenceId(ReferenceID)).toBeNull();
    expect(mapSubmissionNetworkOptions([{ ...trust, ReferenceID }])).toEqual([]);
    expect(resolveSubmissionNetworkReference(String(ReferenceID), session, true, null)).toBeTypeOf("string");
  });

  it("leaves only the single valid option for auto-selection without inferring type from code", () => {
    const options = mapSubmissionNetworkOptions([trust, { ...will, NetworkType: null }, { ...will, ReferenceID: 0 }]);
    expect(options).toEqual([session[0]]);
    expect(resolveSubmissionNetworkReference(options[0].value, options, true, null)).toBe(41);
  });

  it("standardizes legacy display names without changing dropdown IDs or referral codes", () => {
    const options = mapSubmissionNetworkOptions([
      { ...trust, NetworkName: "The Trust", ReferralCode: "V004622" },
      { ...will, NetworkName: "The Will", ReferralCode: "W014725" }
    ]);
    expect(options).toMatchObject([
      { value: "41", label: "theTrust (V) - V004622" },
      { value: "52", label: "theWill (W) - W014725" }
    ]);
  });

  it("blocks new and editable applications without options", () => {
    expect(resolveSubmissionNetworkReference("", [], true, null)).toMatch(/No submission networks/);
    expect(resolveSubmissionNetworkReference("41", [], false, { CanEdit: true, ReferenceID: 41 })).toMatch(/No submission networks/);
  });

  it("checks editable applications against the application options even for previously saved IDs", () => {
    const options = mapSubmissionNetworkOptions([will]);
    const network = { CanEdit: true, ReferenceID: 41 };
    expect(resolveSubmissionNetworkReference("41", options, false, network)).toMatch(/no longer available/);
    expect(resolveSubmissionNetworkReference("52", options, false, network)).toBe(52);
  });

  it("uses the locked snapshot regardless of draft selection or available options", () => {
    const locked = { ...will, CanEdit: false };
    expect(getSubmissionNetworkSnapshotDisplay(locked)).toEqual({ networkTree: "theWill (W)", referralCode: "W004616" });
    expect(resolveSubmissionNetworkReference("41", [], false, locked)).toBe(52);
    expect(resolveSubmissionNetworkReference("41", session, false, { CanEdit: false })).toMatch(/stored/);
  });
});
