/** Flags that never take a value, so the word after them stays a positional. */
const BOOLEAN_FLAGS = new Set(["json", "free", "raw", "dry-run", "no-save"]);
/** Flags that always take the next word as their value, even if it contains "=". */
const VALUE_FLAGS = new Set(["input", "max-cost", "max-price", "cache", "provider", "org", "email", "group", "client", "effect", "limit"]);

/** Minimal argv parser: --flag, --key value, --key=value, positionals. */
export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const name = a.slice(2);
        const next = argv[i + 1];
        const takesNext =
          next !== undefined &&
          !next.startsWith("--") &&
          !BOOLEAN_FLAGS.has(name) &&
          (VALUE_FLAGS.has(name) || !next.includes("="));
        if (takesNext) {
          flags[name] = next;
          i++;
        } else {
          flags[name] = true;
        }
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

/** "lat=52.52 type=MX tags=[\"a\"]" -> { lat: 52.52, type: "MX", tags: ["a"] } */
export function kvToInput(pairs) {
  const input = {};
  for (const pair of pairs) {
    const eq = pair.indexOf("=");
    if (eq < 1) throw new Error(`"${pair}" is not key=value`);
    const key = pair.slice(0, eq);
    const raw = pair.slice(eq + 1);
    input[key] = coerce(raw);
  }
  return input;
}

function coerce(raw) {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if (/^[[{"]/.test(raw)) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

/** --input '{"a":1}' wins; otherwise key=value positionals. */
export function buildInput(flags, pairs) {
  if (typeof flags.input === "string") {
    try {
      const v = JSON.parse(flags.input);
      if (v && typeof v === "object" && !Array.isArray(v)) return v;
    } catch {
      // fall through
    }
    throw new Error("--input must be a JSON object");
  }
  return kvToInput(pairs);
}
