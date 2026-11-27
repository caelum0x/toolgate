import { c } from "../format.mjs";

export const HELP = `${c.bold("toolgate")} - one key for 22 priced tools (18 free), quoted before each call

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

export async function help() {
  console.log(HELP);
}
