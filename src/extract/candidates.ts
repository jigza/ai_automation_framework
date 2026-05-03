import type { RawCollectedElement } from "./rawElement.js";
import type { ElementFingerprint, LocatorCandidate } from "../report/types.js";
import type { CandidateSpec } from "./candidateSpec.js";
import { locatorStringFromSpec } from "./candidateSpec.js";
import { validateCandidate } from "./validateLocators.js";
import type { Frame } from "playwright";

function inferRole(raw: RawCollectedElement): string | undefined {
  if (raw.role) return raw.role;
  const t = raw.tag;
  if (/^h[1-6]$/.test(t)) return "heading";
  if (t === "button") return "button";
  if (t === "a") return "link";
  if (t === "textarea") return "textbox";
  if (t === "select") return "combobox";
  if (t === "label") return undefined;
  if (t === "input") {
    const ty = (raw.type || "text").toLowerCase();
    if (ty === "submit" || ty === "button") return "button";
    if (ty === "checkbox") return "checkbox";
    if (ty === "radio") return "radio";
    if (ty === "search") return "searchbox";
    return "textbox";
  }
  return undefined;
}

function escapeCss(id: string): string {
  return id.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
}

export function fingerprintFromRaw(
  raw: RawCollectedElement,
  framePath: string[],
): ElementFingerprint {
  return {
    tag: raw.tag,
    id: raw.id,
    role: raw.role ?? inferRole(raw),
    dataTestId: raw.dataTestId,
    nameAttr: raw.nameAttr,
    type: raw.type,
    placeholder: raw.placeholder,
    ariaLabel: raw.ariaLabel,
    href: raw.href,
    textSnippet: raw.textSnippet,
    headingLevel: raw.headingLevel,
    framePath,
    shadowPath: raw.shadowPath,
  };
}

export function buildCandidateSpecs(raw: RawCollectedElement): CandidateSpec[] {
  const specs: CandidateSpec[] = [];
  const seen = new Set<string>();

  const push = (spec: CandidateSpec) => {
    const key = JSON.stringify(spec);
    if (seen.has(key)) return;
    seen.add(key);
    specs.push(spec);
  };

  if (raw.dataTestId) {
    push({ strategy: "testId", testId: raw.dataTestId });
  }

  const role = inferRole(raw);
  const name =
    raw.ariaLabel ||
    (raw.textSnippet.length > 0 ? raw.textSnippet.slice(0, 80) : undefined);
  const headingLevel = raw.headingLevel;

  if (role) {
    if (role === "heading" && headingLevel !== undefined) {
      if (name && name.length > 0) {
        push({ strategy: "role", role, name, level: headingLevel });
        push({ strategy: "role", role: "heading", level: headingLevel });
      } else {
        push({ strategy: "role", role: "heading", level: headingLevel });
      }
    } else if (name && name.length > 0) {
      push({ strategy: "role", role, name });
      push({ strategy: "role", role });
    } else {
      push({ strategy: "role", role });
    }
  }

  if (raw.placeholder) {
    push({ strategy: "placeholder", text: raw.placeholder });
  }

  if (raw.id && /^[a-zA-Z][\w-]*$/.test(raw.id)) {
    push({ strategy: "css", selector: `#${escapeCss(raw.id)}` });
  }

  if (raw.nameAttr && (raw.tag === "input" || raw.tag === "select" || raw.tag === "textarea")) {
    push({
      strategy: "css",
      selector: `${raw.tag}[name="${raw.nameAttr.replace(/"/g, '\\"')}"]`,
    });
  }

  if (raw.textSnippet.length >= 3 && raw.textSnippet.length <= 80) {
    push({ strategy: "text", text: raw.textSnippet });
  }

  return specs;
}

export async function specsToCandidates(
  frame: Frame,
  specs: CandidateSpec[],
): Promise<LocatorCandidate[]> {
  const out: LocatorCandidate[] = [];

  for (const spec of specs) {
    const v = await validateCandidate(frame, spec);
    out.push({
      strategy: spec.strategy,
      locatorString: locatorStringFromSpec(spec),
      validation: v.validation,
      matchCount: v.matchCount,
    });
  }

  return out;
}
