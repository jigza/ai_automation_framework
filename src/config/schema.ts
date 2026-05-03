import { z } from "zod";

export const ignoreRuleSchema = z.object({
  kind: z.enum(["regex", "glob", "substring"]),
  pattern: z.string(),
  reason: z.string().optional(),
});

export type IgnoreRuleParsed = z.infer<typeof ignoreRuleSchema>;

export const targetSchema = z.object({
  name: z.string().min(1),
  /** Absolute URL, or a path/relative segment resolved against file-level `baseUrl` / `BASE_URL`. */
  url: z.string().min(1),
  requiresAuth: z.boolean(),
  waitUntil: z.enum(["load", "domcontentloaded", "networkidle"]).optional(),
  timeoutMs: z.number().positive().optional(),
  scopeSelector: z.string().optional(),
  ignoreLocators: z.array(ignoreRuleSchema).optional(),
});

export type TargetParsed = z.infer<typeof targetSchema>;

const rootObjectSchema = z.object({
  targets: z.array(targetSchema),
  /** Base URL for targets whose `url` is relative (path or segment). Alias: `BASE_URL`. */
  baseUrl: z.string().url().optional(),
  BASE_URL: z.string().url().optional(),
  ignoreLocators: z.array(ignoreRuleSchema).optional(),
  /** Alias for ignoreLocators */
  locatorIgnoreRules: z.array(ignoreRuleSchema).optional(),
});

export const targetsFileSchema = z.union([
  z.array(targetSchema),
  rootObjectSchema,
]);

export type TargetsFileParsed = z.infer<typeof targetsFileSchema>;
