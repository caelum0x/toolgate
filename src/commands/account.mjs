import { randomBytes } from "node:crypto";
import { api } from "../api.mjs";
import { saveConfig } from "../config.mjs";
import { c, json, money, price, remaining } from "../format.mjs";

const MCP_PATH = "/mcp";

/** toolgate signup [--org name] [--email you@example.com] [--no-save] */
export async function signup(cfg, { flags }) {
  const org_name = typeof flags.org === "string" ? flags.org : `toolgate-${randomBytes(3).toString("hex")}`;
  const email = typeof flags.email === "string" ? flags.email : undefined;
  const d = await api.signup(cfg, { org_name, email });
  if (flags.json) return console.log(json(d));
  const saved = flags["no-save"] ? null : saveConfig({ key: d.key, url: cfg.url });
  console.log(`${c.green("org created")}  ${d.org?.slug}`);
  console.log(`${c.bold("key (shown once)")}  ${d.key}`);
  if (saved) console.log(c.dim(`saved to ${saved} (mode 600). Or export TOOLGATE_KEY=...`));
  console.log(`\nFree tools work now. Paid tools answer 402 with a top-up link until a balance is attached.\n`);
  console.log(c.bold("Connect Claude Code:"));
  console.log(`  ${claudeAddLine(cfg.url, d.key)}`);
  console.log(c.dim(`\nTry:  toolgate call knowledge.wikipedia.summary title="Ada Lovelace"`));
}

/** toolgate balance */
export async function balance(cfg, { flags }) {
  const d = await api.balance(cfg);
  if (flags.json) return console.log(json(d));
  const bal = d.balance;
  console.log(`balance: ${bal === null || bal === undefined ? c.dim("none attached (free tools only)") : remaining(typeof bal === "number" ? bal : bal.available_micros ?? bal.balance_micros)}`);
  const p = d.project || {};
  console.log(`spent today: ${money(p.spent_today_micros)}   this month: ${money(p.spent_this_month_micros)}`);
  if (p.daily_cap_micros) console.log(`daily cap: ${price(p.daily_cap_micros)} (${remaining(p.daily_remaining_micros)} left)`);
  if (p.monthly_cap_micros) console.log(`monthly cap: ${price(p.monthly_cap_micros)} (${remaining(p.monthly_remaining_micros)} left)`);
  if (d.topup_url) console.log(c.dim(`top up: ${d.topup_url}`));
}

/** toolgate usage [--group tool|provider|key|day] */
export async function usage(cfg, { flags }) {
  const d = await api.usage(cfg, { group_by: flags.group });
  if (flags.json) return console.log(json(d));
  const rows = d.rows || [];
  if (!rows.length) return console.log("no calls yet");
  for (const r of rows) {
    console.log(`${String(r.group).padEnd(36)} ${String(r.calls).padStart(5)} calls  ${money(r.cost_micros)}`);
  }
  console.log(c.dim(`total: ${d.total_calls} calls, ${money(d.total_cost_micros)}`));
}

export function claudeAddLine(url, key) {
  return `claude mcp add --transport http toolgate ${url}${MCP_PATH} --header "Authorization: Bearer ${key}"`;
}

/** toolgate mcp [--client claude|cursor|json] : print the connection for your editor. */
export async function mcp(cfg, { flags }) {
  const key = cfg.key || "<your sk-t0- key>";
  const client = typeof flags.client === "string" ? flags.client : "claude";
  const server = { type: "http", url: `${cfg.url}${MCP_PATH}`, headers: { Authorization: `Bearer ${key}` } };
  if (client === "claude") {
    console.log(claudeAddLine(cfg.url, key));
    return;
  }
  if (client === "cursor") {
    console.log(json({ mcpServers: { toolgate: { url: server.url, headers: server.headers } } }));
    return;
  }
  console.log(json({ mcpServers: { toolgate: server } }));
}
