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

async function request(cfg, method, path, { body, auth = true, query } = {}) {
  const url = new URL(path, cfg.url + "/");
  for (const [k, v] of Object.entries(query || {})) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  const headers = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (auth) {
    if (!cfg.key) {
      throw new ToolgateError(
        "no_key",
        "No key. Run `toolgate signup` (free, no card) or set TOOLGATE_KEY.",
        0,
      );
    }
    headers.authorization = `Bearer ${cfg.key}`;
  }
  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new ToolgateError("network", `Could not reach ${url.host}: ${e.message}`, 0);
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new ToolgateError("bad_response", `HTTP ${res.status} from ${url.pathname}: ${text.slice(0, 200)}`, res.status);
  }
  if (!res.ok || (json && json.ok === false)) {
    const err = (json && json.error) || {};
    throw new ToolgateError(err.code || `http_${res.status}`, err.message || `HTTP ${res.status}`, res.status, err.details);
  }
  return json && "data" in json ? json.data : json;
}

export const api = {
  /** Public: every capability and tool with live prices. No key needed. */
  catalog: (cfg) => request(cfg, "GET", "v1/catalog", { auth: false }),
  /** Public: creates an org, a project and a full-scope key. Key is shown once. */
  signup: (cfg, { org_name, email, project_name }) =>
    request(cfg, "POST", "v1/auth/signup", { auth: false, body: { org_name, email, project_name } }),
  search: (cfg, q, opts = {}) => request(cfg, "GET", "v1/tools/search", { query: { q, ...opts } }),
  describe: (cfg, id) => request(cfg, "GET", `v1/tools/${encodeURIComponent(assertToolId(id))}`),
  /** Returns the whole envelope: { ok, data, meta } so the caller can show provider and cost. */
  call: async (cfg, id, input, options) => {
    const url = new URL(`v1/tools/${encodeURIComponent(assertToolId(id))}/call`, cfg.url + "/");
    if (!cfg.key) throw new ToolgateError("no_key", "No key. Run `toolgate signup` (free, no card) or set TOOLGATE_KEY.", 0);
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify(options ? { input, options } : { input }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok === false) {
      const err = (json && json.error) || {};
      throw new ToolgateError(err.code || `http_${res.status}`, err.message || `HTTP ${res.status}`, res.status, err.details);
    }
    return json;
  },
  balance: (cfg) => request(cfg, "GET", "v1/balance"),
  usage: (cfg, opts = {}) => request(cfg, "GET", "v1/usage", { query: opts }),
};

/** Flatten the catalog into one row per tool. */
export function flattenCatalog(catalog) {
  const rows = [];
  for (const cap of catalog.capabilities || []) {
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
