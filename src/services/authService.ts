import { authApi } from "../api/authApi";
import type { LocalSession, RoleId } from "../types";
import { getAuthToken, getSession, getSessionToken, saveSession, sessionKey, signOut } from "./sessionService";

export { getAuthToken, getSession, getSessionToken, sessionKey, signOut };

export interface LoginResponse {
  Status?: number;
  Message?: string;
  Data?: LoginResponseData;
}

interface LoginResponseData {
  Token?: string;
  SignalRToken?: string;
  RememberMeToken?: string | null;
  UserId?: number | string;
  UserID?: number | string;
  DisplayName?: string;
  UserName?: string;
  Username?: string;
  Name?: string;
  Email?: string;
  Role?: string;
  RoleName?: string;
  AvatarUrl?: string | null;
  ReferenceCodes?: LocalSession["ReferenceCodes"];
  Redirects?: LocalSession["Redirects"];
  RedirectRecords?: LocalSession["RedirectRecords"];
  Access?: LocalSession["access"];
}

const knownAccounts: Record<string, { userId: string; role: RoleId; name: string }> = {
  superadmin: { userId: "1", role: "SA", name: "Super Administrator" },
  admin: { userId: "5", role: "AD", name: "Administrator" },
  jiayi: { userId: "10029", role: "AG", name: "jiayi" }
};

export async function signIn(username: string, password: string, rememberMe: boolean, turnstileToken: string): Promise<LocalSession> {
  const normalizedUsername = username.trim();
  const merchantId = import.meta.env.VITE_MERCHANT_ID;

  if (!merchantId) {
    throw new Error("Merchant configuration is missing.");
  }

  const response = (await authApi.login({
    Username: normalizedUsername,
    Password: password,
    MerchantID: merchantId,
    RememberMe: rememberMe,
    TurnstileToken: turnstileToken
  })) as LoginResponse;

  if (typeof response.Status === "number" && response.Status !== 0) {
    throw new Error(response.Message ?? "Invalid credentials.");
  }

  const data = response.Data;
  if (!data) {
    throw new Error(response.Message ?? "Invalid login response.");
  }

  const session = mapLoginResponseToSession(data, rememberMe, normalizedUsername);
  await saveSession(session);
  return session;
}

export function mapSsoLoginResponse(response: LoginResponse): LocalSession {
  const data = response?.Data;
  const userId = data?.UserId ?? data?.UserID;
  const name = data?.DisplayName ?? data?.Name;
  const validUserId = typeof userId === "number"
    ? Number.isSafeInteger(userId) && userId > 0
    : typeof userId === "string" && /^[1-9]\d*$/.test(userId);

  if (response?.Status !== 0 || !data || !validUserId || !isNonBlank(data.Token) ||
      !isNonBlank(name) || !isNonBlank(data.Email)) {
    throw new Error("Invalid SSO login response.");
  }

  return mapLoginResponseToSession({ ...data, RememberMeToken: undefined }, true);
}

function isNonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function mapLoginResponseToSession(data: LoginResponseData, rememberMe: boolean, fallbackUsername?: string): LocalSession {
  const username = data.UserName ?? data.Username ?? fallbackUsername ?? "";
  const knownAccount = fallbackUsername === undefined ? undefined : knownAccounts[username.trim().toLowerCase()];
  const role = normalizeRole(data.Role, knownAccount?.role);

  return {
    userId: String(data.UserId ?? data.UserID ?? knownAccount?.userId ?? ""),
    email: data.Email ?? username,
    name: data.DisplayName ?? data.Name ?? knownAccount?.name ?? username,
    role,
    loginTime: new Date().toISOString(),
    token: data.Token,
    accessToken: data.Token,
    rememberMe,
    rememberMeToken: data.RememberMeToken ?? undefined,
    signalRToken: data.SignalRToken,
    roleName: data.RoleName,
    avatarUrl: data.AvatarUrl?.trim() || undefined,
    AvatarUrl: data.AvatarUrl?.trim() || undefined,
    referenceCodes: Array.isArray(data.ReferenceCodes) ? data.ReferenceCodes : [],
    ReferenceCodes: Array.isArray(data.ReferenceCodes) ? data.ReferenceCodes : [],
    redirects: data.Redirects ?? data.RedirectRecords,
    Redirects: data.Redirects ?? data.RedirectRecords,
    RedirectRecords: data.RedirectRecords ?? data.Redirects,
    access: data.Access
  };
}

function normalizeRole(role: string | undefined, fallbackRole?: RoleId): RoleId {
  if (role === "SA" || role === "AD" || role === "OP" || role === "AC" || role === "AG") {
    return role;
  }

  if (fallbackRole) return fallbackRole;

  throw new Error("Unsupported account role.");
}
