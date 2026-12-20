import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { api } from "../src/api.mjs";
import { deadUrl, ok, runCli, startStub, tempConfigHome, TEST_KEY } from "./helpers/stub-server.mjs";

let home;
let dead;
before(async () => {
  home = tempConfigHome();
  dead = await deadUrl();
});
after(() => home.cleanup());

const BAD_BODIES = {
  "HTML page with 200": { status: 200, body: "<html>maintenance</html>", headers: { "content-type": "text/html" } },
  "HTML page with 502": { status: 502, body: "<html>Bad Gateway</html>", headers: { "content-type": "text/html" } },
  "truncated JSON": { status: 200, body: '{"ok":true,"data":{"capab', headers: { "content-type": "application/json" } },
  "a bare JSON string": { status: 200, json: "hello" },
  "an empty body": { status: 200, body: "" },
};

test("server down: every network command fails with a network error and exit 1", async () => {
  for (const args of [["tools"], ["balance"], ["describe", "geo.geocode.photon"], ["call", "geo.geocode.photon", "q=Berlin"]]) {
    const r = await runCli(args, { url: dead, configHome: home.dir });
    assert.equal(r.code, 1, `${args[0]}: ${r.stderr}`);
    assert.equal(r.stdout, "", args[0]);
    assert.match(r.stderr, /error network: Could not reach 127\.0\.0\.1:\d+/, args[0]);
    assert.doesNotMatch(r.stderr, new RegExp(TEST_KEY), args[0]);
    assert.doesNotMatch(r.stderr, /\n\s+at /, `${args[0]} printed a stack trace`);
  }
});

test("server down: help falls back to the built-in counts", async () => {
  const r = await runCli(["help"], { url: dead, configHome: home.dir });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /one key for 23 tools \(18 free\)/);
});

test("server hangs: help falls back and exits within a few seconds", async () => {
  const stub = await startStub({ "GET /v1/catalog": { hang: true } });
  try {
    const r = await runCli(["help"], { url: stub.url, configHome: home.dir, timeout: 8000 });
    assert.equal(r.killed, false, "help hung on a silent server");
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /one key for 23 tools \(18 free\)/);
    assert.ok(r.ms < 5000, `took ${r.ms} ms`);
  } finally {
    await stub.close();
  }
});

test("help does not wait out its timeout when the catalog answers fast", async () => {
  const stub = await startStub({ "GET /v1/catalog": ok({ capabilities: [{ title: "x", tools: [{ id: "a.b", price_micros: 0 }] }] }) });
  try {
    const r = await runCli(["help"], { url: stub.url, configHome: home.dir });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /one key for 1 tools \(1 free\)/);
    // The fallback timer is 1500 ms. Node starts in well under that, so a run at or past it
    // means the process sat on a timer it no longer needed.
    assert.ok(r.ms < 1400, `took ${r.ms} ms`);
  } finally {
    await stub.close();
  }
});

test("connection dropped mid-request: network error", async () => {
  const stub = await startStub({ "POST /v1/tools/geo.geocode.photon/call": { destroy: true }, "GET /v1/balance": { destroy: true } });
  try {
    for (const args of [["balance"], ["call", "geo.geocode.photon", "q=Berlin"]]) {
      const r = await runCli(args, { url: stub.url, configHome: home.dir });
      assert.equal(r.code, 1, r.stderr);
      assert.match(r.stderr, /error network:/, args[0]);
    }
  } finally {
    await stub.close();
  }
});

for (const [name, reply] of Object.entries(BAD_BODIES)) {
  test(`bad response (${name}): tools, balance and call fail cleanly`, async () => {
    const stub = await startStub({
      "GET /v1/catalog": reply,
      "GET /v1/balance": reply,
      "POST /v1/tools/geo.geocode.photon/call": reply,
    });
    try {
      for (const args of [["tools"], ["balance"], ["call", "geo.geocode.photon", "q=Berlin"]]) {
        const r = await runCli(args, { url: stub.url, configHome: home.dir });
        assert.equal(r.code, 1, `${args[0]} exit: ${r.stdout}${r.stderr}`);
        assert.equal(r.stdout, "", `${args[0]} printed output for a bad response`);
        assert.match(r.stderr, /^error (bad_response|http_\d{3}): /m, `${args[0]}: ${r.stderr}`);
        assert.doesNotMatch(r.stderr, /TypeError|Cannot read|Cannot use/, `${args[0]}: ${r.stderr}`);
      }
      // help never fails: it falls back.
      const h = await runCli(["help"], { url: stub.url, configHome: home.dir });
      assert.equal(h.code, 0);
      assert.match(h.stdout, /one key for 23 tools \(18 free\)/);
    } finally {
      await stub.close();
    }
  });
}

test("api: a non-JSON error page keeps its HTTP status", async () => {
  const stub = await startStub({ "POST /v1/tools/geo.geocode.photon/call": BAD_BODIES["HTML page with 502"] });
  try {
    await assert.rejects(api.call({ url: stub.url, key: TEST_KEY }, "geo.geocode.photon", {}), (e) => {
      assert.equal(e.status, 502);
      assert.equal(e.code, "http_502");
      return true;
    });
  } finally {
    await stub.close();
  }
});

test("api: a 200 that is not JSON is a bad_response, for call as much as for GETs", async () => {
  const stub = await startStub({
    "POST /v1/tools/geo.geocode.photon/call": BAD_BODIES["HTML page with 200"],
    "GET /v1/balance": BAD_BODIES["HTML page with 200"],
  });
  try {
    const cfg = { url: stub.url, key: TEST_KEY };
    for (const start of [() => api.call(cfg, "geo.geocode.photon", {}), () => api.balance(cfg)]) {
      await assert.rejects(start, (e) => {
        assert.equal(e.code, "bad_response");
        assert.equal(e.status, 200);
        return true;
      });
    }
  } finally {
    await stub.close();
  }
});
