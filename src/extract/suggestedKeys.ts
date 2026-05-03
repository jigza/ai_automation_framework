import type { ElementFingerprint, ExtractedElement, SuggestedLocatorKeys } from "../report/types.js";

/** Max length for a single slug fragment after normalization. */
const MAX_FRAGMENT_LEN = 48;

/**
 * Stem selection order aligns with locator bias in `buildCandidateSpecs`:
 * data-testid → id → name+type (form controls) → aria-label → text → heading → href (links) → placeholder → role+hint → fallback.
 */

export type SuggestedKeySource =
  | "data-testid"
  | "id"
  | "nameAttr"
  | "ariaLabel"
  | "textSnippet"
  | "heading"
  | "href"
  | "placeholder"
  | "roleName"
  | "fallback";

/** Normalize to lowercase snake segments for stem / target slugs. */
export function slugifyFragment(s: string): string {
  let t = s.trim().toLowerCase();
  t = t.replace(/[^a-z0-9]+/g, "_");
  t = t.replace(/^_+|_+$/g, "").replace(/_+/g, "_");
  if (t.length > MAX_FRAGMENT_LEN) {
    t = t.slice(0, MAX_FRAGMENT_LEN).replace(/_+$/, "");
  }
  return t || "item";
}

function hrefLastSegment(href: string): string {
  try {
    if (href.startsWith("/") || href.startsWith("./") || href.startsWith("../")) {
      const parts = href.split(/[/]+/).filter(Boolean);
      const last = parts[parts.length - 1] ?? "";
      const q = last.indexOf("?");
      return q >= 0 ? last.slice(0, q) : last;
    }
    const u = new URL(href);
    const parts = u.pathname.split("/").filter(Boolean);
    const last = parts[parts.length - 1] ?? "";
    const q = last.indexOf("?");
    return q >= 0 ? last.slice(0, q) : last;
  } catch {
    return "";
  }
}

export function snakeToCamel(snake: string): string {
  const parts = snake.split("_").filter(Boolean);
  if (parts.length === 0) return "element";
  const head = parts[0];
  let out = head.toLowerCase();
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    if (/^\d+$/.test(p)) {
      out += p;
    } else {
      out += p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
    }
  }
  return out;
}

function deriveStem(
  fp: ElementFingerprint,
  elementId: string,
): { slug: string; source: SuggestedKeySource } {
  if (fp.dataTestId) {
    return { slug: slugifyFragment(fp.dataTestId), source: "data-testid" };
  }

  if (fp.id && /^[a-zA-Z][\w-]*$/.test(fp.id)) {
    return { slug: slugifyFragment(fp.id), source: "id" };
  }

  const formTag = fp.tag === "input" || fp.tag === "select" || fp.tag === "textarea";
  if (formTag && fp.nameAttr) {
    const ty = (fp.type || "text").toLowerCase();
    return { slug: slugifyFragment(`${fp.nameAttr}_${ty}`), source: "nameAttr" };
  }

  if (fp.ariaLabel?.trim()) {
    return { slug: slugifyFragment(fp.ariaLabel), source: "ariaLabel" };
  }

  if (fp.textSnippet?.trim()) {
    return { slug: slugifyFragment(fp.textSnippet.slice(0, 80)), source: "textSnippet" };
  }

  if (fp.role === "heading" && fp.headingLevel !== undefined) {
    const tail = slugifyFragment(`h${fp.headingLevel}`);
    return { slug: tail, source: "heading" };
  }

  if (fp.tag === "a" && fp.href) {
    const seg = hrefLastSegment(fp.href);
    if (seg) return { slug: slugifyFragment(seg), source: "href" };
  }

  if (fp.placeholder?.trim()) {
    return { slug: slugifyFragment(fp.placeholder), source: "placeholder" };
  }

  if (fp.role) {
    const hint = fp.tag.replace(/[^a-z0-9]+/gi, "_");
    return { slug: slugifyFragment(`${fp.role}_${hint}`), source: "roleName" };
  }

  return {
    slug: slugifyFragment(`${fp.tag}_${elementId.slice(0, 8)}`),
    source: "fallback",
  };
}

function targetSlugFromName(targetName: string): string {
  const s = slugifyFragment(targetName.replace(/\s+/g, "_"));
  return s || "target";
}

/** Semantic UI kind appended on suggested keys (`_input_field` is two snake segments). */
export type ElementKind = "link" | "button" | "text" | "input" | "input_field";

const TEXT_LIKE_INPUT_TYPES = new Set([
  "text",
  "email",
  "password",
  "search",
  "tel",
  "url",
  "number",
  "hidden",
]);

/**
 * Map tag / role / input type to a stable kind suffix for locator registry keys.
 * Order: links → buttons → **text-like `<input>`** (before role=textbox, which also matches inputs) → text content → other inputs.
 */
export function elementKindSuffix(fp: ElementFingerprint): ElementKind {
  const tag = fp.tag.toLowerCase();
  const ty = (fp.type || "text").toLowerCase();
  const role = fp.role?.toLowerCase();

  if (tag === "a" || role === "link") {
    return "link";
  }

  if (
    tag === "button" ||
    role === "button" ||
    role === "tab" ||
    role === "switch" ||
    (tag === "input" && (ty === "submit" || ty === "button" || ty === "reset"))
  ) {
    return "button";
  }

  // Text-like <input> must come before role===textbox/searchbox or every field becomes `_text`.
  if (tag === "input" && TEXT_LIKE_INPUT_TYPES.has(ty)) {
    return "input_field";
  }

  if (
    tag === "textarea" ||
    /^h[1-6]$/.test(tag) ||
    tag === "label" ||
    role === "heading" ||
    role === "textbox" ||
    role === "searchbox"
  ) {
    return "text";
  }

  return "input";
}

/**
 * Assign `suggestedKeys` / `suggestedKeySource` on each element.
 * Collision suffixes (`_2`, `_3`, …) apply to the stem within one page result.
 * Keys end with `_link`, `_button`, `_text`, `_input`, or `_input_field` (camelCase: …InputField).
 */
export function attachSuggestedKeys(
  elements: ExtractedElement[],
  targetName: string,
): ExtractedElement[] {
  const prefix = targetSlugFromName(targetName);
  const stemCounts = new Map<string, number>();

  function allocateStem(baseSlug: string): string {
    const c = stemCounts.get(baseSlug) ?? 0;
    stemCounts.set(baseSlug, c + 1);
    if (c === 0) return baseSlug;
    return `${baseSlug}_${c + 1}`;
  }

  return elements.map((el) => {
    const { slug: baseStem, source } = deriveStem(el.fingerprint, el.elementId);
    const stem = allocateStem(baseStem);
    const kind = elementKindSuffix(el.fingerprint);
    const fullSnake = `${prefix}_${stem}_${kind}`;
    const suggestedKeys: SuggestedLocatorKeys = {
      camelCase: snakeToCamel(fullSnake),
      snake_case: fullSnake,
    };
    return {
      ...el,
      suggestedKeys,
      suggestedKeySource: source,
    };
  });
}
