import type { Page } from "playwright";

const INTERACTIVE =
  "input, textarea, select, button, a[href], [role=\"textbox\"], [role=\"button\"], [role=\"link\"], [role=\"heading\"], h1, h2, h3";

/**
 * Best-effort wait so SPAs (React/Vue) can render inputs and links before we walk the DOM.
 * Skips long `networkidle` waits for `file:` URLs (they can hang). Safe to no-op on timeout.
 */
export async function waitForInteractivePaint(page: Page, timeoutMs: number): Promise<void> {
  const t = Math.max(5_000, Math.min(timeoutMs, 45_000));
  const url = page.url();
  const isFile = url.startsWith("file:");
  if (!isFile) {
    await page.waitForLoadState("networkidle", { timeout: t }).catch(() => {});
  }
  // Main frame only: file fixtures that are iframe shells have no interactive nodes here — use a short timeout.
  const interactiveWait = isFile ? 2_000 : Math.min(20_000, t);
  await page
    .waitForSelector(INTERACTIVE, { state: "visible", timeout: interactiveWait })
    .catch(() => {});
}
