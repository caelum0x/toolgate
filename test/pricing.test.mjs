import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { err, ok, runCli, startStub, tempConfigHome, TEST_KEY } from "./helpers/stub-server.mjs";

const DESCRIBE = {
  id: "scribase.db.query",
  capability: { title: "Query a database" },
  tools: [{ id: "scribase.db.query", description: "Run a read-only SQL query." }],
  routing: { candidates: [{ provider: "scribase", quote_micros: 50 }] },
  input_schema: {
    type: "object",
    required: ["sql"],
    properties: { sql: { type: "string" }, limit: { type: "integer", default: 100 } },
  },
  example: { input: { sql: "select 1" } },
};

const SEARCH = {
  results: [
    {
      title: "Query a database",
      capability: "db.query",
      candidates: [
        { tool_id: "scribase.db.query", free: false, price: { micros: 50, basis: "per_call" } },
        { tool_id: "web.search.brave", free: true, requires_byo_key: true },
        { tool_id: "mystery.tool", free: false },
      ],
    },
  ],
};

let stub;
let home;
before(async () => {
  stub = await startStub({
    "GET /v1/tools/scribase.db.query": ok(DESCRIBE),
    "GET /v1/tools/search": ok(SEARCH),
    "POST /v1/tools/scribase.db.query/call": (req) => {
      const o = req.body?.options || {};
      if (o.max_cost_micros !== undefined && o.max_cost_micros < 50) {
        return err(402, "max_cost_exceeded", `Quote 50 µ$ is above max_cost_micros ${o.max_cost_micros} µ$. Nothing was held or charged.`, {
          quote_micros: 50,
          max_cost_micros: o.max_cost_micros,
        });
      }
      // The real server's dry-run meta: no provider or cost_micros at the top, the chain under candidates.
      if (o.dry_run) {
        return ok(null, {
          dry_run: true,
          quote_micros: 50,
          hold_micros: o.max_cost_micros ?? 50,
          candidates: [{ tool: "scribase.db.query", provider: "scribase", quote_micros: 50, metered: true }],
          skipped: [],
        });
      }
      return ok({ rows: [[1]] }, { provider: "scribase", cost_micros: 50, cache: "miss", call_id: "call_1" });
    },
    "POST /v1/tools/knowledge.wikipedia.summary/call": ok({ title: "Ada Lovelace" }, { provider: "wikipedia", cost_micros: 0, cache: "hit", call_id: "call_2" }),
    "POST /v1/tools/no.meta/call": ok({ x: 1 }),
  });
  home = tempConfigHome();
});
after(async () => {
  await stub.close();
  home.cleanup();
});

const run = (args, opts = {}) => runCli(args, { url: stub.url, configHome: home.dir, ...opts });
const last = (path) => stub.requests.filter((r) => r.path === path).at(-1);

test("describe shows the price and provider before anything runs", async () => {
  const r = await run(["describe", "scribase.db.query"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /price: 50 µ\$ {2}provider: scribase/);
  assert.match(r.stdout, /sql\*/);
  assert.match(r.stdout, /limit {2}integer, default 100/);
  assert.match(r.stdout, /toolgate call scribase\.db\.query sql="select 1"/);
  // describe is a GET: no call endpoint was touched.
  assert.equal(stub.requests.filter((x) => x.path.endsWith("/call")).length, 0);
});

test("search shows each candidate's price, and says so when a price is missing", async () => {
  const r = await run(["search", "query", "a", "database"]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(last("/v1/tools/search").query.q, "query a database");
  assert.match(r.stdout, /scribase\.db\.query\s+50 µ\$/);
  assert.match(r.stdout, /web\.search\.brave\s+free needs your own key/);
  assert.match(r.stdout, /mystery\.tool\s+unknown/);
});

test("search passes --max-price as a number of micro-USD", async () => {
  await run(["search", "db", "--max-price", "100"]);
  assert.equal(last("/v1/tools/search").query.max_price_micros, "100");
});

test("search refuses a --max-price that is not a whole number, without calling the server", async () => {
  const before = stub.requests.length;
  const r = await run(["search", "db", "--max-price", "lots"]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--max-price/);
  assert.equal(stub.requests.length, before);
});

test("call --dry-run asks for a quote only and prints it", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--dry-run"]);
  assert.equal(r.code, 0, r.stderr);
  const req = last("/v1/tools/scribase.db.query/call");
  assert.deepEqual(req.body, { input: { sql: "select 1" }, options: { dry_run: true } });
  assert.equal(r.stdout, "", "a dry run has no data to print");
  assert.match(r.stderr, /dry run: quote=50 µ\$ provider=scribase {2}\(nothing ran, nothing was charged\)/);
  assert.doesNotMatch(r.stderr, /unknown|cost=/);
});

test("call --dry-run with --max-cost shows the hold when it is above the quote", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--dry-run", "--max-cost", "500"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /dry run: quote=50 µ\$ provider=scribase hold=500 µ\$/);
});

test("call --dry-run --max-cost below the quote is refused like the real call, exit 3", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--dry-run", "--max-cost", "10"]);
  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /error max_cost_exceeded: Quote 50 µ\$ is above max_cost_micros 10 µ\$/);
});

test("call --dry-run --raw still prints the whole envelope", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--dry-run", "--raw"]);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).meta.quote_micros, 50);
});

test("call sends the key, the input and --max-cost as an integer", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--max-cost", "500"]);
  assert.equal(r.code, 0, r.stderr);
  const req = last("/v1/tools/scribase.db.query/call");
  assert.equal(req.headers.authorization, `Bearer ${TEST_KEY}`);
  assert.deepEqual(req.body, { input: { sql: "select 1" }, options: { max_cost_micros: 500 } });
  assert.deepEqual(JSON.parse(r.stdout), { rows: [[1]] });
  assert.match(r.stderr, /provider=scribase cost=50 µ\$ cache=miss call=call_1/);
});

test("call prints data on stdout and the cost line on stderr only", async () => {
  const r = await run(["call", "knowledge.wikipedia.summary", 'title="Ada Lovelace"']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { title: "Ada Lovelace" });
  assert.match(r.stderr, /provider=wikipedia cost=free cache=hit/);
  assert.equal(last("/v1/tools/knowledge.wikipedia.summary/call").body.input.title, "Ada Lovelace");
});

test("call with no cost in the response says unknown, not free", async () => {
  const r = await run(["call", "no.meta"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /cost=unknown/);
  assert.doesNotMatch(r.stderr, /cost=free/);
});

test("call --raw prints the whole envelope", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--raw"]);
  assert.equal(r.code, 0, r.stderr);
  const env = JSON.parse(r.stdout);
  assert.equal(env.ok, true);
  assert.equal(env.meta.cost_micros, 50);
});

test("call --input keeps a URL with a query string intact", async () => {
  const r = await run(["call", "no.meta", "--input", '{"url":"https://example.com/?a=b"}']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(last("/v1/tools/no.meta/call").body, { input: { url: "https://example.com/?a=b" } });
});

test("describe rejects a bad tool id without calling the server", async () => {
  const before = stub.requests.length;
  const r = await run(["describe", "../balance"]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /invalid_tool_id/);
  assert.equal(stub.requests.length, before);
});
