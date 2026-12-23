export type NetworkTypeCode = "V" | "W";

export interface TrustApplicationNetworkOptionLike {
  ReferenceID?: number | string | null;
  Type?: string | null;
  NetworkType?: string | null;
  NetworkName?: string | null;
  ReferralCode?: string | null;
}

export interface TrustApplicationNetworkSnapshotLike {
  ReferenceID?: number | string | null;
  NetworkType?: string | null;
  NetworkName?: string | null;
  ReferralCode?: string | null;
}

export interface SubmissionNetworkSelectOption {
  value: string;
  label: string;
  networkType: NetworkTypeCode;
  networkName: string;
  referralCode: string;
}

export function mapSubmissionNetworkOptions(options: TrustApplicationNetworkOptionLike[] | undefined | null): SubmissionNetworkSelectOption[] {
  if (!Array.isArray(options)) return [];

  return options
    .map((option) => {
      const networkType = normalizeNetworkType(option.NetworkType ?? option.Type);
      const referenceId = normalizeReferenceId(option.ReferenceID);
      if (!networkType || !referenceId) return null;

      const networkName = formatSubmissionNetworkName(networkType, option.NetworkName);
      const referralCode = String(option.ReferralCode ?? "").trim();

      return {
        value: referenceId,
        label: formatSubmissionNetworkLabel({ networkType, networkName, referralCode }, true),
        networkType,
        networkName,
        referralCode
      };
    })
    .filter((option): option is SubmissionNetworkSelectOption => Boolean(option));
}

export function formatSubmissionNetworkName(networkType?: string | null, networkName?: string | null) {
  const normalizedType = normalizeNetworkType(networkType);
  if (normalizedType === "V") return "theTrust";
  if (normalizedType === "W") return "theWill";
  return String(networkName ?? "").trim();
}

export function formatSubmissionNetworkLabel(
  network: { networkType?: string | null; networkName?: string | null; referralCode?: string | null },
  includeReferralCode = false
) {
  const networkType = normalizeNetworkType(network.networkType);
  const networkName = formatSubmissionNetworkName(networkType, network.networkName);
  const referralCode = String(network.referralCode ?? "").trim();
  const nameWithType = networkName && networkType ? `${networkName} (${networkType})` : networkName || (networkType ? `(${networkType})` : "");

  if (includeReferralCode && referralCode) return `${nameWithType} - ${referralCode}`;
  return nameWithType;
}

export function getSubmissionNetworkSnapshotDisplay(network?: TrustApplicationNetworkSnapshotLike | null) {
  if (!network) {
    return {
      networkTree: "",
      referralCode: ""
    };
  }

  return {
    networkTree: formatSubmissionNetworkLabel({
      networkType: network.NetworkType,
      networkName: network.NetworkName,
      referralCode: network.ReferralCode
    }),
    referralCode: String(network.ReferralCode ?? "").trim()
  };
}

export function parseSubmissionNetworkReferenceId(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return null;
  const referenceId = Number(value);
  return Number.isSafeInteger(referenceId) && referenceId > 0 ? referenceId : null;
}

export function resolveSubmissionNetworkReference(
  selected: string,
  options: SubmissionNetworkSelectOption[],
  isNew: boolean,
  network: (TrustApplicationNetworkSnapshotLike & { CanEdit?: boolean | null }) | null
) {
  if (!isNew && network?.CanEdit !== true) {
    const stored = network?.CanEdit === false ? parseSubmissionNetworkReferenceId(network.ReferenceID) : null;
    return stored ?? "The stored submission network is unavailable. Please reload the application.";
  }

  if (!options.length) return "No submission networks are available. Please contact your administrator.";
  if (!selected) return "Please select a network tree.";
  const id = parseSubmissionNetworkReferenceId(selected);
  return id && options.some(option => option.value === String(id))
    ? id
    : "The selected network is no longer available. Please select an available network.";
}

function normalizeNetworkType(value: string | null | undefined): NetworkTypeCode | "" {
  const normalized = String(value ?? "").trim().toUpperCase();
  return normalized === "V" || normalized === "W" ? normalized : "";
}

function normalizeReferenceId(value: number | string | null | undefined) {
  return parseSubmissionNetworkReferenceId(value)?.toString() ?? "";
}
