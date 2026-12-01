// In-memory rate limiter (zoals ICT-paspoort: SSO max 20 pogingen per IP per 10 minuten).
const buckets = new Map();

export function rateLimit(key, max, windowMs, now = Date.now()) {
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count++;
  if (buckets.size > 10000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  return { ok: b.count <= max, retryAfter: Math.ceil((b.reset - now) / 1000) };
}

export function resetRateLimits() {
  buckets.clear();
}
