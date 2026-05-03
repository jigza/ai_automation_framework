import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser, BrowserContext, Page } from "playwright";
import { chromium } from "playwright";
import type { Target, PageResult, ExtractedElement } from "../report/types.js";
import { hashElementId } from "../hashElementId.js";
import { collectFromPage } from "./collect.js";
import {
  buildCandidateSpecs,
  fingerprintFromRaw,
  specsToCandidates,
} from "./candidates.js";
import { applyIgnoreRules } from "../ignore/applyIgnoreRules.js";
import type { IgnoreRule } from "../report/types.js";
import { hasDefaultAuthCredentials, runDefaultLogin } from "../auth/defaultLogin.js";
import { waitForInteractivePaint } from "./pageReady.js";
import { attachSuggestedKeys } from "./suggestedKeys.js";

export interface ExtractRunOptions {
  storageState?: string;
  authScript?: string;
  headed?: boolean;
  waitUntil?: "load" | "domcontentloaded" | "networkidle";
  timeoutMs?: number;
  noIgnore?: boolean;
}

async function runAuthScript(
  page: Page,
  context: BrowserContext,
  scriptPath: string,
): Promise<void> {
  const abs = resolve(scriptPath);
  const mod = await import(pathToFileURL(abs).href);
  const fn = (mod as { default?: unknown; auth?: unknown }).default ?? (mod as { auth?: unknown }).auth;
  if (typeof fn !== "function") {
    throw new Error(
      `Auth script "${abs}" must export a default async function (page, context) => Promise<void>`,
    );
  }
  await (fn as (p: Page, c: BrowserContext) => Promise<void>)(page, context);
}

export async function extractSingleTarget(
  browser: Browser,
  target: Target,
  globalIgnoreRules: IgnoreRule[],
  options: ExtractRunOptions,
): Promise<PageResult> {
  const waitUntil = target.waitUntil ?? options.waitUntil ?? "domcontentloaded";
  const timeout = target.timeoutMs ?? options.timeoutMs ?? 60_000;

  if (
    target.requiresAuth &&
    !options.storageState &&
    !options.authScript &&
    !hasDefaultAuthCredentials()
  ) {
    return {
      targetName: target.name,
      requestedUrl: target.url,
      finalUrl: "",
      error:
        `Target "${target.name}" has requiresAuth: true but no auth method was configured. ` +
        `Provide --storage-state and/or --auth-script, or set AUTH_USER (or AUTH_EMAIL) and AUTH_PASSWORD ` +
        `(or AUTH_PASS) for built-in login after navigation.`,
      elements: [],
    };
  }

  const context = await browser.newContext({
    storageState: options.storageState,
  });

  const page = await context.newPage();

  try {
    if (target.requiresAuth && options.authScript) {
      await runAuthScript(page, context, options.authScript);
    }

    await page.goto(target.url, { waitUntil, timeout });

    if (target.requiresAuth && !options.authScript && hasDefaultAuthCredentials()) {
      await runDefaultLogin(page, context);
    }

    await waitForInteractivePaint(page, timeout);

    const title = await page.title();
    const finalUrl = page.url();

    const chunks = await collectFromPage(page, target.scopeSelector);

    const mergedRules: IgnoreRule[] = [
      ...globalIgnoreRules,
      ...(target.ignoreLocators ?? []),
    ];

    const elements: ExtractedElement[] = [];
    let stableIndex = 0;

    for (const chunk of chunks) {
      for (const raw of chunk.elements) {
        const fp = fingerprintFromRaw(raw, chunk.framePath);
        const specs = buildCandidateSpecs(raw);
        const candidates = await specsToCandidates(chunk.frame, specs);
        const warnings: string[] = [];
        if (!candidates.some((c) => c.validation === "unique")) {
          warnings.push("No candidate resolved to a unique locator in this frame.");
        }

        const elementId = hashElementId(chunk.framePath, fp, stableIndex++);
        elements.push({
          elementId,
          fingerprint: fp,
          candidates,
          warnings,
          reviewStatus: "pending",
        });
      }
    }

    let processed = elements;
    if (!options.noIgnore && mergedRules.length > 0) {
      processed = applyIgnoreRules(elements, mergedRules);
    }

    processed = attachSuggestedKeys(processed, target.name);

    return {
      targetName: target.name,
      requestedUrl: target.url,
      finalUrl,
      title,
      elements: processed,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      targetName: target.name,
      requestedUrl: target.url,
      finalUrl: "",
      error: msg,
      elements: [],
    };
  } finally {
    await context.close();
  }
}

export async function runExtractions(
  targets: Target[],
  globalIgnoreRules: IgnoreRule[],
  options: ExtractRunOptions,
): Promise<PageResult[]> {
  const browser = await chromium.launch({ headless: !options.headed });
  try {
    const pages: PageResult[] = [];
    for (const target of targets) {
      pages.push(await extractSingleTarget(browser, target, globalIgnoreRules, options));
    }
    return pages;
  } finally {
    await browser.close();
  }
}
