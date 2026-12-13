import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";

function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return [50, 95, 99].map((p) => sorted[Math.ceil((sorted.length * p) / 100) - 1] ?? null);
}

export function summarize(events, elapsed) {
  const puts = events.filter((e) => e.method === "PUT");
  const bytes = puts.reduce((n, e) => n + e.bytes, 0);
  const cas = puts.filter((e) => e.kind === "cas");
  const groups = {};
  for (const e of events) {
    const key = e.method + " " + e.kind + " " + e.status;
    (groups[key] ??= []).push(e);
  }
  const stats = {};
  for (const [key, rows] of Object.entries(groups)) {
    const timed = rows.filter((row) => row.storage !== undefined);
    stats[key] = {
      count: rows.length,
      bytes: rows.reduce((n, e) => n + e.bytes, 0),
      sizes: distribution(rows.map((e) => e.bytes)),
      wall: distribution(rows.map((e) => e.wall)),
      storage: distribution(timed.map((e) => e.storage)),
      worker: distribution(timed.map((e) => e.worker)),
      residual: distribution(timed.map((e) => e.worker - e.storage)),
    };
  }
  return {
    requests: events.length,
    puts: puts.length,
    uploadBytes: bytes,
    uploadBytesPerTaskSecond: Math.round((bytes * 1000) / Math.max(elapsed, 1)),
    duplicates: cas.length - new Set(cas.map((e) => e.path)).size,
    failures: events.filter((e) => e.status >= 400 && e.status !== 404).length,
    peak: events.reduce((n, e) => Math.max(n, e.active), 0),
    stats,
  };
}

// Diagnostic runs only. Forward a fixed set of routes to the pinned Worker,
// replacing a per-run loopback capability with the appropriate pilot secret.
export async function relay(host, credential, writable) {
  const token = randomBytes(32).toString("hex");
  const events = [];
  let active = 0;
  const server = createServer(async (req, res) => {
    const path = req.url;
    const match = /^\/mleko\/(ac|cas)\/[a-f0-9]{64}$/.exec(path);
    const method = req.method;
    if (
      req.headers.authorization !== "Bearer " + token ||
      (!match && path !== "/status") ||
      !(["GET", "HEAD"].includes(method) || (writable && method === "PUT" && match))
    ) {
      res.writeHead(403).end();
      return;
    }
    const start = performance.now();
    const event = {
      path,
      method,
      kind: match?.[1] ?? "status",
      active: ++active,
      status: 502,
      bytes: 0,
    };
    try {
      const headers = { authorization: "Bearer " + credential, "accept-encoding": "identity" };
      if (method === "PUT") headers["content-length"] = req.headers["content-length"];
      const reply = await fetch(host + path, {
        method,
        headers,
        body: method === "PUT" ? req : undefined,
        duplex: "half",
        redirect: "error",
        signal: AbortSignal.timeout(45000),
      });
      event.status = reply.status;
      const timing = /storage;dur=(\d+), worker;dur=(\d+)/.exec(
        reply.headers.get("server-timing") ?? "",
      );
      if (timing) {
        event.storage = Number(timing[1]);
        event.worker = Number(timing[2]);
      }
      event.bytes = Number(
        (method === "PUT" ? req.headers["content-length"] : reply.headers.get("content-length")) ??
          0,
      );
      for (const field of ["content-length", "content-type", "cache-control"])
        if (reply.headers.has(field)) res.setHeader(field, reply.headers.get(field));
      res.statusCode = reply.status;
      if (reply.body) await pipeline(reply.body, res);
      else res.end();
    } catch {
      event.status = 502;
      if (!res.headersSent) res.writeHead(502).end();
      else res.destroy();
    } finally {
      active--;
      event.wall = Math.round(performance.now() - start);
      events.push(event);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    host: "http://127.0.0.1:" + server.address().port,
    token,
    report(ms) {
      return summarize(events.splice(0), ms);
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
