import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { err, ok, runCli, startStub, tempConfigHome } from "./helpers/stub-server.mjs";

let stub;
let home;
let balanceReply;
before(async () => {
  stub = await startStub({
    "POST /v1/tools/scribase.db.query/call": (req) => {
      const max = req.body?.options?.max_cost_micros;
      if (typeof max === "number" && max < 50) {
        // Shape and wording of the real server's refusal (switchyard ApiError::max_cost_exceeded).
        return err(402, "max_cost_exceeded", `Quote 50 µ$ is above max_cost_micros ${max} µ$. Nothing was held or charged.`, {
          quote_micros: 50,
          max_cost_micros: max,
          skipped: [{ tool: "scribase.db.query", provider: "scribase", reason: `quote 50 µ$ is above max_cost_micros ${max}` }],
        });
      }
      return ok({ rows: [] }, { provider: "scribase", cost_micros: 50 });
    },
    "POST /v1/tools/menivor.video.render/call": err(402, "insufficient_balance", "balance is 0 µ$, quote is 200000 µ$", {
      topup_url: "http://127.0.0.1/topup/test",
    }),
    // The real server's cap refusal (switchyard ApiError::cap_exceeded): 429 cap_exceeded naming the cap.
    "POST /v1/tools/scribase.db.branch.create/call": err(429, "cap_exceeded", "The project_daily spend cap would be exceeded by this call.", {
      cap: "project_daily",
      limit_micros: 1_000_000,
      spent_micros: 1_000_000,
      estimated_cost_micros: 10_000,
    }),
    "POST /v1/tools/bad.input/call": err(422, "invalid_input", "input does not match the schema", {
      errors: [{ message: "sql is required" }, { message: "limit must be an integer" }],
    }),
    "GET /v1/balance": () => balanceReply,
  });
  home = tempConfigHome();
});
after(async () => {
  await stub.close();
  home.cleanup();
});

const run = (args, opts = {}) => runCli(args, { url: stub.url, configHome: home.dir, ...opts });

test("--max-cost below the quote is refused, nothing on stdout, exit 3", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--max-cost", "10"]);
  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /error max_cost_exceeded: Quote 50 µ\$ is above max_cost_micros 10 µ\$\. Nothing was held or charged\./);
  assert.match(r.stderr, /quote 50 µ\$ is above --max-cost 10 µ\$; nothing was charged/);
});

test("--max-cost 0 is sent as 0, not dropped", async () => {
  const r = await run(["call", "scribase.db.query", "sql=select 1", "--max-cost", "0"]);
  assert.equal(r.code, 3);
  assert.equal(stub.requests.at(-1).body.options.max_cost_micros, 0);
});

for (const bad of ["abc", "-5", "1.5", "1e3"]) {
  test(`--max-cost ${bad} is rejected before anything is sent`, async () => {
    const before = stub.requests.length;
    const r = await run(["call", "scribase.db.query", "sql=select 1", `--max-cost=${bad}`]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /--max-cost/);
    assert.equal(stub.requests.length, before, "no request may go out with a broken cap");
  });
}

test("--max-cost with no value is rejected, not read as 1", async () => {
  const before = stub.requests.length;
  const r = await run(["call", "scribase.db.query", "--max-cost", "--dry-run"]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--max-cost/);
  assert.equal(stub.requests.length, before);
});

test("insufficient balance: exit 3, message and top-up link", async () => {
  const r = await run(["call", "menivor.video.render", "seconds=10"]);
  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /error insufficient_balance: balance is 0 µ\$/);
  assert.match(r.stderr, /top up: http:\/\/127\.0\.0\.1\/topup\/test/);
});

test("spend cap reached: 429 cap_exceeded, exit 1, names the cap", async () => {
  const r = await run(["call", "scribase.db.branch.create"]);
  assert.equal(r.code, 1);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /error cap_exceeded: The project_daily spend cap would be exceeded by this call\./);
  assert.match(r.stderr, /spend cap project_daily \(limit \$1, spent \$1\); see toolgate balance/);
});

test("invalid input: each schema error is listed", async () => {
  const r = await run(["call", "bad.input"]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /invalid_input/);
  assert.match(r.stderr, /- sql is required/);
  assert.match(r.stderr, /- limit must be an integer/);
});

test("balance: caps with nothing left read $0 left, not free", async () => {
  balanceReply = ok({
    balance: { available_micros: 0 },
    project: {
      spent_today_micros: 1_000_000,
      spent_this_month_micros: 3_000_000,
      daily_cap_micros: 1_000_000,
      daily_remaining_micros: 0,
      monthly_cap_micros: 10_000_000,
      monthly_remaining_micros: 7_000_000,
    },
    topup_url: "http://127.0.0.1/topup/test",
  });
  const r = await run(["balance"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /balance: \$0/);
  assert.match(r.stdout, /spent today: \$1 {3}this month: \$3/);
  assert.match(r.stdout, /daily cap: \$1 \(\$0 left\)/);
  assert.match(r.stdout, /monthly cap: \$10 \(\$7 left\)/);
  assert.match(r.stdout, /top up: http:\/\/127\.0\.0\.1\/topup\/test/);
  assert.doesNotMatch(r.stdout, /free/);
});

test("balance: no balance attached says so", async () => {
  balanceReply = ok({ balance: null, project: {} });
  const r = await run(["balance"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /balance: none attached \(free tools only\)/);
  assert.match(r.stdout, /spent today: \$0 {3}this month: \$0/);
  assert.doesNotMatch(r.stdout, /cap:/);
});
