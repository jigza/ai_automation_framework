import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parse as parseYaml } from "yaml";
import { parse as parseToml } from "smol-toml";
import { targetsFileSchema, type IgnoreRuleParsed, type TargetParsed } from "./schema.js";
import { resolveTargetUrl } from "./resolveTargetUrl.js";
import type { IgnoreRule, Target } from "../report/types.js";

export type TargetsFileFormat = "json" | "yaml" | "toml";

export interface LoadedTargetsFile {
  targets: Target[];
  /** Merged global rules from file root (ignoreLocators / locatorIgnoreRules). */
  globalIgnoreRules: IgnoreRule[];
  /** Resolved from root `baseUrl` or `BASE_URL` when present. */
  baseUrl?: string;
  path: string;
  format: TargetsFileFormat;
}

function detectFormat(filePath: string, explicit?: TargetsFileFormat): TargetsFileFormat {
  if (explicit) return explicit;
  const lower = basename(filePath).toLowerCase();
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "yaml";
  if (lower.endsWith(".toml")) return "toml";
  throw new Error(
    `Cannot detect targets file format from "${filePath}". Use .json, .yaml, .yml, or .toml, or pass format explicitly.`,
  );
}

function parseContent(raw: string, format: TargetsFileFormat): unknown {
  switch (format) {
    case "json":
      return JSON.parse(raw);
    case "yaml":
      return parseYaml(raw);
    case "toml":
      return parseToml(raw);
    default:
      throw new Error(`Unsupported format: ${format}`);
  }
}

function mapTarget(t: TargetParsed, resolvedUrl: string): Target {
  return {
    name: t.name,
    url: resolvedUrl,
    requiresAuth: t.requiresAuth,
    waitUntil: t.waitUntil,
    timeoutMs: t.timeoutMs,
    scopeSelector: t.scopeSelector,
    ignoreLocators: t.ignoreLocators?.map(mapIgnoreRule),
  };
}

function mapIgnoreRule(r: IgnoreRuleParsed): IgnoreRule {
  return {
    kind: r.kind,
    pattern: r.pattern,
    reason: r.reason,
  };
}

/**
 * Load and validate targets + ignore rules from a single JSON/YAML/TOML file.
 */
export function loadTargetsFile(
  filePath: string,
  formatOverride?: TargetsFileFormat,
): LoadedTargetsFile {
  const format = detectFormat(filePath, formatOverride);
  const raw = readFileSync(filePath, "utf8");
  const data = parseContent(raw, format);
  const parsed = targetsFileSchema.parse(data);

  let targetsRaw: TargetParsed[];
  let globalIgnore: IgnoreRuleParsed[] = [];
  let fileBaseUrl: string | undefined;

  if (Array.isArray(parsed)) {
    targetsRaw = parsed;
  } else {
    targetsRaw = parsed.targets;
    const fromPrimary = parsed.ignoreLocators ?? [];
    const fromAlias = parsed.locatorIgnoreRules ?? [];
    globalIgnore = [...fromPrimary, ...fromAlias];
    fileBaseUrl = parsed.baseUrl ?? parsed.BASE_URL;
  }

  const targets = targetsRaw.map((t) =>
    mapTarget(t, resolveTargetUrl(fileBaseUrl, t.url)),
  );

  return {
    targets,
    globalIgnoreRules: globalIgnore.map(mapIgnoreRule),
    baseUrl: fileBaseUrl,
    path: filePath,
    format,
  };
}
