import { Redis } from "@upstash/redis";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let redis = null;
function creds() {
  // Vercel Marketplace ("Upstash for Redis" via the Storage tab) injects KV_*;
  // connecting from Upstash's dashboard injects UPSTASH_*. Accept both.
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return { url, token };
}
function getRedis() {
  if (!redis) {
    const { url, token } = creds();
    if (!url || !token) throw new Error("Storage not configured: set UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN");
    redis = new Redis({ url, token });
  }
  return redis;
}

/* Health check — open /api/storage in a browser to diagnose (no secrets exposed). */
export async function GET() {
  const { url, token } = creds();
  const report = {
    envVarsFound: { url: !!url, token: !!token },
    urlSource: process.env.UPSTASH_REDIS_REST_URL ? "UPSTASH_REDIS_REST_URL" : process.env.KV_REST_API_URL ? "KV_REST_API_URL" : "none",
    ping: "not attempted",
  };
  if (url && token) {
    try {
      const r = new Redis({ url, token });
      await r.ping();
      report.ping = "ok — storage reachable";
    } catch (e) {
      report.ping = "FAILED: " + String(e?.message || e);
    }
  }
  return NextResponse.json(report);
}

const NAMESPACE = "pm:"; // frozen — never change across deploys or data continuity breaks

function guardKey(key) {
  if (typeof key !== "string" || !key.startsWith(NAMESPACE) || key.length > 300 || /\s/.test(key)) {
    return false;
  }
  return true;
}

function authorized(req) {
  const code = process.env.PM_ACCESS_CODE;
  if (!code) return true;
  return req.headers.get("x-pm-code") === code;
}

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad JSON" }, { status: 400 });
  }

  if (!authorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { op, key, value, keys, prefix } = body || {};

  try {
    const r = getRedis();

    switch (op) {
      case "get": {
        if (!guardKey(key)) return NextResponse.json({ ok: false, error: "Invalid key" }, { status: 400 });
        // Distinguish "absent" from "present" explicitly — the client's
        // three-state read depends on this never being ambiguous.
        const exists = await r.exists(key);
        if (!exists) return NextResponse.json({ ok: true, found: false });
        const v = await r.get(key);
        return NextResponse.json({ ok: true, found: true, value: v });
      }

      case "mget": {
        if (!Array.isArray(keys) || keys.length === 0 || keys.length > 64 || !keys.every(guardKey)) {
          return NextResponse.json({ ok: false, error: "Invalid keys" }, { status: 400 });
        }
        const pipe = r.pipeline();
        keys.forEach((k) => pipe.exists(k));
        keys.forEach((k) => pipe.get(k));
        const res = await pipe.exec();
        const n = keys.length;
        const out = keys.map((k, i) => ({
          key: k,
          found: !!res[i],
          value: res[i] ? res[n + i] : null,
        }));
        return NextResponse.json({ ok: true, results: out });
      }

      case "set": {
        if (!guardKey(key)) return NextResponse.json({ ok: false, error: "Invalid key" }, { status: 400 });
        const payload = typeof value === "string" ? value : JSON.stringify(value);
        if (payload && payload.length > 4_500_000) {
          return NextResponse.json({ ok: false, error: "Value too large" }, { status: 413 });
        }
        await r.set(key, payload);
        return NextResponse.json({ ok: true });
      }

      case "delete": {
        if (!guardKey(key)) return NextResponse.json({ ok: false, error: "Invalid key" }, { status: 400 });
        const deleted = await r.del(key);
        return NextResponse.json({ ok: true, deleted: deleted > 0 });
      }

      case "list": {
        const p = typeof prefix === "string" && prefix.startsWith(NAMESPACE) ? prefix : NAMESPACE;
        const found = [];
        let cursor = 0;
        // SCAN loop — bounded to protect the route from runaway keyspaces
        for (let i = 0; i < 50; i++) {
          const [next, batch] = await r.scan(cursor, { match: `${p}*`, count: 200 });
          found.push(...batch);
          cursor = Number(next);
          if (cursor === 0) break;
        }
        return NextResponse.json({ ok: true, keys: found });
      }

      default:
        return NextResponse.json({ ok: false, error: "Unknown op" }, { status: 400 });
    }
  } catch (err) {
    // A 500 here is what the client treats as "read failed" (never "empty") —
    // that distinction is the core of the no-data-loss guarantee.
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
