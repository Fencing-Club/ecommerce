// How to add Copacker's MCP server to each agent the page names: where the setup goes, and the exact snippet to copy.
// Every one of them takes the hosted server's URL and signs in with OAuth; agents on your machine can also run the
// CLI's own server. Each follows the client's own documentation as of September 2026, so check them there when a
// client changes how it adds servers.

export type Setup = {
  // The agent's name. The catch-all's is translated (marketing.connect.anyClient).
  name: string
  // Where the snippet goes: a menu or a file's path as the agent names it, or one of the places under
  // marketing.connect.where, which are translated.
  where: string | { place: "claude" | "terminal" | "serverUrl" }
  code: string
  // The catch-all, for every client not named.
  any?: boolean
}

const terminal = { place: "terminal" } as const

const url = "https://copacker.ai/mcp"

export const setups: Setup[] = [
  {
    name: "Claude",
    where: { place: "claude" },
    code: url
  },
  {
    name: "ChatGPT",
    where: "Plugins, Developer mode",
    code: url
  },
  {
    name: "Claude Code",
    where: terminal,
    code: `claude mcp add --transport http --scope user copacker ${url}`
  },
  {
    name: "Codex",
    where: terminal,
    code: `codex mcp add copacker --url ${url}`
  },
  {
    name: "Cursor",
    where: "~/.cursor/mcp.json",
    code: `{
  "mcpServers": {
    "copacker": {
      "url": "${url}"
    }
  }
}`
  },
  {
    name: "VS Code",
    where: ".vscode/mcp.json",
    code: `{
  "servers": {
    "copacker": {
      "type": "http",
      "url": "${url}"
    }
  }
}`
  },
  {
    name: "Gemini CLI",
    where: terminal,
    code: `gemini mcp add --scope user --transport http copacker ${url}`
  },
  {
    name: "Windsurf",
    where: "mcp_config.json",
    code: `{
  "mcpServers": {
    "copacker": {
      "url": "${url}"
    }
  }
}`
  },
  {
    name: "Zed",
    where: "settings.json",
    code: `{
  "context_servers": {
    "copacker": {
      "url": "${url}"
    }
  }
}`
  },
  {
    name: "OpenCode",
    where: "~/.config/opencode/opencode.json",
    code: `{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "copacker": {
      "type": "remote",
      "url": "${url}"
    }
  }
}`
  },
  {
    name: "Hermes",
    where: terminal,
    code: `hermes mcp add copacker --url ${url} --auth oauth`
  },
  {
    name: "OpenClaw",
    where: terminal,
    code: `openclaw mcp add copacker --url ${url} --transport streamable-http --auth oauth
openclaw mcp login copacker`
  },
  {
    name: "Any MCP client",
    where: { place: "serverUrl" },
    code: url,
    any: true
  }
]
