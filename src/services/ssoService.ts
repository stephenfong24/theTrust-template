import { authApi, type SsoExchangeRedeemRequest } from "../api/authApi";
import { mapSsoLoginResponse } from "./authService";
import { getSession, getSessionToken } from "./sessionService";

export const ssoCallbackPath = "/sso/callback";

const exchangeIdPattern = /^(?!00000000-0000-0000-0000-000000000000$)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exchangeCodePattern = /^[A-Za-z0-9_-]{43}$/;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/;

function toBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function createSsoRedirectUrl() {
  const allowedOrigin = import.meta.env.VITE_SSO_WILL_ORIGIN;
  if (!allowedOrigin) throw new Error("SSO destination is not configured.");

  const verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const response = await authApi.createSsoExchange(toBase64Url(new Uint8Array(digest)));
  const data = response?.Data;

  if (response?.Status !== 0 || data?.TargetPlatformType !== "W") {
    throw new Error("Invalid SSO exchange response.");
  }

  if (data.SwitchAction === "SIGNUP_REQUIRED") {
    const source = await getSession();
    if (source.status !== "valid" || source.session.role !== "AG" || !getSessionToken(source.session)) {
      throw new Error("Advisor signup requires an authenticated agent.");
    }
    return { action: data.SwitchAction, url: validateSignupUrl(data.SignupUrl, allowedOrigin) };
  }

  if (data.SwitchAction !== "SSO" ||
      typeof data.ExchangeID !== "string" || !exchangeIdPattern.test(data.ExchangeID) ||
      typeof data.ExchangeCode !== "string" || !exchangeCodePattern.test(data.ExchangeCode) ||
      typeof data.TargetUrl !== "string" ||
      typeof data.ExpiresAtUtc !== "string" || !(Date.parse(data.ExpiresAtUtc) > Date.now())) {
    throw new Error("Invalid SSO exchange response.");
  }

  const target = new URL(data.TargetUrl);
  if ((target.protocol !== "https:" && target.protocol !== "http:") ||
      target.origin !== allowedOrigin || target.href !== `${allowedOrigin}${ssoCallbackPath}`) {
    throw new Error("Invalid SSO destination.");
  }

  target.hash = new URLSearchParams({
    ExchangeID: data.ExchangeID,
    ExchangeCode: data.ExchangeCode,
    CodeVerifier: verifier
  }).toString();
  return { action: data.SwitchAction, url: target };
}

function validateSignupUrl(signupUrl: string | null, allowedOrigin: string): URL {
  const prefix = `${allowedOrigin}/advisor/signup/`;
  if (typeof signupUrl !== "string" || !signupUrl.startsWith(prefix)) {
    throw new Error("Invalid advisor signup destination.");
  }

  const segment = signupUrl.slice(prefix.length);
  if (!/^(?:[A-Za-z0-9._~-]|%[0-9a-f]{2})+$/i.test(segment)) {
    throw new Error("Invalid advisor signup destination.");
  }

  const referralCode = decodeURIComponent(segment);
  const target = new URL(signupUrl);
  const localhostDevelopment = import.meta.env.DEV && target.protocol === "http:" && target.hostname === "localhost";
  if (!referralCode.trim() || /[\\/%\u0000-\u001f\u007f]/.test(referralCode) ||
      target.origin !== allowedOrigin || target.href !== signupUrl ||
      (target.protocol !== "https:" && !localhostDevelopment)) {
    throw new Error("Invalid advisor signup destination.");
  }
  return target;
}

export async function redeemSsoCallback() {
  const { hash, pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search);
  const data = parseExchangeFragment(hash);
  const response = await authApi.redeemSsoExchange(data);
  return mapSsoLoginResponse(response);
}

function parseExchangeFragment(fragment: string): SsoExchangeRedeemRequest {
  const params = new URLSearchParams(fragment.slice(1));
  const ExchangeID = params.get("ExchangeID");
  const ExchangeCode = params.get("ExchangeCode");
  const CodeVerifier = params.get("CodeVerifier");

  if (Array.from(params).length !== 3 ||
      !ExchangeID || !exchangeIdPattern.test(ExchangeID) ||
      !ExchangeCode || !exchangeCodePattern.test(ExchangeCode) ||
      !CodeVerifier || !verifierPattern.test(CodeVerifier)) {
    throw new Error("Invalid SSO callback.");
  }

  return { ExchangeID, ExchangeCode, CodeVerifier };
}
