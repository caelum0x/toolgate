/**
 * A local stand-in for the Toolgate HTTP API. Listens on 127.0.0.1 with a random port,
 * records every request, and answers from a route table the test sets up.
 * Nothing here talks to the network beyond the loopback interface.
 */
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BIN = join(ROOT, "bin", "toolgate.mjs");

/** A fake key. It only ever goes to the loopback stand-in. */
export const TEST_KEY = "sk-t0-test-0000000000000000";

/** Loopback must never go through an HTTP proxy, even if the machine has one set. */
process.env.NO_PROXY = "127.0.0.1,localhost";
process.env.no_proxy = "127.0.0.1,localhost";

/** One free tool, one paid per-call tool, one paid per-second tool, across two capabilities. */
export const CATALOG = {
  capabilities: [
    {
      title: "Look up a topic summary",
      tools: [
        { id: "knowledge.wikipedia.summary", title: "Wikipedia", provider: "wikipedia", side_effect: "read", price_micros: 0, price_basis: "per_call" },
        { id: "scribase.db.query", title: "DB query", provider: "scribase", side_effect: "read", price_micros: 50, price_basis: "per_call" },
      ],
    },
    {
      title: "Render a video",
      tools: [
        { id: "menivor.video.render", title: "Render", provider: "menivor", side_effect: "spend", price_micros: 20000, price_basis: "per_second" },
        { id: "geo.geocode.photon", title: "Photon", provider: "photon", side_effect: "read", price_micros: 0, price_basis: "per_call" },
      ],
    },
  ],
};

export const ok = (data, meta) => ({ status: 200, json: meta ? { ok: true, data, meta } : { ok: true, data } });
export const err = (status, code, message, details) => ({ status, json: { ok: false, error: { code, message, details } } });

/**
 * routes: { "GET /v1/catalog": handler | response }. A handler gets the recorded request
 * and returns { status, json } or { status, body, headers } or { hang: true }.
 */
export async function startStub(routes = {}) {
  const requests = [];
  const sockets = new Set();
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const url = new URL(req.url, "http://stub");
      let body;
      try {
        body = raw ? JSON.parse(raw) : undefined;
      } catch {
        body = raw;
      }
      const rec = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body };
      requests.push(rec);
      const route = routes[`${req.method} ${url.pathname}`];
      const out = typeof route === "function" ? route(rec) : route;
      if (!out) {
        res.writeHead(404, { "content-type": "application/json" });
        return res.end(JSON.stringify({ ok: false, error: { code: "not_found", message: `no stub for ${req.method} ${url.pathname}` } }));
      }
      if (out.hang) return; // never answer
      if (out.destroy) return req.socket.destroy();
      if (out.json !== undefined) {
        res.writeHead(out.status ?? 200, { "content-type": "application/json", ...(out.headers || {}) });
        return res.end(JSON.stringify(out.json));
      }
      res.writeHead(out.status ?? 200, out.headers || { "content-type": "text/plain" });
      res.end(out.body ?? "");
    });
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    async close() {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** A loopback URL with nothing listening on it: "server down". */
export async function deadUrl() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return `http://127.0.0.1:${port}`;
}

/** An empty config dir so a real ~/.config/toolgate/config.json is never read or written. */
export function tempConfigHome() {
  const dir = mkdtempSync(join(tmpdir(), "toolgate-test-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * Run the CLI as a child process. Async on purpose: the stand-in server lives in this
 * process, so a sync spawn would block the server and hang.
 * Pass key: null to run with no key at all.
 */
export function runCli(args, { url, key = TEST_KEY, configHome, timeout = 10000, env = {} } = {}) {
  const childEnv = {
    PATH: process.env.PATH,
    HOME: configHome,
    XDG_CONFIG_HOME: configHome,
    TOOLGATE_URL: url,
    NO_COLOR: "1",
    NO_PROXY: "127.0.0.1,localhost",
    no_proxy: "127.0.0.1,localhost",
    NODE_NO_WARNINGS: "1",
    ...env,
  };
  if (key) childEnv.TOOLGATE_KEY = key;
  const started = Date.now();
  return new Promise((resolve) => {
    execFile(process.execPath, [BIN, ...args], { env: childEnv, timeout }, (error, stdout, stderr) => {
      resolve({
        code: error ? (typeof error.code === "number" ? error.code : null) : 0,
        killed: Boolean(error && error.killed),
        stdout,
        stderr,
        ms: Date.now() - started,
      });
    });
  });
}
