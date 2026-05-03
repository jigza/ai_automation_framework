import { readFileSync } from "node:fs";
import { z } from "zod";
import type { ExtractedElement } from "../report/types.js";

const decisionsSchema = z.object({
  decisions: z.record(z.enum(["accepted", "rejected"])),
});

export type ReviewDecision = "accepted" | "rejected";

export function loadDecisionsFile(path: string): Record<string, ReviewDecision> {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const parsed = decisionsSchema.parse(raw);
  return parsed.decisions;
}

export function applyDecisionsToElements(
  elements: ExtractedElement[],
  decisions: Record<string, ReviewDecision>,
): ExtractedElement[] {
  return elements.map((el) => {
    const d = decisions[el.elementId];
    if (!d) return el;
    return { ...el, reviewStatus: d };
  });
}
