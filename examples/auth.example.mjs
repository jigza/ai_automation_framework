/**
 * Example **custom** auth module for `locator-extract extract --auth-script ...`
 *
 * For many apps you can skip this file entirely and rely on **built-in login**
 * (set AUTH_USER + AUTH_PASSWORD) after navigation—see README → Authentication.
 *
 * - Save as a `.mjs` file (or `.js` with "type": "module" in package.json).
 * - Do not put real passwords in the repo; use process.env in your own copy.
 * - The CLI resolves `<path>` from your **current working directory** when you run the command.
 */

/**
 * @param {import('playwright').Page} page
 * @param {import('playwright').BrowserContext} context
 */
async function auth(page, context) {
  void context;
  const origin = process.env.AUTH_ORIGIN ?? "https://app.example.com";
  const user = process.env.AUTH_USER;
  const pass = process.env.AUTH_PASS;
  if (!user || !pass) {
    throw new Error("Set AUTH_USER and AUTH_PASS (or replace this script with your flow).");
  }

  await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel(/email|user/i).fill(user);
  await page.getByLabel(/password/i).fill(pass);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL(/dashboard|home|\//, { timeout: 30_000 });
}

export default auth;
export { auth };
