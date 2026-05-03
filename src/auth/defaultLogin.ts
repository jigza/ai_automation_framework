import type { BrowserContext, Page } from "playwright";

function readCredentials(): { user: string; password: string } | null {
  const user =
    process.env.AUTH_USER?.trim() ||
    process.env.AUTH_EMAIL?.trim() ||
    process.env.LOCATOR_EXTRACT_AUTH_USER?.trim();
  const password =
    process.env.AUTH_PASSWORD?.trim() ||
    process.env.AUTH_PASS?.trim() ||
    process.env.LOCATOR_EXTRACT_AUTH_PASSWORD?.trim();
  if (!user || !password) {
    return null;
  }
  return { user, password };
}

/** True when environment variables allow the built-in login helper to run. */
export function hasDefaultAuthCredentials(): boolean {
  return readCredentials() !== null;
}

export interface DefaultLoginResult {
  /** Whether the helper attempted to submit a form (found password field + credentials). */
  attempted: boolean;
  /** Why the helper skipped (e.g. already authenticated / no form). */
  skippedReason?: string;
}

/**
 * Looks for a typical login or sign-up form on the **current** page (e.g. after redirect from a protected URL),
 * fills credentials from environment variables, and submits.
 *
 * Supported env (first match wins per role):
 * - User: `AUTH_USER`, `AUTH_EMAIL`, `LOCATOR_EXTRACT_AUTH_USER`
 * - Password: `AUTH_PASSWORD`, `AUTH_PASS`, `LOCATOR_EXTRACT_AUTH_PASSWORD`
 *
 * If no `input[type=password]` is visible, returns without error (session may already be valid).
 */
export async function runDefaultLogin(page: Page, _context: BrowserContext): Promise<DefaultLoginResult> {
  void _context;
  const creds = readCredentials();
  if (!creds) {
    return { attempted: false, skippedReason: "no credentials in environment" };
  }

  const passwordLoc = page.locator('input[type="password"]:visible').first();
  const pwdCount = await passwordLoc.count().catch(() => 0);
  if (pwdCount === 0) {
    return { attempted: false, skippedReason: "no visible password field (may already be authenticated)" };
  }

  const formRoot = page.locator("form").filter({ has: passwordLoc }).first();
  const hasForm = (await formRoot.count()) > 0;
  const scope = hasForm ? formRoot : page;

  const userSelectors = [
    'input[type="email"]:visible',
    'input[name="email"]:visible',
    'input[name="username"]:visible',
    'input[name="login"]:visible',
    'input[autocomplete="username"]:visible',
    'input[autocomplete="email"]:visible',
    'input[type="text"]:visible',
  ];

  let userFilled = false;
  for (const sel of userSelectors) {
    const loc = scope.locator(sel).first();
    if ((await loc.count()) > 0) {
      await loc.fill(creds.user, { timeout: 10_000 });
      userFilled = true;
      break;
    }
  }

  if (!userFilled) {
    throw new Error(
      "Built-in auth: found a password field but could not find a username/email text field to fill. Use --auth-script for custom selectors.",
    );
  }

  const pwdInputs = scope.locator('input[type="password"]:visible');
  const nPwd = await pwdInputs.count();
  for (let i = 0; i < nPwd; i++) {
    await pwdInputs.nth(i).fill(creds.password, { timeout: 10_000 });
  }

  const submit = scope
    .getByRole("button", {
      name: /sign in|log in|login|submit|continue|register|sign up|create account/i,
    })
    .first();

  const clicker =
    (await submit.count()) > 0
      ? submit
      : scope.locator('button[type="submit"]:visible, input[type="submit"]:visible').first();

  if ((await clicker.count()) === 0) {
    throw new Error(
      "Built-in auth: could not find a submit button. Use --auth-script for custom flows.",
    );
  }

  await clicker.click({ timeout: 15_000 });
  await page.waitForLoadState("domcontentloaded", { timeout: 45_000 }).catch(() => {});

  return { attempted: true };
}
