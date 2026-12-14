/** Per-client request limit for the AI routes, so a public deployment cannot run up the LLM bill. */
const hits = new Map<string, number[]>();
export const LIMIT_PER_MIN = 30;

export function allow(req: Request): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= LIMIT_PER_MIN) { hits.set(ip, recent); return false; }
  recent.push(now); hits.set(ip, recent);
  return true;
}
