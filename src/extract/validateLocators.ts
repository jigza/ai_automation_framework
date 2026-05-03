import type { Frame, Locator } from "playwright";
import type { CandidateSpec } from "./candidateSpec.js";
import type { ValidationResult } from "../report/types.js";

function resolveLocator(frame: Frame, spec: CandidateSpec): Locator | null {
  try {
    switch (spec.strategy) {
      case "testId":
        return frame.getByTestId(spec.testId);
      case "role": {
        const opts: { name?: string; exact?: boolean; level?: number } = {};
        if (spec.name !== undefined) {
          opts.name = spec.name;
          opts.exact = false;
        }
        if (spec.level !== undefined) {
          opts.level = spec.level;
        }
        const keys = Object.keys(opts);
        return keys.length === 0
          ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
            frame.getByRole(spec.role as any)
          : // eslint-disable-next-line @typescript-eslint/no-explicit-any
            frame.getByRole(spec.role as any, opts as any);
      }
      case "placeholder":
        return frame.getByPlaceholder(spec.text);
      case "css":
        return frame.locator(spec.selector);
      case "text":
        return frame.getByText(spec.text, { exact: false });
      default: {
        const _e: never = spec;
        return _e;
      }
    }
  } catch {
    return null;
  }
}

export async function validateCandidate(
  frame: Frame,
  spec: CandidateSpec,
): Promise<{ validation: ValidationResult; matchCount: number }> {
  const loc = resolveLocator(frame, spec);
  if (!loc) {
    return { validation: "invalid", matchCount: 0 };
  }

  try {
    const count = await loc.count();
    if (count === 1) return { validation: "unique", matchCount: 1 };
    if (count === 0) return { validation: "invalid", matchCount: 0 };
    return { validation: "ambiguous", matchCount: count };
  } catch {
    return { validation: "invalid", matchCount: 0 };
  }
}
