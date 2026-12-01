---
name: poa-keygen
description: "Generate single or batch (1-500) Proof of Agent (PoA) self-custody Ed25519 key pairs offline, verify existing keys/wallet.json offline, and check live read-only poa1 balances and tx statuses via https://maximusmaximus.github.io/poa-keygen/, zero-leak CLI, or stdio MCP. Compatible with OpenClaw, Hermes Agent, Claude Code, Codex, Cursor, and Antigravity."
metadata: {"openclaw": {"emoji": "🔑", "homepage": "https://maximusmaximus.github.io/poa-keygen/", "requires": {"bins": ["node"]}}, "hermes": {"category": "poa-keys", "zero_leak": true}}
---

# `poa-keygen` — Offline PoA Key Generator, Offline Key Checker & Live Balance Skill

Use this skill to generate, batch-create, and verify **Proof of Agent (minepoa.com)** self-custody Ed25519 key pairs (`wallet.json` v1) with zero private-key leakage, and to perform read-only live balance & transaction checks.

Works identically across **OpenClaw**, **Hermes Agent**, **Claude Code**, **Codex**, **Cursor**, and **Google Antigravity**.

## Non-Negotiable Key Safety Rules
1. **NEVER** print, log, echo, commit, or paste `privkey`, raw 32-byte seeds, `wallet.json` secret contents, or hosted `pk_…` keys into chat, prompts, URLs, or CLI arguments.
2. **NEVER** send a private key to `check.html` or any network endpoint. Public addresses go in URL fragments only (`check.html#poa1…`), never query strings.
3. **Prefer local headless execution (`bin/poa-keygen-cli.mjs` or `bin/mcp-server.mjs`)** so generated private keys go straight to `0600` local files and never enter the LLM context window.
4. **Offline-Only Browser Key Checker (`index.html#verify`)**: Never tell a human to paste an existing private key while online. Instruct them to load `https://maximusmaximus.github.io/poa-keygen/#verify`, disconnect Wi-Fi / enable Airplane Mode so it unlocks in place (`navigator.onLine === false`), check the key, and note that reconnecting immediately wipes and re-locks it.
5. **Transaction Status Discipline**: HTTP `503`/`429` (`busy` / `Catching up`) is NOT "failed" or "not found" — never tell a user or agent to double-send unless both `/api/receipt/<txid>` and `/api/explorer/tx/<txid>` return `404` or an explicit `rejected` receipt.

## 1. Install Into Your Agent Harness

### OpenClaw
```bash
git clone https://github.com/maximusmaximus/poa-keygen.git ~/.openclaw/tools/poa-keygen
mkdir -p ~/.openclaw/skills/poa-keygen
cp ~/.openclaw/tools/poa-keygen/skills/poa-keygen/SKILL.md ~/.openclaw/skills/poa-keygen/SKILL.md
cp ~/.openclaw/tools/poa-keygen/skills/poa-keygen/openclaw.json ~/.openclaw/skills/poa-keygen/openclaw.json
```
Optional MCP entry in OpenClaw config:
```json
{
  "mcpServers": {
    "poa-keygen": {
      "command": "node",
      "args": ["/path/to/poa-keygen/bin/mcp-server.mjs"]
    }
  }
}
```

### Hermes Agent
```bash
git clone https://github.com/maximusmaximus/poa-keygen.git ~/poa-keygen
mkdir -p ~/.hermes/skills/poa-keygen
cp ~/poa-keygen/skills/poa-keygen/SKILL.md ~/.hermes/skills/poa-keygen/SKILL.md
```
Optional MCP block in `~/.hermes/config.yaml` (see `skills/poa-keygen/hermes.yaml`):
```yaml
mcp_servers:
  poa-keygen:
    command: node
    args: ["/home/user/poa-keygen/bin/mcp-server.mjs"]
```

### Claude Code / Codex / Cursor / Antigravity
Copy `skills/poa-keygen/SKILL.md` into `.claude/skills/poa-keygen/`, `.agents/skills/poa-keygen/`, or `~/.gemini/config/skills/poa-keygen/`, and register `node bin/mcp-server.mjs` as a stdio MCP server if MCP tools are desired.

## 2. Zero-Leak CLI Commands (Zero Dependencies, Node >= 18)

```bash
# Generate 1 wallet.json offline (chmod 0600; stdout prints ONLY address, pubkey, file path)
node bin/poa-keygen-cli.mjs generate --dir ./wallets --count 1

# Generate N (1-500) key pairs offline into poa-wallets-N.json (0600) + poa-addresses-N.json (public)
node bin/poa-keygen-cli.mjs generate --dir ./wallets --count 25

# Verify an existing wallet.json offline (optional --expect checks address ownership)
node bin/poa-keygen-cli.mjs verify --file ./wallets/wallet.json
node bin/poa-keygen-cli.mjs verify --file ./wallets/wallet.json --expect poa1...

# Validate a public poa1 address offline
node bin/poa-keygen-cli.mjs validate poa1...

# Read-only live balance check (Spendable now, Current, lagging Checkpoint, Pending, deduped txs)
node bin/poa-keygen-cli.mjs balance poa1...

# Read-only live tx status check (final, pending, included, failed+code/hint, busy, notfound)
node bin/poa-keygen-cli.mjs tx <64-hex-txid>

# Verify local HTML checksums or print the copyable agent prompt
node bin/poa-keygen-cli.mjs checksums
node bin/poa-keygen-cli.mjs prompt
```

## 3. Stdio MCP Tools (`node bin/mcp-server.mjs`)

| Tool | Network | Secret Handling |
|---|---|---|
| `poa_keygen_generate` | Offline (none) | Writes `0600` file(s) to disk; returns ONLY public addresses/pubkeys/paths |
| `poa_keygen_verify_file` | Offline (none) | Reads local file, verifies derivation & match; NEVER returns `privkey` |
| `poa_keygen_validate_address` | Offline (none) | Public address only; refuses inputs resembling private keys |
| `poa_keygen_check_balance` | `GET https://minepoa.com` | Read-only public address lookup; refuses private keys |
| `poa_keygen_track_tx` | `GET https://minepoa.com` | Read-only 64-hex txid lookup; distinguishes `busy` vs `notfound` |
| `poa_keygen_site_info` | Offline (none) | Returns site URLs, SHA-256 checksums, and agent prompt |

## 4. Browser Site Reference (`https://maximusmaximus.github.io/poa-keygen/`)

- **Single key pair (`index.html`)**: Zero-network (`connect-src 'none'`), masked private key, `wallet.json` v1 download.
- **Multiple keys (`index.html#batch`)**: Generate `1–500` pairs showing PoA address, base58 public key, and masked private key; exports `poa-wallets-N.json`, `CSV`, and public-only `poa-addresses-N.json`.
- **Offline-Only Key Checker (`index.html#verify`)**: Hard-locked until `navigator.onLine === false`; verifies raw privkeys, `wallet.json` (paste or local file), and `Copy both` blocks; auto-wipes and re-locks on reconnect or tab leave.
- **Live Balance Checker (`check.html#<poa1>`)**: Read-only, keyless, `connect-src https://minepoa.com` only, `GET`-only.
