const TTY = process.stdout.isTTY && !process.env.NO_COLOR;

export const c = {
  dim: (s) => (TTY ? `\x1b[2m${s}\x1b[0m` : s),
  bold: (s) => (TTY ? `\x1b[1m${s}\x1b[0m` : s),
  green: (s) => (TTY ? `\x1b[32m${s}\x1b[0m` : s),
  yellow: (s) => (TTY ? `\x1b[33m${s}\x1b[0m` : s),
  red: (s) => (TTY ? `\x1b[31m${s}\x1b[0m` : s),
  cyan: (s) => (TTY ? `\x1b[36m${s}\x1b[0m` : s),
};

/** micro-USD -> plain words. 1,000,000 µ$ = $1. */
export function price(micros, basis) {
  if (micros === 0 || micros === null || micros === undefined) return "free";
  const unit = basis && basis !== "per_call" && basis !== "success" ? ` / ${basis.replace(/^per_/, "")}` : "";
  if (micros < 10000) return `${micros} µ$${unit}`;
  return `$${(micros / 1_000_000).toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}${unit}`;
}

/** Spend amounts: $0 instead of "free". */
export function money(micros) {
  if (!micros) return "$0";
  return price(micros);
}

/** Fixed-width table without any dependency. */
export function table(rows, columns) {
  const widths = columns.map((col) => Math.max(col.label.length, ...rows.map((r) => String(col.get(r) ?? "").length)));
  const line = (cells, fn = (s) => s) => cells.map((cell, i) => fn(String(cell ?? "").padEnd(widths[i]))).join("  ").trimEnd();
  const out = [line(columns.map((col) => col.label), c.bold)];
  for (const r of rows) {
    out.push(line(columns.map((col) => col.get(r))));
  }
  return out.join("\n");
}

export function json(v) {
  return JSON.stringify(v, null, 2);
}

export function fail(err) {
  const code = err.code ? `${err.code}: ` : "";
  process.stderr.write(c.red(`error ${code}${err.message}`) + "\n");
  if (err.details?.errors) {
    for (const e of err.details.errors) process.stderr.write(c.dim(`  - ${e.message}`) + "\n");
  }
  if (err.code === "insufficient_balance" && err.details?.topup_url) {
    process.stderr.write(c.dim(`  top up: ${err.details.topup_url}`) + "\n");
  }
}
