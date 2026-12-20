import { c } from "../format.mjs";
import { api, flattenCatalog } from "../api.mjs";
import { loadConfig } from "../config.mjs";

/** Used only if the live catalog can't be reached (offline, DNS, timeout). Keep close to reality. */
const FALLBACK_COUNTS = { tools: 23, free: 18 };
const LIVE_FETCH_TIMEOUT_MS = 1500;

/**
 * Live tool/free counts from the public catalog endpoint (no key needed), falling back on any error.
 * The request is aborted at the timeout and the timer cleared when it answers, so neither a slow
 * server nor a leftover timer keeps the process alive after help has printed.
 */
export async function liveCounts(cfg) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), LIVE_FETCH_TIMEOUT_MS);
  try {
    const catalog = await api.catalog(cfg || loadConfig(), { signal: abort.signal });
    const rows = flattenCatalog(catalog);
    if (!rows.length) throw new Error("empty catalog");
    return { tools: rows.length, free: rows.filter((r) => r.free).length };
  } catch {
    return FALLBACK_COUNTS;
  } finally {
    clearTimeout(timer);
  }
}

function render({ tools, free }) {
  return `${c.bold("toolgate")} - one key for ${tools} tools (${free} free), quoted before each call

${c.bold("no key needed")}
  toolgate tools [--free] [--json]          every tool with its price
  toolgate signup [--org NAME] [--email E]  create an org and a key (free, no card)

${c.bold("with a key")}  (TOOLGATE_KEY or ~/.config/toolgate/config.json)
  toolgate search <what you want to do>     tools for a task, with prices
  toolgate describe <tool-id>               input fields, example, price
  toolgate call <tool-id> key=value ...     run it; data on stdout, cost on stderr
  toolgate call <tool-id> --input '{...}'   same, JSON input
  toolgate balance                          balance, caps, top-up link
  toolgate usage [--group tool|day]         calls and spend
  toolgate mcp [--client claude|cursor|json] connection snippet for your editor

${c.bold("call options")}
  --max-cost N     refuse if the quote is above N micro-USD
  --dry-run        quote only, run nothing
  --raw            print the full envelope (data + meta)

${c.bold("env")}  TOOLGATE_KEY, TOOLGATE_URL (default https://toolgate.scribase.com), NO_COLOR

Prices are micro-USD: 1,000,000 µ$ = $1. Failed calls are not billed.
Docs: https://toolgate.scribase.com/docs   Catalog: https://toolgate.scribase.com/catalog
`;
}

export async function help(cfg) {
  const counts = await liveCounts(cfg);
  console.log(render(counts));
}
