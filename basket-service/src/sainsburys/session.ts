import type { Page } from "playwright";

import type { Credentials } from "../types.js";
import { log } from "../logger.js";
import { actionPause } from "../pacing.js";
import { humanClick, humanType } from "./browser.js";
import { resolveFirst, resolveOptional } from "./selectors.js";

export const HOME_URL = "https://www.sainsburys.co.uk/";
export const BASKET_URL = "https://www.sainsburys.co.uk/gol-ui/trolley";

export type LoginOutcome = "ok" | "two_factor" | "failed";

/**
 * Dismiss the cookie consent banner if present. Optional — the page is usable
 * without dismissing it, but the banner can overlap the "Log in" control.
 */
export async function acceptCookies(page: Page): Promise<void> {
  const btn = await resolveOptional(
    page,
    "cookie-accept",
    [
      { tier: "role", desc: 'button name=/continue and accept|accept all/i', build: (s) => s.getByRole("button", { name: /continue and accept|accept all cookies|accept all|allow all|i accept/i }) },
      { tier: "role", desc: 'link name=/continue and accept|accept all/i', build: (s) => s.getByRole("link", { name: /continue and accept|accept all cookies|accept all|allow all|i accept/i }) },
      { tier: "text", desc: '/continue and accept|accept all/i', build: (s) => s.getByText(/continue and accept|accept all cookies|accept all/i) },
      { tier: "testid", desc: "#onetrust-accept-btn-handler", build: (s) => s.locator("#onetrust-accept-btn-handler, [data-testid*='accept' i]") },
    ],
    { timeout: 15000, url: page.url() }
  );
  if (btn) {
    await humanClick(btn);
    log.info("cookie banner dismissed");
  }
}

/**
 * Drive the full log-in flow. Returns:
 *   "ok"          — authenticated, ready to shop.
 *   "two_factor"  — a verification-code / OTP step was shown; surfaced to caller.
 *   "failed"      — credentials rejected or login page never progressed.
 */
export async function login(page: Page, creds: Credentials): Promise<LoginOutcome> {
  await page.goto(HOME_URL, { waitUntil: "domcontentloaded" });
  await acceptCookies(page);

  // Open the login page from the home header.
  const loginEntry = await resolveFirst(
    page,
    "header-login-link",
    [
      { tier: "role", desc: "link name=/log ?in/i", build: (s) => s.getByRole("link", { name: /log ?in/i }) },
      { tier: "role", desc: "button name=/log ?in/i", build: (s) => s.getByRole("button", { name: /log ?in/i }) },
      { tier: "text", desc: "/log ?in/i", build: (s) => s.getByText(/log ?in/i) },
      { tier: "testid", desc: "[data-testid*='login']", build: (s) => s.locator("[data-testid*='login'], [data-test-id*='login']") },
    ],
    { url: page.url() }
  );
  await humanClick(loginEntry);
  await page.waitForLoadState("domcontentloaded");

  // Sainsbury's shows an account-type chooser (Groceries / Nectar / Argos / Tu).
  // Pick "Groceries account". Optional — skipped if the chooser isn't shown.
  const groceriesOpt = await resolveOptional(
    page,
    "login-groceries-account",
    [
      { tier: "role", desc: "link name=/groceries account/i", build: (s) => s.getByRole("link", { name: /groceries account/i }) },
      { tier: "role", desc: "button name=/groceries account/i", build: (s) => s.getByRole("button", { name: /groceries account/i }) },
      { tier: "role", desc: "menuitem name=/groceries/i", build: (s) => s.getByRole("menuitem", { name: /groceries/i }) },
      { tier: "text", desc: "/groceries account/i", build: (s) => s.getByText(/groceries account/i) },
    ],
    { timeout: 8000, url: page.url() }
  );
  if (groceriesOpt) {
    await humanClick(groceriesOpt);
    await page.waitForLoadState("domcontentloaded");
  }

  // The login page is a separate Sainsbury's subdomain with its OWN cookie
  // banner ("Accept all cookies") — dismiss it too before filling the form.
  await acceptCookies(page);

  // Email + password.
  const email = await resolveFirst(
    page,
    "login-email",
    [
      { tier: "label", desc: "label=/email/i", build: (s) => s.getByLabel(/email/i) },
      { tier: "role", desc: "textbox name=/email/i", build: (s) => s.getByRole("textbox", { name: /email/i }) },
      { tier: "css", desc: "input[type=email], #username", build: (s) => s.locator("input[type='email'], input#username, input[name='username']") },
    ],
    { url: page.url() }
  );
  await humanType(email, creds.email);

  const password = await resolveFirst(
    page,
    "login-password",
    [
      { tier: "label", desc: "label=/password/i", build: (s) => s.getByLabel(/password/i) },
      { tier: "css", desc: "input[type=password]", build: (s) => s.locator("input[type='password']") },
    ],
    { url: page.url() }
  );
  await humanType(password, creds.password);

  const submit = await resolveFirst(
    page,
    "login-submit",
    [
      { tier: "role", desc: "button name=/log ?in|sign ?in/i", build: (s) => s.getByRole("button", { name: /log ?in|sign ?in/i }) },
      { tier: "css", desc: "button[type=submit]", build: (s) => s.locator("button[type='submit']") },
    ],
    { url: page.url() }
  );
  await humanClick(submit);

  // Wait for navigation/settle, then classify the outcome.
  await page.waitForLoadState("networkidle").catch(() => {});
  await actionPause();

  // 2FA / device-verification step?
  const twoFactor = await resolveOptional(
    page,
    "two-factor-prompt",
    [
      { tier: "text", desc: "/verification code|one-time|enter the code|we'?ve sent/i", build: (s) => s.getByText(/verification code|one[- ]time|enter the code|we'?ve sent you a code|2-step/i) },
      { tier: "css", desc: "input[autocomplete=one-time-code]", build: (s) => s.locator("input[autocomplete='one-time-code'], input[name*='otp' i], input[name*='code' i]") },
    ],
    { timeout: 4000, url: page.url() }
  );
  if (twoFactor) {
    log.warn("2FA / device verification required — surfacing to caller");
    return "two_factor";
  }

  // Optional "remember this device" interstitial — accept and continue.
  const remember = await resolveOptional(
    page,
    "remember-device",
    [
      { tier: "role", desc: "button name=/remember|continue|not now|skip/i", build: (s) => s.getByRole("button", { name: /remember this device|continue|not now|skip/i }) },
    ],
    { timeout: 3000, url: page.url() }
  );
  if (remember) {
    await humanClick(remember);
    await page.waitForLoadState("networkidle").catch(() => {});
  }

  // Did login fail? Look for an error message or that we're still on a login form.
  const error = await resolveOptional(
    page,
    "login-error",
    [
      { tier: "text", desc: "/incorrect|not recognised|try again|invalid/i", build: (s) => s.getByText(/incorrect|not recognised|wasn'?t recognised|try again|invalid|unable to log/i) },
    ],
    { timeout: 2500, url: page.url() }
  );
  if (error) {
    log.warn("login appears to have failed (error message visible)");
    return "failed";
  }

  // Heuristic: if a password field is still on the page, we never progressed.
  const stillOnLogin = await page
    .locator("input[type='password']")
    .first()
    .isVisible()
    .catch(() => false);
  if (stillOnLogin) {
    log.warn("login did not progress (password field still present)");
    return "failed";
  }

  log.info("login succeeded");
  return "ok";
}
