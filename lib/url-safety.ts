const BLOCKED_PROTOCOLS = new Set(["javascript:", "data:", "vbscript:", "file:"]);

const DOI_REGEX = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)$/i;

/**
 * Validates and normalizes an external HTTP/HTTPS URL.
 * Returns null if empty, malformed, contains credentials, or uses an unsafe scheme.
 */
export function sanitizeHttpUrl(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();
  if (BLOCKED_PROTOCOLS.has(protocol)) return null;
  if (protocol !== "https:" && protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;

  return parsed.toString();
}

/**
 * Validates a DOI string (or doi.org URL) and converts it into a safe canonical
 * `https://doi.org/...` URL alongside its normalized bare DOI identifier.
 */
export function normalizeDoiUrl(
  input: string | null | undefined,
): { doi: string; url: string } | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const match = DOI_REGEX.exec(trimmed);
  if (!match || !match[1]) return null;

  const bareDoi = match[1].trim();
  const safeUrl = sanitizeHttpUrl(`https://doi.org/${bareDoi}`);
  if (!safeUrl) return null;

  return { doi: bareDoi, url: safeUrl };
}

/**
 * Guards post-login / OAuth redirect targets against open redirects.
 * Only relative in-app paths starting with a single `/` are permitted.
 */
export function sanitizeSafeRedirectPath(
  input: string | null | undefined,
  fallback = "/",
): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  if (!trimmed.startsWith("/")) return fallback;
  // Reject protocol-relative URLs (//evil.com), backslashes, or control characters
  if (trimmed.startsWith("//") || trimmed.includes("\\") || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return fallback;
  }

  try {
    const resolved = new URL(trimmed, "https://trickwise.local");
    if (resolved.origin !== "https://trickwise.local") return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export const TRUSTED_IMAGE_HOST_SUFFIXES = [
  ".supabase.co",
  ".googleusercontent.com",
] as const;

export const TRUSTED_IMAGE_EXACT_HOSTS = [
  "avatars.githubusercontent.com",
] as const;

export function isTrustedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (TRUSTED_IMAGE_EXACT_HOSTS.some((exact) => host === exact)) {
    return true;
  }
  return TRUSTED_IMAGE_HOST_SUFFIXES.some(
    (suffix) => host.length > suffix.length && host.endsWith(suffix),
  );
}

/**
 * Validates URLs rendered inside `<img src="...">` elements.
 * Permits safe local relative paths under `/` (excluding `//`) and HTTPS URLs
 * on trusted origins (`*.supabase.co`, `*.googleusercontent.com`,
 * `avatars.githubusercontent.com`, or any valid HTTPS if explicitly allowed).
 */
export function isSafeImageDisplayUrl(
  input: string | null | undefined,
  options?: { allowAnyHttps?: boolean },
): boolean {
  if (!input) return false;
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed) || trimmed.includes("\\")) return false;

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  if (options?.allowAnyHttps) {
    return true;
  }

  return isTrustedImageHost(parsed.hostname);
}
