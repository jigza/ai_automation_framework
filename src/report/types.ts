/** Report JSON schema version — bump when breaking output shape changes. */
export const SCHEMA_VERSION = 1 as const;

export type ValidationResult = "unique" | "ambiguous" | "invalid";

export type IgnoreRuleKind = "regex" | "glob" | "substring";

export interface IgnoreRule {
  kind: IgnoreRuleKind;
  pattern: string;
  reason?: string;
}

export interface Target {
  name: string;
  url: string;
  requiresAuth: boolean;
  waitUntil?: "load" | "domcontentloaded" | "networkidle";
  timeoutMs?: number;
  scopeSelector?: string;
  ignoreLocators?: IgnoreRule[];
}

export interface LocatorCandidate {
  strategy: string;
  locatorString: string;
  validation: ValidationResult;
  matchCount?: number;
}

export interface ElementFingerprint {
  tag: string;
  id?: string;
  role?: string;
  dataTestId?: string;
  nameAttr?: string;
  type?: string;
  placeholder?: string;
  ariaLabel?: string;
  href?: string;
  textSnippet?: string;
  /** Present for headings from native rank or aria-level */
  headingLevel?: number;
  framePath: string[];
  shadowPath: number[];
}

/** Pair of automation-friendly keys for TS/Python naming conventions. */
export interface SuggestedLocatorKeys {
  camelCase: string;
  snake_case: string;
}

export interface ExtractedElement {
  elementId: string;
  fingerprint: ElementFingerprint;
  candidates: LocatorCandidate[];
  warnings: string[];
  status?: "normal" | "ignored";
  ignoreReason?: string;
  reviewStatus?: "accepted" | "rejected" | "pending";
  /** Derived locator registry keys (camelCase + snake_case), unique per target page in the report. */
  suggestedKeys?: SuggestedLocatorKeys;
  /** Which fingerprint rule produced the key stem (before prefix/collision suffix). */
  suggestedKeySource?: string;
}

export interface PageResult {
  targetName: string;
  requestedUrl: string;
  finalUrl: string;
  title?: string;
  error?: string;
  elements: ExtractedElement[];
}

export interface ReportMetadata {
  schemaVersion: typeof SCHEMA_VERSION;
  toolVersion: string;
  timestamp: string;
  playwrightVersion: string;
  targetsFilePath?: string;
  /** Present when the targets file defined `baseUrl` or `BASE_URL`. */
  targetsBaseUrl?: string;
  authMode: "none" | "storageState" | "script";
  reviewMode: "skipped" | "interactive" | "decisionsFile";
  waitUntil: string;
  ignoreRulesApplied: boolean;
  /** True when interactive review or decisions file produced the attached element statuses. */
  reviewApplied?: boolean;
}

export interface ExtractionReport {
  metadata: ReportMetadata;
  pages: PageResult[];
}
