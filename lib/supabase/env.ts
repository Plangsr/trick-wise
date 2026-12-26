import { sanitizeHttpUrl } from "@/lib/url-safety";

function cleanEnv(name: string): string {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function isPlaceholderValue(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    lower.includes("your-project-ref") ||
    lower.includes("your-supabase-anon-key") ||
    lower.includes("your-supabase-service-role-key")
  );
}

export function getPublicSupabaseUrl(): string {
  return cleanEnv("NEXT_PUBLIC_SUPABASE_URL");
}

export function getPublicSupabaseAnonKey(): string {
  return cleanEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
}

export function getServiceRoleKey(): string {
  return cleanEnv("SUPABASE_SERVICE_ROLE_KEY");
}

export function isSupabaseConfigured(): boolean {
  const url = getPublicSupabaseUrl();
  const anonKey = getPublicSupabaseAnonKey();
  if (!url || !anonKey) return false;
  if (isPlaceholderValue(url) || isPlaceholderValue(anonKey)) return false;
  return sanitizeHttpUrl(url) !== null;
}

export function isServiceRoleConfigured(): boolean {
  if (!isSupabaseConfigured()) return false;
  const serviceKey = getServiceRoleKey();
  if (!serviceKey || isPlaceholderValue(serviceKey)) return false;
  return true;
}

export function getAppBaseUrl(): string {
  const configured = sanitizeHttpUrl(cleanEnv("NEXT_PUBLIC_APP_URL"));
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "http://127.0.0.1:3000";
}

/**
 * Server-only helper returning normalized lowercase admin emails from ADMIN_EMAILS.
 * Never expose this list to client components or public API responses.
 */
export function getAdminEmailAllowlist(): Set<string> {
  const raw = cleanEnv("ADMIN_EMAILS");
  if (!raw) return new Set<string>();
  const emails = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 3 && entry.includes("@"));
  return new Set(emails);
}

export function isEmailInAdminAllowlist(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAdminEmailAllowlist().has(normalized);
}
