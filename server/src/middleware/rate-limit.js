/** Fixed-window counter per key. Bounded so a flood of addresses cannot grow memory without limit. */
export class RateLimiter {
  constructor(limit, windowMs, maxKeys = 10000) { Object.assign(this, { limit, windowMs, maxKeys, hits: new Map() }); }
  allow(key, now = Date.now()) {
    let h = this.hits.get(key);
    if (!h || now >= h.reset) {
      if (!h && this.hits.size >= this.maxKeys) { for (const [k, v] of this.hits) if (now >= v.reset) this.hits.delete(k); if (this.hits.size >= this.maxKeys) return false; }
      h = { n: 0, reset: now + this.windowMs }; this.hits.set(key, h);
    }
    return ++h.n <= this.limit;
  }
}
