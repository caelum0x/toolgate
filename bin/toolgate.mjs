#!/usr/bin/env node
import { parseArgs } from "../src/args.mjs";
import { loadConfig } from "../src/config.mjs";
import { fail } from "../src/format.mjs";
import { balance, mcp, signup, usage } from "../src/commands/account.mjs";
import { call } from "../src/commands/call.mjs";
import { describe, search, tools } from "../src/commands/catalog.mjs";
import { help } from "../src/commands/help.mjs";

const COMMANDS = { tools, list: tools, search, describe, call, signup, balance, usage, mcp, help };

async function main(argv) {
  const [name = "help", ...rest] = argv;
  const cfg = loadConfig();
  if (name === "--help" || name === "-h") return help(cfg);
  if (name === "--version" || name === "-v") {
    const { createRequire } = await import("node:module");
    const pkg = createRequire(import.meta.url)("../package.json");
    return console.log(pkg.version);
  }
  const cmd = COMMANDS[name];
  if (!cmd) {
    process.stderr.write(`unknown command "${name}"\n\n`);
    await help(cfg);
    process.exitCode = 2;
    return;
  }
  await cmd(cfg, parseArgs(rest));
}

main(process.argv.slice(2)).catch((err) => {
  fail(err);
  process.exitCode = err.status === 402 ? 3 : 1;
});
