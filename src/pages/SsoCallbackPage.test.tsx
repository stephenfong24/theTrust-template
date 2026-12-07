// @vitest-environment jsdom

import { createHash, webcrypto } from "node:crypto";
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { act, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter, Outlet } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import apiClient from "../api/apiClient";
import { Header } from "../components/layout/Header";
import { AuthProvider } from "../context/AuthContext";
import { useAuth } from "../hooks/useAuth";
import { AppRoutes } from "../routes/AppRoutes";
import { getSession, saveSession, sessionHashKey, sessionKey } from "../services/sessionService";
import { createSsoRedirectUrl } from "../services/ssoService";
import type { LocalSession } from "../types";

vi.mock("../layouts/AppLayout", () => ({ AppLayout: () => <Outlet /> }));
vi.mock("../pages/FeaturePages", () => ({
  DashboardPage: () => <h1>Dashboard</h1>,
  SessionValidationFailedPage: () => <h1>Invalid session</h1>,
  AccessDeniedPage: () => null,
  BlankPage: () => null,
  NotFoundPage: () => null
}));

const willOrigin = "https://stg.thewill.my";
const signupUrl = willOrigin + "/advisor/signup/AGENT-123";
const willMembership = [{ ReferenceID: 13, Type: "W" }];
const staffRoles = ["SA", "AD", "OP", "AC"] as const;
const exchange = {
  ExchangeID: "a813f800-c460-4a41-8653-11abf08b59d2",
  ExchangeCode: "C".repeat(43),
  CodeVerifier: "V".repeat(43)
};
const loginData = {
  Token: "destination-token",
  SignalRToken: "destination-signalr-token",
  RememberMeToken: "unused-remember-token",
  UserId: 112,
  DisplayName: "Destination Member",
  Email: "destination@example.test",
  Role: "AC",
  RoleName: "Account",
  AvatarUrl: "/avatar.png",
  ReferenceCodes: [{ ReferenceID: 12, Type: "V" }],
  Redirects: { ChangeLoginPassword: true },
  RedirectRecords: { ChangeProfile: true },
  Access: { TrustAccess: true, WillAccess: true }
};
const oldSession: LocalSession = {
  userId: "11",
  name: "Previous Member",
  email: "previous@example.test",
  role: "AG",
  loginTime: "2026-11-26T00:00:00.000Z",
  token: "previous-token",
  access: loginData.Access
};
const adapter = vi.fn<(config: InternalAxiosRequestConfig) => Promise<AxiosResponse>>();
const originalAdapter = apiClient.defaults.adapter;
const failureMessage = "Unable to complete platform switching. Please sign in to theTrust again.";
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubEnv("VITE_ENABLE_SSO_SWITCH", "false");
  vi.stubEnv("VITE_SSO_WILL_ORIGIN", willOrigin);
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  adapter.mockReset();
  apiClient.defaults.adapter = adapter;
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  apiClient.defaults.adapter = originalAdapter;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function ok(config: InternalAxiosRequestConfig, data: unknown): AxiosResponse {
  return { config, data, status: 200, statusText: "OK", headers: {} };
}

function creationData(overrides: Record<string, unknown> = {}) {
  return {
    SwitchAction: "SSO",
    ExchangeID: exchange.ExchangeID,
    ExchangeCode: exchange.ExchangeCode,
    TargetPlatformType: "W",
    TargetUrl: willOrigin + "/sso/callback",
    ExpiresAtUtc: new Date(Date.now() + 60_000).toISOString(),
    SignupUrl: null,
    ReferralCode: null,
    ...overrides
  };
}

function signupData(overrides: Record<string, unknown> = {}) {
  return {
    SwitchAction: "SIGNUP_REQUIRED",
    ExchangeID: null,
    ExchangeCode: null,
    TargetPlatformType: "W",
    TargetUrl: null,
    ExpiresAtUtc: null,
    SignupUrl: signupUrl,
    ReferralCode: "AGENT-123",
    ...overrides
  };
}

function callbackUrl(fragment = new URLSearchParams(exchange).toString()) {
  return "/sso/callback#" + fragment;
}

