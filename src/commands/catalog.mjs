import { api, flattenCatalog } from "../api.mjs";
import { c, json, microsFlag, price, table } from "../format.mjs";

/** toolgate tools [--free] [--json] : every tool with its price. No key needed. */
export async function tools(cfg, { flags }) {
  const catalog = await api.catalog(cfg);
  let rows = flattenCatalog(catalog);
  if (flags.free) rows = rows.filter((r) => r.free);
  rows.sort((a, b) => a.price_micros - b.price_micros || a.id.localeCompare(b.id));
  if (flags.json) return console.log(json(rows));
  console.log(
    table(rows, [
      { label: "tool", get: (r) => r.id },
      { label: "does", get: (r) => r.capability },
      { label: "effect", get: (r) => r.side_effect },
      { label: "price", get: (r) => (r.free ? c.green("free") : price(r.price_micros, r.price_basis)) },
    ]),
  );
  const all = flattenCatalog(catalog);
  const free = all.filter((r) => r.free).length;
  console.log(c.dim(`\n${all.length} tools, ${free} free. Prices in micro-USD (1,000,000 µ$ = $1), charged only when a call succeeds.`));
}

/** toolgate search <words...> [--max-price N] [--effect read|write|send|spend] */
export async function search(cfg, { flags, positional }) {
  const q = positional.join(" ").trim();
  if (!q) throw new Error("usage: toolgate search <what you want to do>");
  const maxPrice = microsFlag(flags["max-price"], "max-price");
  const data = await api.search(cfg, q, {
    max_price_micros: maxPrice,
    side_effect: flags.effect,
    limit: flags.limit,
  });
  if (flags.json) return console.log(json(data));
  const results = data.results || [];
  if (!results.length) return console.log("no tools match");
  for (const r of results) {
    console.log(`${c.bold(r.title)} ${c.dim(`(${r.capability})`)}`);
    for (const t of r.candidates || []) {
      const p = t.free ? c.green("free") : price(t.price?.micros, t.price?.basis);
      const byo = t.requires_byo_key ? c.yellow(" needs your own key") : "";
      console.log(`  ${t.tool_id.padEnd(34)} ${p}${byo}`);
    }
  }
}

/** toolgate describe <id> : schema, example and price, spends nothing. */
export async function describe(cfg, { flags, positional }) {
  const id = positional[0];
  if (!id) throw new Error("usage: toolgate describe <tool-id>");
  const d = await api.describe(cfg, id);
  if (flags.json) return console.log(json(d));
  const tool = (d.tools || []).find((t) => t.id === id) || d.tools?.[0] || {};
  console.log(c.bold(d.id) + (d.capability ? c.dim(`  ${d.capability.title}`) : ""));
  if (tool.description) console.log(tool.description);
  const quote = d.routing?.candidates?.[0];
  if (quote) console.log(`price: ${quote.quote_micros === 0 ? c.green("free") : price(quote.quote_micros)}  provider: ${quote.provider}`);
  const props = d.input_schema?.properties || {};
  const required = new Set(d.input_schema?.required || []);
  console.log(c.bold("\ninput"));
  for (const [k, v] of Object.entries(props)) {
    const bits = [v.type, v.enum ? `one of ${v.enum.join("|")}` : null, v.default !== undefined ? `default ${JSON.stringify(v.default)}` : null]
      .filter(Boolean)
      .join(", ");
    console.log(`  ${k}${required.has(k) ? "*" : ""}  ${c.dim(bits)}`);
  }
  if (d.example?.input) {
    const kv = Object.entries(d.example.input)
      .map(([k, v]) => `${k}=${typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v)}`)
      .join(" ");
    console.log(c.bold("\ntry") + `\n  toolgate call ${id} ${kv}`);
  }
}
