import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { api } from "../src/api.mjs";
import { err, ok, runCli, startStub, tempConfigHome, TEST_KEY } from "./helpers/stub-server.mjs";

let stub;
let home;
before(async () => {
  const guarded = (data) => (req) =>
    req.headers.authorization === `Bearer ${TEST_KEY}` ? ok(data) : err(401, "unauthorized", "invalid or revoked key");
  stub = await startStub({
    "GET /v1/balance": guarded({ balance: null, project: {} }),
    "GET /v1/usage": guarded({ rows: [], total_calls: 0, total_cost_micros: 0 }),
    "GET /v1/tools/search": guarded({ results: [] }),
    "POST /v1/tools/knowledge.wikipedia.summary/call": (req) =>
      req.headers.authorization === `Bearer ${TEST_KEY}`
        ? { status: 200, json: { ok: true, data: { title: "x" }, meta: { cost_micros: 0 } } }
        : err(401, "unauthorized", "invalid or revoked key"),
  });
  home = tempConfigHome();
});
after(async () => {
  await stub.close();
  home.cleanup();
});

const run = (args, opts = {}) => runCli(args, { url: stub.url, configHome: home.dir, ...opts });

for (const args of [["balance"], ["usage"], ["search", "weather"], ["call", "knowledge.wikipedia.summary", "title=x"]]) {
  test(`no key: "${args[0]}" stops before any request and says how to get one`, async () => {
    const before = stub.requests.length;
    const r = await run(args, { key: null });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /error no_key: No key\. Run `toolgate signup`/);
    assert.equal(stub.requests.length, before);
  });
}

for (const args of [["balance"], ["usage"], ["call", "knowledge.wikipedia.summary", "title=x"]]) {
  test(`bad key: "${args[0]}" shows the server's refusal and exits 1`, async () => {
    const r = await run(args, { key: "sk-t0-wrong-secret-value" });
    assert.equal(r.code, 1);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /error unauthorized: invalid or revoked key/);
    assert.doesNotMatch(r.stderr, /sk-t0-wrong-secret-value/);
  });
}

test("the key is read from the config file when the env var is unset", async () => {
  const { writeFileSync, mkdirSync } = await import("node:fs");
  const { join } = await import("node:path");
  mkdirSync(join(home.dir, "toolgate"), { recursive: true });
  writeFileSync(join(home.dir, "toolgate", "config.json"), JSON.stringify({ key: TEST_KEY }));
  try {
    const r = await run(["balance"], { key: null });
    assert.equal(r.code, 0, r.stderr);
  } finally {
    writeFileSync(join(home.dir, "toolgate", "config.json"), "{}");
  }
});

test("a 401 with an HTML body still reads as unauthorized, not as a parse error", async () => {
  const s = await startStub({ "GET /v1/balance": { status: 401, body: "<html>401 Unauthorized</html>", headers: { "content-type": "text/html" } } });
  try {
    await assert.rejects(api.balance({ url: s.url, key: TEST_KEY }), (e) => {
      assert.equal(e.status, 401);
      assert.equal(e.code, "http_401");
      return true;
    });
  } finally {
    await s.close();
  }
});

test("api: missing key throws no_key with status 0 for call too", async () => {
  await assert.rejects(api.call({ url: stub.url, key: null }, "knowledge.wikipedia.summary", {}), (e) => {
    assert.equal(e.code, "no_key");
    assert.equal(e.status, 0);
    return true;
  });
});