async function mount(path: string, children: ReactNode) {
  window.history.replaceState(null, "", path);
  await act(async () => {
    root.render(<StrictMode><BrowserRouter><AuthProvider>{children}</AuthProvider></BrowserRouter></StrictMode>);
  });
}

function button(text: string) {
  return Array.from(document.querySelectorAll("button")).find((element) => element.textContent === text);
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

function mockLocationReplace() {
  const replace = vi.fn();
  vi.stubGlobal("window", Object.create(window, {
    location: { value: { ...window.location, replace } }
  }));
  return replace;
}

async function waitForUi(assertion: () => void) {
  await vi.waitFor(async () => {
    await act(async () => {});
    assertion();
  });
}

function AuthState({ rememberMe = true }: { rememberMe?: boolean }) {
  const { session, status, login, logout } = useAuth();
  return (
    <>
      <output>{status}:{session?.name}</output>
      <button onClick={() => void login("member", "password", rememberMe, "turnstile")}>Normal login</button>
      <button onClick={logout}>Normal logout</button>
    </>
  );
}

describe("theWill header switch", () => {
  it.each([
    { enabled: "false", role: "AG", referenceCodes: willMembership, access: loginData.Access },
    { enabled: "TRUE", role: "AG", referenceCodes: willMembership, access: loginData.Access },
    { enabled: "false", role: "OP", referenceCodes: willMembership, access: loginData.Access },
    { enabled: "true", role: "OP", referenceCodes: willMembership, access: null },
    { enabled: "true", role: "OP", referenceCodes: willMembership, access: undefined },
    ...staffRoles.flatMap((role) => [
      { enabled: "true", role, referenceCodes: [{ ReferenceID: 12, Type: "V", ReferralCode: "INV-123" }], access: loginData.Access },
      { enabled: "true", role, referenceCodes: [...loginData.ReferenceCodes, ...willMembership], access: { TrustAccess: true, WillAccess: false } }
    ])
  ] as const)("hides the switch and separator without eligibility (%j)", async ({ enabled, role, referenceCodes, access }) => {
    vi.stubEnv("VITE_ENABLE_SSO_SWITCH", enabled);
    await saveSession({ ...oldSession, role, referenceCodes, access });
    await mount("/dashboard", <Header onToggleSidebar={vi.fn()} onToggleMobile={vi.fn()} />);
    await waitForUi(() => expect(document.querySelector("summary")).not.toBeNull());
    expect(button("theWill")).toBeUndefined();
    expect(document.querySelector("header > span[aria-hidden='true']")).toBeNull();
    expect(adapter).not.toHaveBeenCalled();
  });

  it.each(["AG", ...staffRoles] as const)("switches %s with theWill membership through SSO", async (role) => {
    vi.stubEnv("VITE_ENABLE_SSO_SWITCH", "true");
    const session = {
      ...oldSession,
      role,
      access: role === "AG" ? null : { TrustAccess: false, WillAccess: true },
      ReferenceCodes: [...loginData.ReferenceCodes, ...willMembership]
    };
    await saveSession(session);
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: creationData() }));
    await mount("/dashboard", <Header onToggleSidebar={vi.fn()} onToggleMobile={vi.fn()} />);
    await waitForUi(() => expect(document.querySelector("summary")).not.toBeNull());
    const profile = document.querySelector("header > details");
    const separator = document.querySelector("header > span[aria-hidden='true']");
    const switchButton = button("theWill");
    expect(switchButton?.classList.contains("border-slate-200")).toBe(true);
    expect(switchButton?.querySelector(".lucide-arrow-left-right")).not.toBeNull();
    expect(switchButton?.nextElementSibling).toBe(separator);
    expect(separator?.nextElementSibling).toBe(profile);
    await click(switchButton!);
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("You will be redirected to theWill using your existing account. Your current theTrust session will end.");
    const replace = mockLocationReplace();
    await click(button("Switch Platform")!);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith(expect.stringContaining(willOrigin + "/sso/callback#")));
    expect(adapter.mock.calls.map(([config]) => config.url)).toEqual(["/auth/sso/exchange/create"]);
    expect(await getSession()).toEqual({ status: "valid", session });
  });

  it.each([true, false])("redirects an agent without theWill membership to signup and preserves Remember Me = %s", async (rememberMe) => {
    vi.stubEnv("VITE_ENABLE_SSO_SWITCH", "true");
    const session = { ...oldSession, access: null, referenceCodes: loginData.ReferenceCodes, rememberMe, rememberMeToken: "source-remember-token" };
    await saveSession(session);
    const storage = rememberMe ? window.localStorage : window.sessionStorage;
    const originalSession = storage.getItem(sessionKey);
    const originalHash = storage.getItem(sessionHashKey);
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: signupData() }));
    await mount("/dashboard", <><Header onToggleSidebar={vi.fn()} onToggleMobile={vi.fn()} /><AuthState /></>);
    await waitForUi(() => expect(button("theWill")).toBeDefined());
    await click(button("theWill")!);
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("You will be redirected to theWill advisor registration page. Your current theTrust session will remain active.");
    const replace = mockLocationReplace();
    await click(button("Switch Platform")!);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith(signupUrl));
    expect(adapter.mock.calls.map(([config]) => config.url)).toEqual(["/auth/sso/exchange/create"]);
    expect(storage.getItem(sessionKey)).toBe(originalSession);
    expect(storage.getItem(sessionHashKey)).toBe(originalHash);
    expect(await getSession()).toEqual({ status: "valid", session });
    expect(document.querySelector("output")?.textContent).toBe(`authenticated:${oldSession.name}`);
  });

  it("cancels without a request and submits one authenticated exchange on confirmation", async () => {
    vi.stubEnv("VITE_ENABLE_SSO_SWITCH", "true");
    await saveSession(oldSession);
    let finishRequest!: (response: AxiosResponse) => void;
    adapter.mockImplementation(() => new Promise((resolve) => { finishRequest = resolve; }));
    await mount("/dashboard", <Header onToggleSidebar={vi.fn()} onToggleMobile={vi.fn()} />);

    await waitForUi(() => expect(document.querySelector("summary")).not.toBeNull());
    await click(button("theWill")!);
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain("Switch to theWill?");
    await click(button("Cancel")!);
    expect(adapter).not.toHaveBeenCalled();

    await click(button("theWill")!);
    await act(async () => {
      const confirm = button("Switch Platform")!;
      confirm.click();
      confirm.click();
    });
    await vi.waitFor(() => expect(adapter).toHaveBeenCalledTimes(1));
    const [config] = adapter.mock.calls[0];
    expect(config.url).toBe("/auth/sso/exchange/create");
    expect(config.headers.get("Authorization")).toBe("Bearer previous-token");
    expect(JSON.parse(config.data)).toEqual({
      TargetPlatformType: "W",
      CodeChallengeMethod: "S256",
      CodeChallenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/)
    });
    expect(button("Switching…")?.disabled).toBe(true);
    await act(async () => finishRequest(ok(config, { Status: 1, Message: "sensitive backend message" })));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Unable to switch to theWill");
    expect(document.body.textContent).not.toContain("sensitive backend message");
    expect(await getSession()).toEqual({ status: "valid", session: oldSession });
  });
});

