/**
 * Storage client — the browser side of the pm: keyspace.
 *
 * Every read resolves to exactly one of three states:
 *   { ok:true,  found:true,  value }   — key exists, value returned
 *   { ok:true,  found:false }          — key confirmed absent (safe to seed)
 *   { ok:false }                       — read FAILED (network / server / timeout)
 *
 * A failed read must never be treated as "empty". Seeding is only permitted
 * after confirmAbsent() double-checks absence via list() AND a direct get().
 */

const TIMEOUT_MS = 9000;

let accessCode = "";
export function setAccessCode(code) {
  accessCode = code || "";
}

async function call(body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("/api/storage", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pm-code": accessCode },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (res.status === 401) return { ok: false, unauthorized: true };
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return data && data.ok ? data : { ok: false };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(t);
  }
}

/** Three-state read. Parses JSON values transparently. */
export async function getRaw(key) {
  const r = await call({ op: "get", key });
  if (!r.ok) return { ok: false, unauthorized: r.unauthorized };
  if (!r.found) return { ok: true, found: false };
  let value = r.value;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      /* keep raw string */
    }
  }
  return { ok: true, found: true, value };
}

/** Batched three-state read for initial load. */
export async function getMany(keys) {
  const r = await call({ op: "mget", keys });
  if (!r.ok) return { ok: false, unauthorized: r.unauthorized };
  const map = {};
  for (const item of r.results) {
    let value = item.value;
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        /* keep raw */
      }
    }
    map[item.key] = { found: item.found, value };
  }
  return { ok: true, map };
}

export async function setKey(key, value) {
  const r = await call({ op: "set", key, value: JSON.stringify(value) });
  return !!r.ok;
}

export async function deleteKey(key) {
  const r = await call({ op: "delete", key });
  return !!r.ok;
}

export async function listKeys(prefix = "pm:") {
  const r = await call({ op: "list", prefix });
  if (!r.ok) return { ok: false };
  return { ok: true, keys: r.keys || [] };
}

/**
 * Triple confirmation that a key is genuinely new:
 *  1. list() succeeds and does not contain the key
 *  2. direct get() succeeds and reports found:false
 * Any failure along the way returns false — meaning: DO NOT seed.
 */
export async function confirmAbsent(key) {
  const l = await listKeys("pm:");
  if (!l.ok) return false;
  if (l.keys.includes(key)) return false;
  const g = await getRaw(key);
  if (!g.ok) return false;
  return g.found === false;
}
