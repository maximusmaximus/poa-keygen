# AGENTS.md — `poa-keygen`

Repository instructions for AI coding and operating agents (OpenClaw, Hermes Agent, Claude Code, Codex, Cursor, Antigravity).

## Architecture & Security Invariants

1. **Two static HTML pages with strict hash-pinned CSPs:**
   - `index.html`: Single key pair generator, multi-key batch generator (`#batch`, 1–500 pairs), offline-only key checker (`#verify`, hard-locked until `navigator.onLine === false`), and copyable agent prompt. **MUST keep `connect-src 'none'`** — zero external `src`/`href` (except `data:`, `#`, `check.html`), zero network/storage APIs, zero `console.*`, zero `innerHTML`/`eval`.
   - `check.html`: Read-only live balance & tx tracker. **MUST keep `connect-src https://minepoa.com`** only, `GET`-only, keyless, never containing the substring `privkey` or any POST/submit/storage/console calls.
2. **Single source of truth for crypto & balance logic:**
   - `bin/load-runtime.mjs` loads `<script id="poa-core">` from `index.html` and `<script id="poa-balance-core">` from `check.html` into Node VM contexts for `bin/poa-keygen-cli.mjs` and `bin/mcp-server.mjs`. Never fork or duplicate the crypto or balance derivation code.
3. **Zero-leak agent tooling:**
   - `bin/poa-keygen-cli.mjs` and `bin/mcp-server.mjs` write generated private keys directly to `0600` local files and NEVER return `privkey` in stdout or MCP tool responses.
   - `verify` refuses raw private keys on CLI argv (only `--file` or `--stdin`).
4. **Line endings & CSP hashes:**
   - Always use LF (`\n`), enforced via `.gitattributes`.
   - After editing `index.html` or `check.html`, ALWAYS run `npm run csp` (recomputes SHA-256 CSP meta hashes).
   - After editing `skills/poa-keygen/SKILL.md` or `agent-prompt.txt`, ALWAYS run `npm run agentic:sync` (mirrors `SKILL.md` into `.well-known/agent-skills/`, updates SHA-256 digest in `.well-known/agent-skills/index.json`, and checks `index.html`'s embedded prompt).

## Verification Commands

```bash
npm run csp             # Recompute CSP meta hashes for index.html & check.html
npm run agentic:sync    # Sync SKILL.md mirror + .well-known/agent-skills SHA-256 digest
npm run test:unit       # CSP check + agentic check + crypto/balance/CLI/MCP unit tests
npm run test:e2e        # Full Playwright matrix (Chromium, Firefox, WebKit, emulated mobile, 10 viewports)
```