describe("outgoing exchange validation", () => {
  it("generates a fresh PKCE verifier and puts exchange data only in the trusted fragment", async () => {
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: creationData() }));
    const { action, url: first } = await createSsoRedirectUrl();
    const { url: second } = await createSsoRedirectUrl();
    const fragment = new URLSearchParams(first.hash.slice(1));
    const verifier = fragment.get("CodeVerifier")!;
    const request = JSON.parse(adapter.mock.calls[0][0].data);
    expect(action).toBe("SSO");
    expect(first.origin + first.pathname + first.search).toBe(willOrigin + "/sso/callback");
    expect(Object.fromEntries(fragment)).toEqual({ ...exchange, CodeVerifier: verifier });
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(request.CodeChallenge).toBe(createHash("sha256").update(verifier, "ascii").digest("base64url"));
    expect(second.hash).not.toBe(first.hash);
  });

  it.each([
    "https://evil.example/sso/callback",
    "http://stg.thewill.my/sso/callback",
    "https://stg.thewill.my.evil.example/sso/callback",
    "https://stg.thewill.my:8443/sso/callback",
    "https://user:pass@stg.thewill.my/sso/callback",
    willOrigin + "/login",
    willOrigin + "/sso/callback?redirect=https://evil.example",
    willOrigin + "/sso/callback#unexpected"
  ])("rejects destination %s", async (TargetUrl) => {
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: creationData({ TargetUrl }) }));
    await expect(createSsoRedirectUrl()).rejects.toThrow("Invalid SSO destination");
  });

  it.each([{ SwitchAction: undefined }, { ExchangeID: "invalid" }, { TargetPlatformType: "V" }, { ExpiresAtUtc: "2000-01-01T00:00:00Z" }])(
    "rejects invalid creation data (%j)",
    async (data) => {
      adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: creationData(data) }));
      await expect(createSsoRedirectUrl()).rejects.toThrow("Invalid SSO exchange response");
    }
  );

  it("requires a configured destination before creating an exchange", async () => {
    vi.stubEnv("VITE_SSO_WILL_ORIGIN", undefined);
    await expect(createSsoRedirectUrl()).rejects.toThrow("SSO destination is not configured");
    expect(adapter).not.toHaveBeenCalled();
  });
});

