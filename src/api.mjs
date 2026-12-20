/** Thin client for the Toolgate HTTP API. No dependencies, Node 18+ fetch. */

export class ToolgateError extends Error {
  constructor(code, message, status, details) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const TOOL_ID = /^[a-z0-9][a-z0-9_.-]{0,120}$/i;

export function assertToolId(id) {
  if (!TOOL_ID.test(id || "")) {
    throw new ToolgateError("invalid_tool_id", `"${id}" is not a tool id (letters, digits, dots)`, 0);
  }
  return id;
}

const NO_KEY_MESSAGE = "No key. Run `toolgate signup` (free, no card) or set TOOLGATE_KEY.";

/**
 * One request to the API. Every failure comes back as a ToolgateError with a code:
 * no_key, network, bad_response (a 2xx that is not a JSON object), http_<status>
 * (an error status with no readable error body), or the server's own error code.
 * With envelope: true the whole { ok, data, meta } object is returned instead of data.
 */
async function request(cfg, method, path, { body, auth = true, query, envelope = false, signal } = {}) {
  const url = new URL(path, cfg.url + "/");
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const headers = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (auth) {
    if (!cfg.key) throw new ToolgateError("no_key", NO_KEY_MESSAGE, 0);
    headers.authorization = `Bearer ${cfg.key}`;
  }
  let res;
  let text;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
    text = await res.text();
  } catch (e) {
    const why = e.cause?.code ? `${e.message} (${e.cause.code})` : e.message;
    throw new ToolgateError("network", `Could not reach ${url.host}: ${why}`, 0);
  }
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  const isObject = json !== null && typeof json === "object" && !Array.isArray(json);
  if (!res.ok || (isObject && json.ok === false)) {
    const err = (isObject && json.error) || {};
    const message = err.message || `HTTP ${res.status} from ${url.pathname}${!isObject && text ? `: ${text.slice(0, 200)}` : ""}`;
    throw new ToolgateError(err.code || `http_${res.status}`, message, res.status, err.details);
  }
  if (!isObject) {
    const what = text ? text.slice(0, 200) : "empty body";
    throw new ToolgateError("bad_response", `HTTP ${res.status} from ${url.pathname} is not a JSON object: ${what}`, res.status);
  }
  if (envelope) return json;
  return "data" in json ? json.data : json;
}

export const api = {
  /** Public: every capability and tool with live prices. No key needed. */
  catalog: (cfg, { signal } = {}) => request(cfg, "GET", "v1/catalog", { auth: false, signal }),
  /** Public: creates an org, a project and a full-scope key. Key is shown once. */
  signup: (cfg, { org_name, email, project_name }) =>
    request(cfg, "POST", "v1/auth/signup", { auth: false, body: { org_name, email, project_name } }),
  search: (cfg, q, opts = {}) => request(cfg, "GET", "v1/tools/search", { query: { q, ...opts } }),
  describe: (cfg, id) => request(cfg, "GET", `v1/tools/${encodeURIComponent(assertToolId(id))}`),
  /** Returns the whole envelope: { ok, data, meta } so the caller can show provider and cost. */
  call: (cfg, id, input, options) =>
    request(cfg, "POST", `v1/tools/${encodeURIComponent(assertToolId(id))}/call`, {
      body: options ? { input, options } : { input },
      envelope: true,
    }),
  balance: (cfg) => request(cfg, "GET", "v1/balance"),
  usage: (cfg, opts = {}) => request(cfg, "GET", "v1/usage", { query: opts }),
};

/** Flatten the catalog into one row per tool. */
export function flattenCatalog(catalog) {
  if (!Array.isArray(catalog?.capabilities)) {
    throw new ToolgateError("bad_response", "catalog response has no capabilities list", 200);
  }
  const rows = [];
  for (const cap of catalog.capabilities) {
    for (const t of cap.tools || []) {
      rows.push({
        id: t.id,
        title: t.title,
        capability: cap.title,
        provider: t.provider,
        side_effect: t.side_effect,
        price_micros: t.price_micros,
        price_basis: t.price_basis,
        price_label: t.price_label,
        free: t.price_micros === 0,
      });
    }
  }
  return rows;
}
