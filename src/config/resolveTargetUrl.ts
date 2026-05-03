/**
 * Resolve a target `url` against an optional file-level base URL.
 * If `url` already has a scheme (http:, https:, file:, etc.), it is used as-is.
 * Otherwise `baseUrl` must be provided (object-root targets file).
 */
export function resolveTargetUrl(baseUrl: string | undefined, url: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error('Target url must be non-empty.');
  }

  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
    try {
      return new URL(trimmed).href;
    } catch {
      throw new Error(`Invalid absolute url: "${trimmed}"`);
    }
  }

  if (!baseUrl?.trim()) {
    throw new Error(
      `Relative url "${trimmed}" requires a top-level baseUrl or BASE_URL in the targets file (or use a fully qualified url on this target).`,
    );
  }

  const base = baseUrl.trim();
  try {
    return new URL(trimmed, base.endsWith("/") ? base : `${base}/`).href;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`Could not resolve url "${trimmed}" against baseUrl "${base}": ${msg}`);
  }
}