describe("advisor signup destination validation", () => {
  it.each([
    { origin: willOrigin, code: "AGENT%20A", dev: false },
    { origin: "http://localhost:5175", code: "AGENT-123", dev: true }
  ])("accepts a safely encoded signup URL at $origin", async ({ origin, code, dev }) => {
    vi.stubEnv("VITE_SSO_WILL_ORIGIN", origin);
    vi.stubEnv("DEV", dev);
    await saveSession(oldSession);
    const SignupUrl = `${origin}/advisor/signup/${code}`;
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: signupData({ SignupUrl, ReferralCode: decodeURIComponent(code) }) }));
    const result = await createSsoRedirectUrl();
    expect(result.action).toBe("SIGNUP_REQUIRED");
    expect(result.url.href).toBe(SignupUrl);
  });

  it.each([
    null,
    "/advisor/signup/AGENT-123",
    "https://evil.example/advisor/signup/AGENT-123",
    "https://user:pass@stg.thewill.my/advisor/signup/AGENT-123",
    willOrigin + "/advisor/signup/",
    willOrigin + "/signup/AGENT-123",
    signupUrl + "/extra",
    signupUrl + "?",
    signupUrl + "?next=/login",
    signupUrl + "#",
    signupUrl + "#fragment",
    signupUrl + "%2Fextra",
    signupUrl + "%5Cextra",
    signupUrl + "%252Fextra",
    signupUrl + "%00",
    signupUrl + "%broken",
    willOrigin + "/advisor/signup/%2e%2E",
    willOrigin + "/extra/../advisor/signup/AGENT-123"
  ])("rejects malformed or untrusted signup URLs (%s)", async (SignupUrl) => {
    await saveSession(oldSession);
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: signupData({ SignupUrl }) }));
    await expect(createSsoRedirectUrl()).rejects.toThrow("Invalid advisor signup destination");
  });

  it.each([
    { origin: "http://stg.thewill.my", dev: true },
    { origin: "http://localhost:5175", dev: false }
  ])("rejects insecure signup at $origin (development = $dev)", async ({ origin, dev }) => {
    vi.stubEnv("VITE_SSO_WILL_ORIGIN", origin);
    vi.stubEnv("DEV", dev);
    await saveSession(oldSession);
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: signupData({ SignupUrl: origin + "/advisor/signup/AGENT-123" }) }));
    await expect(createSsoRedirectUrl()).rejects.toThrow("Invalid advisor signup destination");
  });

  it.each([null, ...staffRoles])("rejects signup when the authenticated role is %s", async (role) => {
    if (role) await saveSession({ ...oldSession, role });
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: signupData() }));
    await expect(createSsoRedirectUrl()).rejects.toThrow("Advisor signup requires an authenticated agent");
  });

  it("rejects signup for a target platform other than theWill", async () => {
    await saveSession(oldSession);
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: signupData({ TargetPlatformType: "V" }) }));
    await expect(createSsoRedirectUrl()).rejects.toThrow("Invalid SSO exchange response");
  });
});

