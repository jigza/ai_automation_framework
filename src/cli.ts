#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { Command } from "commander";
import { loadTargetsFile } from "./config/loadTargetsFile.js";
import type { TargetsFileFormat } from "./config/loadTargetsFile.js";
import { runExtractions } from "./extract/runExtraction.js";
import { buildReport, buildMetadata, emitSnippetTs } from "./report/buildReport.js";
import type { ExtractionReport, PageResult, Target } from "./report/types.js";
import { runInteractiveReview } from "./review/interactiveReview.js";
import { applyDecisionsToElements, loadDecisionsFile } from "./review/applyDecisions.js";

function syntheticTarget(url: string, name: string, requiresAuth: boolean): Target {
  return {
    name,
    url,
    requiresAuth,
  };
}

async function processPagesForReview(
  pages: PageResult[],
  options: { review?: boolean; decisionsFile?: string },
): Promise<PageResult[]> {
  if (options.decisionsFile) {
    const decisions = loadDecisionsFile(options.decisionsFile);
    return pages.map((p) => ({
      ...p,
      elements: applyDecisionsToElements(p.elements, decisions),
    }));
  }

  if (options.review) {
    const out: PageResult[] = [];
    for (const p of pages) {
      out.push({
        ...p,
        elements: await runInteractiveReview(p.elements),
      });
    }
    return out;
  }

  /** No review: auto-accept non-ignored elements for downstream use. */
  return pages.map((p) => ({
    ...p,
    elements: p.elements.map((el) =>
      el.status === "ignored"
        ? el
        : { ...el, reviewStatus: el.reviewStatus === "pending" ? "accepted" : el.reviewStatus },
    ),
  }));
}

function filterFinalPages(pages: PageResult[]): PageResult[] {
  return pages.map((p) => ({
    ...p,
    elements: p.elements.filter(
      (el) =>
        el.reviewStatus === "accepted" && el.status !== "ignored",
    ),
  }));
}

function loadReport(path: string): ExtractionReport {
  return JSON.parse(readFileSync(path, "utf8")) as ExtractionReport;
}

const program = new Command();
program
  .name("locator-extract")
  .description("Extract Playwright locators from web pages using configurable targets.")
  .showSuggestionAfterError();

