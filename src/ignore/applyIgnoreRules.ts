import picomatch from "picomatch";
import type { ExtractedElement, IgnoreRule } from "../report/types.js";

function matchesRule(rule: IgnoreRule, haystack: string): boolean {
  if (!haystack) return false;
  switch (rule.kind) {
    case "substring":
      return haystack.includes(rule.pattern);
    case "regex":
      try {
        return new RegExp(rule.pattern).test(haystack);
      } catch {
        return false;
      }
    case "glob":
      try {
        return picomatch(rule.pattern)(haystack);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

function haystacksForElement(el: ExtractedElement): string[] {
  const fp = el.fingerprint;
  const primary = el.candidates[0]?.locatorString ?? "";
  return [
    primary,
    ...el.candidates.map((c) => c.locatorString),
    fp.dataTestId ?? "",
    fp.id ?? "",
    fp.ariaLabel ?? "",
    fp.tag,
    fp.textSnippet ?? "",
    fp.nameAttr ?? "",
    fp.href ?? "",
  ];
}

/**
 * Mark elements as ignored when any rule matches primary locator string or fingerprint fields.
 */
export function applyIgnoreRules(elements: ExtractedElement[], rules: IgnoreRule[]): ExtractedElement[] {
  if (rules.length === 0) return elements;

  return elements.map((el) => {
    if (el.status === "ignored") return el;
    const stacks = haystacksForElement(el);
    for (const rule of rules) {
      for (const h of stacks) {
        if (matchesRule(rule, h)) {
          return {
            ...el,
            status: "ignored",
            ignoreReason: rule.reason ?? `matched ${rule.kind}: ${rule.pattern}`,
          };
        }
      }
    }
    return el;
  });
}