describe("public theTrust callback", () => {
  it("scrubs the URL before an anonymous redemption and authenticates under StrictMode with outgoing SSO disabled", async () => {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    adapter.mockImplementation(async (config) => {
      expect(window.location.hash).toBe("");
      expect(config.url).toBe("/auth/sso/exchange/redeem");
      expect(config.headers.has("Authorization")).toBe(false);
      expect(JSON.parse(config.data)).toEqual(exchange);
      return ok(config, { Status: 0, Data: loginData });
    });

    await mount(callbackUrl(), <><AppRoutes /><AuthState /></>);

    await waitForUi(() => expect(window.location.pathname).toBe("/dashboard"));
    expect(document.querySelector("h1")?.textContent).toBe("Dashboard");
    expect(document.querySelector("output")?.textContent).toBe("authenticated:Destination Member");
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(writes.mock.calls.filter(([key]) => key === sessionKey)).toHaveLength(1);
    expect(await getSession()).toEqual({
      status: "valid",
      session: expect.objectContaining({
        userId: "112", name: loginData.DisplayName, email: loginData.Email, role: loginData.Role,
        token: loginData.Token, accessToken: loginData.Token, signalRToken: loginData.SignalRToken,
        roleName: loginData.RoleName, avatarUrl: loginData.AvatarUrl, AvatarUrl: loginData.AvatarUrl,
        referenceCodes: loginData.ReferenceCodes, ReferenceCodes: loginData.ReferenceCodes,
        redirects: loginData.Redirects, Redirects: loginData.Redirects, RedirectRecords: loginData.RedirectRecords,
        access: loginData.Access, rememberMe: true
      })
    });
    const serializedSession = window.localStorage.getItem(sessionKey);
    expect(serializedSession).toBeTruthy();
    expect(JSON.parse(serializedSession!)).not.toHaveProperty("rememberMeToken");
    expect(window.localStorage.getItem(sessionHashKey)).toBeTruthy();
    expect(window.sessionStorage.getItem(sessionKey)).toBeNull();
    expect(window.sessionStorage.getItem(sessionHashKey)).toBeNull();

    // Recreate the app with fresh tab storage and the same origin's local storage.
    await act(async () => root.unmount());
    document.body.replaceChildren();
    window.sessionStorage.clear();
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await mount("/dashboard", <><AppRoutes /><AuthState /></>);
    await waitForUi(() => expect(document.querySelector("output")?.textContent).toBe("authenticated:Destination Member"));
    expect(document.querySelector("h1")?.textContent).toBe("Dashboard");
    expect(adapter).toHaveBeenCalledTimes(1);

    // Check expiry cleanup on a protected request while already at the login URL.
    window.history.replaceState(null, "", "/login");
    adapter.mockImplementation(async (config) => {
      expect(config.headers.get("Authorization")).toBe(`Bearer ${loginData.Token}`);
      throw new AxiosError("Unauthorized", "ERR_BAD_REQUEST", config, undefined, {
        ...ok(config, { Code: "TOKEN_EXPIRED" }), status: 401, statusText: "Unauthorized"
      });
    });
    await expect(apiClient.get("/auth/me")).rejects.toMatchObject({ status: 401, isAuthSessionError: true });
    expect(await getSession()).toEqual({ status: "none" });
  });

  it("rejects a tampered local SSO session on restoration", async () => {
    adapter.mockImplementation(async (config) => ok(config, {
      Status: 0, Data: { ...loginData, RememberMeToken: undefined }
    }));
    await mount(callbackUrl(), <AppRoutes />);
    await waitForUi(() => expect(window.location.pathname).toBe("/dashboard"));

    const storedSession = JSON.parse(window.localStorage.getItem(sessionKey)!);
    expect(storedSession).not.toHaveProperty("rememberMeToken");
    window.localStorage.setItem(sessionKey, JSON.stringify({ ...storedSession, role: "SA" }));

    await act(async () => root.unmount());
    document.body.replaceChildren();
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await mount("/dashboard", <><AppRoutes /><AuthState /></>);
    await waitForUi(() => expect(document.querySelector("h1")?.textContent).toBe("Invalid session"));
    expect(document.querySelector("output")?.textContent).toBe("tampered:");
    expect(window.localStorage.getItem(sessionKey)).toBeNull();
    expect(window.localStorage.getItem(sessionHashKey)).toBeNull();
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("replaces a remembered destination session only after the response succeeds", async () => {
    await saveSession({ ...oldSession, rememberMe: true });
    window.localStorage.setItem("trust-fund-sidebar-collapsed", "true");
    let finishRequest!: (response: AxiosResponse) => void;
    adapter.mockImplementation(() => new Promise((resolve) => { finishRequest = resolve; }));
    await mount(callbackUrl(), <><AppRoutes /><AuthState /></>);
    expect(document.querySelector("h1")?.textContent).toBe("Switching to theTrust");
    expect(document.querySelector(".lucide-arrow-left-right")).not.toBeNull();
    expect(document.body.textContent).toContain("Securely connecting your account. Please wait...");
    expect(document.querySelector('[role="status"]')?.textContent).toBe("Verifying your session");
    expect(document.querySelector('[role="status"] .lucide-loader-circle.animate-spin')).not.toBeNull();
    expect(window.localStorage.getItem(sessionKey)).toContain(oldSession.name);
    const [config] = adapter.mock.calls[0];
    expect(config.headers.has("Authorization")).toBe(false);
    await act(async () => finishRequest(ok(config, { Status: 0, Data: loginData })));
    await waitForUi(() => expect(window.location.pathname).toBe("/dashboard"));
    expect(window.localStorage.getItem(sessionKey)).toContain(loginData.DisplayName);
    expect(window.localStorage.getItem(sessionHashKey)).toBeTruthy();
    expect(window.localStorage.getItem("trust-fund-sidebar-collapsed")).toBe("true");
    expect(document.querySelector("output")?.textContent).toBe("authenticated:Destination Member");
  });

  it("updates the pending status at five seconds and stops loading on failure without retrying", async () => {
    vi.useFakeTimers();
    let failRequest!: (error: Error) => void;
    adapter.mockImplementation(() => new Promise((_, reject) => { failRequest = reject; }));
    await mount(callbackUrl(), <AppRoutes />);

    await act(async () => { vi.advanceTimersByTime(4_999); });
    expect(document.querySelector('[role="status"]')?.textContent).toBe("Verifying your session");

    await act(async () => { vi.advanceTimersByTime(1); });
    expect(document.querySelector('[role="status"]')?.textContent).toBe("Still connecting. Please wait...");
    expect(document.querySelector('[role="status"] .animate-spin')).not.toBeNull();
    expect(adapter).toHaveBeenCalledTimes(1);

    await act(async () => failRequest(new AxiosError("Network Error", "ERR_NETWORK")));
    expect(document.querySelector('[role="status"]')).toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(failureMessage);
    expect(document.querySelector('a[href="/login"]')?.textContent).toBe("Back to Login");
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("can recover from a previously tampered destination session", async () => {
    window.sessionStorage.setItem(sessionKey, JSON.stringify(oldSession));
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: loginData }));
    await mount(callbackUrl(), <AppRoutes />);
    await waitForUi(() => expect(window.location.pathname).toBe("/dashboard"));
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(await getSession()).toMatchObject({ status: "valid", session: { name: loginData.DisplayName } });
  });

  it.each([
    "",
    "ExchangeID=invalid&ExchangeCode=" + exchange.ExchangeCode + "&CodeVerifier=" + exchange.CodeVerifier,
    new URLSearchParams({ ...exchange, CodeVerifier: "invalid" }).toString(),
    new URLSearchParams(exchange).toString() + "&ExchangeID=" + exchange.ExchangeID,
    new URLSearchParams(exchange).toString() + "&extra=unexpected"
  ])("clears malformed fragments without redeeming", async (fragment) => {
    await mount(callbackUrl(fragment), <AppRoutes />);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/sso/callback");
    expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(failureMessage);
    expect(document.querySelector('a[href="/login"]')).not.toBeNull();
    expect(adapter).not.toHaveBeenCalled();
  });

  it.each(["expired", "consumed", "invalid verifier", "membership rejected"])(
    "handles an %s exchange without retrying or clearing the previous session",
    async (reason) => {
      await saveSession(oldSession);
      adapter.mockImplementation(async (config) => {
        throw new AxiosError("Private backend error", undefined, config, undefined, {
          ...ok(config, { Status: 1, Message: reason }),
          status: 401
        });
      });
      await mount(callbackUrl(), <AppRoutes />);
      expect(adapter).toHaveBeenCalledTimes(1);
      expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(failureMessage);
      expect(document.body.textContent).not.toContain("Private backend error");
      expect(await getSession()).toEqual({ status: "valid", session: oldSession });
      await click(document.querySelector<HTMLAnchorElement>('a[href="/login"]')!);
      expect(window.location.pathname).toBe("/login");
      expect(await getSession()).toEqual({ status: "none" });
    }
  );

  it.each([{ Token: "" }, { UserId: undefined }, { Role: undefined }, { DisplayName: undefined }, { Email: undefined }])(
    "rejects incomplete login data even for a known account (%j)",
    async (data) => {
      adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: { ...loginData, UserName: "admin", ...data } }));
      await mount(callbackUrl(), <AppRoutes />);
      expect(adapter).toHaveBeenCalledTimes(1);
      expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(failureMessage);
      expect(await getSession()).toEqual({ status: "none" });
    }
  );

  it("offers sign-in and avoids retrying when redemption fails on the network", async () => {
    adapter.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));
    await mount(callbackUrl(), <AppRoutes />);
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(failureMessage);
    expect(document.querySelector('a[href="/login"]')).not.toBeNull();
  });

  it("preserves a valid previous session when destination persistence fails after redemption", async () => {
    await saveSession(oldSession);
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === sessionKey) throw new DOMException("Storage is full", "QuotaExceededError");
      setItem.call(this, key, value);
    });
    adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: loginData }));
    await mount(callbackUrl(), <AppRoutes />);
    expect(adapter).toHaveBeenCalledTimes(1);
    await waitForUi(() => expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(failureMessage));
    expect(await getSession()).toEqual({ status: "valid", session: oldSession });
  });
});

