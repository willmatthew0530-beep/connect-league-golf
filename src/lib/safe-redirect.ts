/**
 * Only paths on this site: must start with a single "/", and no backslash
 * or control character (browsers treat "/\evil.com" like "//evil.com").
 */
export function safeRedirect(path: unknown, fallback = "/"): string {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(path)) return fallback;
  return path;
}
