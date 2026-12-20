import { api } from "../api.mjs";
import { buildInput } from "../args.mjs";
import { c, json, microsFlag, price } from "../format.mjs";

/**
 * toolgate call <id> key=value ... [--input '{...}'] [--max-cost N] [--dry-run] [--raw]
 * Prints the tool's data on stdout and one line with provider + cost on stderr,
 * so `toolgate call ... | jq` works.
 */
export async function call(cfg, { flags, positional }) {
  const [id, ...pairs] = positional;
  if (!id) throw new Error("usage: toolgate call <tool-id> key=value ...   (or --input '{\"k\":\"v\"}')");
  const maxCost = microsFlag(flags["max-cost"], "max-cost");
  const input = buildInput(flags, pairs);
  const options = {};
  if (maxCost !== undefined) options.max_cost_micros = maxCost;
  if (flags["dry-run"]) options.dry_run = true;
  if (flags.cache) options.cache = flags.cache;
  if (flags.provider) options.provider = flags.provider;
  const res = await api.call(cfg, id, input, Object.keys(options).length ? options : undefined);
  if (flags.raw) return console.log(json(res));
  console.log(json(res.data));
  const m = res.meta || {};
  const cost = m.cost_micros === 0 ? c.green("free") : price(m.cost_micros);
  process.stderr.write(c.dim(`provider=${m.provider ?? "?"} cost=${cost} cache=${m.cache ?? "-"} call=${m.call_id ?? "-"}`) + "\n");
}