it.each([true, false])("preserves password login storage for Remember Me = %s and clears both stores on logout", async (rememberMe) => {
  vi.stubEnv("VITE_MERCHANT_ID", "test-merchant");
  adapter.mockImplementation(async (config) => ok(config, { Status: 0, Data: loginData }));
  await mount("/login", <AuthState rememberMe={rememberMe} />);
  await click(button("Normal login")!);
  expect(adapter.mock.calls[0][0].url).toBe("/auth/login");
  expect(JSON.parse(adapter.mock.calls[0][0].data).RememberMe).toBe(rememberMe);
  await waitForUi(() => expect(document.querySelector("output")?.textContent).toBe("authenticated:Destination Member"));
  expect(await getSession()).toMatchObject({ status: "valid", session: { rememberMe, rememberMeToken: loginData.RememberMeToken, access: loginData.Access } });
  const selected = rememberMe ? window.localStorage : window.sessionStorage;
  const other = rememberMe ? window.sessionStorage : window.localStorage;
  for (const key of [sessionKey, sessionHashKey]) {
    expect(selected.getItem(key)).toBeTruthy();
    expect(other.getItem(key)).toBeNull();
    other.setItem(key, selected.getItem(key)!);
  }
  await click(button("Normal logout")!);
  expect(document.querySelector("output")?.textContent).toBe("unauthenticated:");
  expect(await getSession()).toEqual({ status: "none" });
  for (const store of [window.localStorage, window.sessionStorage]) {
    expect(store.getItem(sessionKey)).toBeNull();
    expect(store.getItem(sessionHashKey)).toBeNull();
  }
});
