import { createHash } from "node:crypto";
import type { ElementFingerprint } from "./report/types.js";

/**
 * Stable id for review round-trips within a single extraction run.
 */
export function hashElementId(framePath: string[], fingerprint: ElementFingerprint, stableIndex: number): string {
  const payload = [
    framePath.join("|"),
    fingerprint.shadowPath.join("/"),
    fingerprint.tag,
    fingerprint.id ?? "",
    fingerprint.dataTestId ?? "",
    fingerprint.role ?? "",
    fingerprint.nameAttr ?? "",
    fingerprint.type ?? "",
    fingerprint.ariaLabel ?? "",
    fingerprint.textSnippet?.slice(0, 120) ?? "",
    String(stableIndex),
  ].join("\0");

  return createHash("sha256").update(payload).digest("hex").slice(0, 24);
}