program
  .command("extract")
  .description("Run browser extraction for targets or a single URL.")
  .option("--targets <path>", "Path to targets file (JSON, YAML, or TOML)")
  .option("--targets-format <fmt>", "json | yaml | toml (optional override)")
  .option("--url <url>", "Single URL (no targets file; ignore rules unavailable)")
  .option("--url-name <name>", "Synthetic target name for --url mode", "cli-default")
  .option("--requires-auth", "With --url: set requiresAuth true", false)
  .option("--storage-state <path>", "Playwright storage state JSON after login")
  .option("--auth-script <path>", "ESM module: default export async (page, context) => void")
  .option("--headed", "Run browser headed", false)
  .option(
    "--wait-until <event>",
    "load | domcontentloaded | networkidle",
    "domcontentloaded",
  )
  .option("--timeout-ms <n>", "Navigation timeout", (v) => parseInt(v, 10), 60_000)
  .option("--no-ignore", "Do not apply ignore rules from targets file", false)
  .option("--review", "Interactive accept/reject after extraction (requires TTY)", false)
  .option("--decisions-file <path>", "Apply accept/reject from JSON decisions file (overrides --review)")
  .option("-o, --out <path>", "Write report JSON", "report.json")
  .option("--final-out <path>", "Also write accepted-only report")
  .option("--emit-snippets <path>", "Write generated Playwright snippet TS")
  .action(async (opts) => {
    let targets: Target[] = [];
    let globalIgnore: import("./report/types.js").IgnoreRule[] = [];
    let targetsFilePath: string | undefined;
    let targetsBaseUrl: string | undefined;

    if (opts.targets) {
      const fmt = opts.targetsFormat as TargetsFileFormat | undefined;
      const loaded = loadTargetsFile(opts.targets, fmt);
      targets = loaded.targets;
      globalIgnore = loaded.globalIgnoreRules;
      targetsFilePath = loaded.path;
      targetsBaseUrl = loaded.baseUrl;
    } else if (opts.url) {
      targets = [
        syntheticTarget(opts.url, opts.urlName, Boolean(opts.requiresAuth)),
      ];
    } else {
      program.error("Provide either --targets <path> or --url <url>");
      return;
    }

    const waitUntil = opts.waitUntil as "load" | "domcontentloaded" | "networkidle";
    const pages = await runExtractions(targets, globalIgnore, {
      storageState: opts.storageState,
      authScript: opts.authScript,
      headed: opts.headed,
      waitUntil,
      timeoutMs: opts.timeoutMs,
      noIgnore: opts.noIgnore,
    });

    const reviewMode: "skipped" | "interactive" | "decisionsFile" = opts.decisionsFile
      ? "decisionsFile"
      : opts.review
        ? "interactive"
        : "skipped";

    const processedPages = await processPagesForReview(pages, {
      review: Boolean(opts.review) && !opts.decisionsFile,
      decisionsFile: opts.decisionsFile,
    });

    const authMode: "none" | "storageState" | "script" = opts.authScript
      ? "script"
      : opts.storageState
        ? "storageState"
        : "none";

    const report = buildReport(processedPages, {
      targetsFilePath,
      targetsBaseUrl,
      authMode,
      reviewMode,
      waitUntil,
      ignoreRulesApplied: !opts.noIgnore && (globalIgnore.length > 0 || targets.some((t) => t.ignoreLocators?.length)),
      reviewApplied: reviewMode !== "skipped",
    });

    writeFileSync(opts.out, JSON.stringify(report, null, 2), "utf8");
    console.error(`Wrote ${opts.out}`);

    if (opts.finalOut) {
      const finalReport: ExtractionReport = {
        metadata: buildMetadata({
          targetsFilePath: report.metadata.targetsFilePath,
          targetsBaseUrl: report.metadata.targetsBaseUrl,
          authMode: report.metadata.authMode,
          reviewMode: report.metadata.reviewMode,
          waitUntil: report.metadata.waitUntil,
          ignoreRulesApplied: report.metadata.ignoreRulesApplied,
          reviewApplied: true,
        }),
        pages: filterFinalPages(processedPages),
      };
      writeFileSync(opts.finalOut, JSON.stringify(finalReport, null, 2), "utf8");
      console.error(`Wrote ${opts.finalOut} (accepted locators only)`);
    }

    if (opts.emitSnippets) {
      const allElements = processedPages.flatMap((p) => p.elements);
      const snippets = emitSnippetTs("page", allElements);
      writeFileSync(opts.emitSnippets, snippets, "utf8");
      console.error(`Wrote ${opts.emitSnippets}`);
    }

    const errCount = pages.filter((p) => p.error).length;
    if (errCount) {
      process.exitCode = 1;
    }
  });

program
  .command("review")
  .description("Review an existing draft report (interactive or via decisions file).")
  .argument("<draftJson>", "Path to draft report JSON")
  .option("--decisions-file <path>", "Apply decisions instead of prompts")
  .option("-o, --out <path>", "Output path", "report.final.json")
  .option("--emit-snippets <path>", "Write snippet TS from reviewed content")
  .action(async (draftPath: string, opts) => {
    const draft = loadReport(draftPath);
    let pages = draft.pages;

    if (opts.decisionsFile) {
      const decisions = loadDecisionsFile(opts.decisionsFile);
      pages = pages.map((p) => ({
        ...p,
        elements: applyDecisionsToElements(p.elements, decisions),
      }));
    } else {
      const out: PageResult[] = [];
      for (const p of pages) {
        out.push({
          ...p,
          elements: await runInteractiveReview(p.elements),
        });
      }
      pages = out;
    }

    const report: ExtractionReport = {
      metadata: buildMetadata({
        ...draft.metadata,
        reviewMode: opts.decisionsFile ? "decisionsFile" : "interactive",
        reviewApplied: true,
      }),
      pages: filterFinalPages(pages),
    };

    writeFileSync(opts.out, JSON.stringify(report, null, 2), "utf8");
    console.error(`Wrote ${opts.out}`);

    if (opts.emitSnippets) {
      const snippets = emitSnippetTs("page", pages.flatMap((p) => p.elements));
      writeFileSync(opts.emitSnippets, snippets, "utf8");
      console.error(`Wrote ${opts.emitSnippets}`);
    }
  });

program.parse();
