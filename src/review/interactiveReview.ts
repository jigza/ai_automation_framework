import { confirm } from "@inquirer/prompts";
import type { ExtractedElement } from "../report/types.js";

/**
 * Interactive accept/reject for elements not ignored.
 */
export async function runInteractiveReview(elements: ExtractedElement[]): Promise<ExtractedElement[]> {
  const out: ExtractedElement[] = [];

  for (const el of elements) {
    if (el.status === "ignored") {
      out.push(el);
      continue;
    }

    const preview =
      el.candidates.find((c) => c.validation === "unique")?.locatorString ??
      el.candidates[0]?.locatorString ??
      el.elementId;

    const keyHint = el.suggestedKeys?.snake_case ? `\n  key: ${el.suggestedKeys.snake_case}` : "";
    const accepted = await confirm({
      message: `Accept locator?\n  ${preview}\n  (${el.fingerprint.tag}${el.fingerprint.dataTestId ? ` testId=${el.fingerprint.dataTestId}` : ""})${keyHint}`,
      default: true,
    });

    out.push({
      ...el,
      reviewStatus: accepted ? "accepted" : "rejected",
    });
  }

  return out;
}
