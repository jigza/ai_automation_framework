import type { Frame, Page } from "playwright";
import type { RawCollectedElement } from "./rawElement.js";

export interface CollectOptions {
  scopeSelector?: string;
}

function collectInDocument(scopeSelector: string | undefined): {
  elements: RawCollectedElement[];
  error?: string;
} {
  /** Interactive controls + common headings/labels (SPA-friendly roles included). */
  const SELECTORS = [
    "button",
    "a[href]",
    "input",
    "select",
    "textarea",
    "label",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    '[role="button"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[role="tab"]',
    '[role="textbox"]',
    '[role="searchbox"]',
    '[role="combobox"]',
    '[role="switch"]',
    '[role="heading"]',
    '[contenteditable="true"]',
  ].join(",");

  const doc = document;
  const scopeEl = scopeSelector ? doc.querySelector(scopeSelector) : null;
  if (scopeSelector && !scopeEl) {
    return { elements: [], error: `scopeSelector not found: ${scopeSelector}` };
  }

  const scopeRoot: Element | null = scopeEl;
  const top = scopeRoot ?? doc.documentElement;
  const out: RawCollectedElement[] = [];

  function inScope(el: Element): boolean {
    if (!scopeRoot) return true;
    return scopeRoot === el || scopeRoot.contains(el);
  }

  function hostIndex(host: Element): number {
    const p = host.parentElement;
    if (!p) return 0;
    return Array.prototype.indexOf.call(p.children, host);
  }

  function headingLevelFor(el: Element, tag: string, role: string | null): number | undefined {
    const m = /^h([1-6])$/.exec(tag);
    if (m) return parseInt(m[1], 10);
    if (role === "heading") {
      const al = el.getAttribute("aria-level");
      if (al) {
        const n = parseInt(al, 10);
        if (n >= 1 && n <= 6) return n;
      }
    }
    return undefined;
  }

  function pushIfMatch(el: Element, shadowPath: number[]) {
    if (!inScope(el) || !el.matches(SELECTORS)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const tag = el.tagName.toLowerCase();
    const aria = el.getAttribute("aria-label");
    const roleAttr = el.getAttribute("role");
    let textSnippet = "";
    if (aria) textSnippet = aria.slice(0, 120);
    else textSnippet = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120);

    const hl = headingLevelFor(el, tag, roleAttr);

    out.push({
      tag,
      id: el.id || undefined,
      role: roleAttr || undefined,
      dataTestId: el.getAttribute("data-testid") || undefined,
      nameAttr: el.getAttribute("name") || undefined,
      type: el.getAttribute("type") || undefined,
      placeholder: el.getAttribute("placeholder") || undefined,
      ariaLabel: aria || undefined,
      href: el.getAttribute("href") || undefined,
      textSnippet,
      shadowPath: shadowPath.slice(),
      headingLevel: hl,
    });
  }

  function walk(el: Element, shadowPath: number[]) {
    if (!inScope(el)) return;
    pushIfMatch(el, shadowPath);
    for (const child of el.children) {
      walk(child, shadowPath);
    }
    if (el.shadowRoot) {
      const nextPath = shadowPath.concat(hostIndex(el));
      const sr = el.shadowRoot;
      for (const child of sr.children) {
        if (child.nodeType === Node.ELEMENT_NODE) walk(child as Element, nextPath);
      }
    }
  }

  walk(top, []);

  return { elements: out };
}

export async function collectFromFrame(
  frame: Frame,
  framePath: string[],
  options: CollectOptions,
): Promise<{ framePath: string[]; elements: RawCollectedElement[] }> {
  const result = await frame.evaluate(collectInDocument, options.scopeSelector);

  if (result.error) {
    throw new Error(`Frame [${framePath.join(" > ")}]: ${result.error}`);
  }

  return {
    framePath,
    elements: result.elements,
  };
}

export interface FrameChunk {
  frame: Frame;
  framePath: string[];
  elements: RawCollectedElement[];
}

/** Collect from every non-detached frame on the page (keeps Frame handles for validation). */
export async function collectFromPage(page: Page, scopeSelector?: string): Promise<FrameChunk[]> {
  const frames = page.frames().filter((f) => {
    try {
      return !f.isDetached();
    } catch {
      return false;
    }
  });

  const results: FrameChunk[] = [];

  for (const frame of frames) {
    const isMain = frame === page.mainFrame();
    const framePath = isMain
      ? ["main"]
      : [`iframe:${frame.name() || new URL(frame.url()).pathname || "anonymous"}`];

    try {
      const chunk = await collectFromFrame(frame, framePath, { scopeSelector });
      results.push({ frame, framePath: chunk.framePath, elements: chunk.elements });
    } catch {
      // Inaccessible frame
    }
  }

  return results;
}
