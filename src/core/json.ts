export function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
export function obj(x: unknown): Record<string, unknown> {
  return record(x) ? x : {};
}
export function str(...values: unknown[]): string {
  for (const v of values)
    if ((typeof v === "string" || typeof v === "number") && String(v).trim())
      return String(v).trim();
  return "";
}
export function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
