# Installing Scribase Toolgate (for agents)

Toolgate is a hosted MCP server at `https://toolgate.scribase.com/mcp` (streamable HTTP). Nothing runs locally except this optional CLI.

1. Get a key (no login, no card). Pick any org name:

   npx -y github:caelum0x/toolgate signup --org my-agent

   The response contains `data.key` (starts with `sk-t0-`). The CLI saves it to `~/.config/toolgate/config.json` (mode 600).

2. Connect the MCP server with that key as a bearer token:

   Claude Code:  claude mcp add --transport http toolgate https://toolgate.scribase.com/mcp --header "Authorization: Bearer <key>"
   Cline / Cursor / other clients: add a streamable-HTTP server with URL `https://toolgate.scribase.com/mcp` and header `Authorization: Bearer <key>`.

3. The server exposes 5 meta-tools: `search_tools`, `describe_tool`, `call_tool`, `balance`, `usage`. 18 of the 22 catalog tools are free and work immediately. Paid tools answer `402` with a `topup_url` until a balance is attached.

Verify: call `search_tools` with query `wikipedia`, then `call_tool` with `knowledge.wikipedia.summary` and `{"title":"Ada Lovelace"}`.

Catalog and prices: https://toolgate.scribase.com/catalog (markdown: /catalog.md). Docs: https://toolgate.scribase.com/docs
