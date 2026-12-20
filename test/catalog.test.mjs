import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { flattenCatalog } from "../src/api.mjs";
import { CATALOG, ok, runCli, startStub, tempConfigHome } from "./helpers/stub-server.mjs";

let stub;
let home;
before(async () => {
  stub = await startStub({ "GET /v1/catalog": ok(CATALOG) });
  home = tempConfigHome();
});
after(async () => {
  await stub.close();
  home.cleanup();
});

test("flattenCatalog: one row per tool, free means price 0", () => {
  const rows = flattenCatalog(CATALOG);
  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.filter((r) => r.free).map((r) => r.id),
    ["knowledge.wikipedia.summary", "geo.geocode.photon"],
  );
  const render = rows.find((r) => r.id === "menivor.video.render");
  assert.equal(render.capability, "Render a video");
  assert.equal(render.price_basis, "per_second");
});

test("flattenCatalog: a tool with no price is not counted as free", () => {
  const rows = flattenCatalog({ capabilities: [{ title: "x", tools: [{ id: "a.b" }] }] });
  assert.equal(rows[0].free, false);
});

test("tools --free lists only free tools, sorted by id", async () => {
  const r = await runCli(["tools", "--free"], { url: stub.url, configHome: home.dir });
  assert.equal(r.code, 0, r.stderr);
  const lines = r.stdout.trim().split("\n");
  assert.match(lines[0], /^tool\s+does\s+effect\s+price$/);
  assert.match(lines[1], /^geo\.geocode\.photon\s+Render a video\s+read\s+free$/);
  assert.match(lines[2], /^knowledge\.wikipedia\.summary\s+Look up a topic summary\s+read\s+free$/);
  assert.doesNotMatch(r.stdout, /scribase\.db\.query|menivor\.video\.render/);
  // The footer counts the whole catalog, not just the filtered rows.
  assert.match(r.stdout, /4 tools, 2 free\./);
});

test("tools lists every tool with its price, cheapest first", async () => {
  const r = await runCli(["tools"], { url: stub.url, configHome: home.dir });
  assert.equal(r.code, 0, r.stderr);
  const ids = r.stdout
    .trim()
    .split("\n")
    .slice(1, 5)
    .map((l) => l.split(/\s+/)[0]);
  assert.deepEqual(ids, ["geo.geocode.photon", "knowledge.wikipedia.summary", "scribase.db.query", "menivor.video.render"]);
  assert.match(r.stdout, /scribase\.db\.query .* 50 µ\$/);
  assert.match(r.stdout, /menivor\.video\.render .* \$0\.02 \/ second/);
});

test("tools --free --json gives machine-readable rows", async () => {
  const r = await runCli(["tools", "--free", "--json"], { url: stub.url, configHome: home.dir });
  assert.equal(r.code, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  assert.deepEqual(
    rows.map((x) => [x.id, x.free, x.price_micros]),
    [
      ["geo.geocode.photon", true, 0],
      ["knowledge.wikipedia.summary", true, 0],
    ],
  );
});

test("tools needs no key and sends none", async () => {
  const before = stub.requests.length;
  const r = await runCli(["tools", "--free"], { url: stub.url, configHome: home.dir, key: null });
  assert.equal(r.code, 0, r.stderr);
  const req = stub.requests.slice(before).find((x) => x.path === "/v1/catalog");
  assert.ok(req, "catalog was requested");
  assert.equal(req.headers.authorization, undefined);
});

test("catalog request never carries the key even when one is set", async () => {
  const before = stub.requests.length;
  await runCli(["tools"], { url: stub.url, configHome: home.dir });
  for (const req of stub.requests.slice(before)) assert.equal(req.headers.authorization, undefined);
});

test("help shows live tool counts from the catalog", async () => {
  const r = await runCli(["help"], { url: stub.url, configHome: home.dir });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /one key for 4 tools \(2 free\)/);
});
