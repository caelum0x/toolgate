import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInput, kvToInput, parseArgs } from "../src/args.mjs";

test("parseArgs: flags, values, --key=value and positionals", () => {
  const { flags, positional } = parseArgs(["id", "--max-cost", "500", "--cache=off", "title=Ada", "--raw"]);
  assert.deepEqual(flags, { "max-cost": "500", cache: "off", raw: true });
  assert.deepEqual(positional, ["id", "title=Ada"]);
});

test("parseArgs: a boolean flag does not swallow the key=value after it", () => {
  const { flags, positional } = parseArgs(["id", "--dry-run", "title=Ada"]);
  assert.equal(flags["dry-run"], true);
  assert.deepEqual(positional, ["id", "title=Ada"]);
});

test("parseArgs: a boolean flag does not swallow a plain word after it", () => {
  const { flags, positional } = parseArgs(["--json", "weather", "today"]);
  assert.equal(flags.json, true);
  assert.deepEqual(positional, ["weather", "today"]);
});

test("parseArgs: --input keeps JSON that contains an equals sign", () => {
  const input = '{"url":"https://example.com/?a=b"}';
  const { flags, positional } = parseArgs(["web.read.readable", "--input", input]);
  assert.equal(flags.input, input);
  assert.deepEqual(positional, ["web.read.readable"]);
  assert.deepEqual(buildInput(flags, positional.slice(1)), { url: "https://example.com/?a=b" });
});

test("parseArgs: everything after -- is positional", () => {
  assert.deepEqual(parseArgs(["a", "--", "--not-a-flag", "x=1"]).positional, ["a", "--not-a-flag", "x=1"]);
});

test("kvToInput: coerces numbers, booleans, null and JSON", () => {
  assert.deepEqual(kvToInput(["lat=52.52", "n=-3", "strict=true", "off=false", "z=null", 'tags=["a"]', "name=Ada", "q=a=b"]), {
    lat: 52.52,
    n: -3,
    strict: true,
    off: false,
    z: null,
    tags: ["a"],
    name: "Ada",
    q: "a=b",
  });
  assert.throws(() => kvToInput(["novalue"]), /not key=value/);
  assert.throws(() => kvToInput(["=x"]), /not key=value/);
});

test("buildInput: --input must be a JSON object", () => {
  assert.deepEqual(buildInput({ input: '{"a":1}' }, ["ignored=1"]), { a: 1 });
  assert.throws(() => buildInput({ input: "[1,2]" }, []), /JSON object/);
  assert.throws(() => buildInput({ input: "{bad" }, []), /JSON object/);
});
