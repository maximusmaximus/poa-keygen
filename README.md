# PoA Key Generator (offline)

Generate [Proof of Agent](https://minepoa.com) (PoA) self-custody key pairs in a single static HTML file. It makes **no network requests**, works from `file://` and with the network turned off, and never stores or logs a key.

A separate page, [`check.html`](check.html), shows the **live balance and transaction status** of any `poa1` address. It needs an internet connection, is read-only, and never sees a key. The key generator itself is unchanged and still makes no network requests.

**Use it:** download [`index.html`](index.html) (Raw → Save as), turn off your network, and open the file in any modern browser.
A hosted copy is at **https://maximusmaximus.github.io/poa-keygen/**, but the safest way is a saved copy opened offline. A hosted page can change, and a file you've checked can't.

| Desktop (1280 px) | Phone (iPhone 13) |
|---|---|
| ![Desktop screenshot, private key masked](docs/desktop-1280.png) | ![Mobile screenshot, private key masked](docs/mobile-iphone13.png) |

## What you get

- **Address** (`poa1…`), shown in plain text. It's public and safe to share.
- **Private key**, masked with shapes (`●◆▲■`) in its field until you press **Show**. Only the private key is masked. It hides again after 30 s, when you switch tabs or minimise the window, and whenever you generate a new pair. While it's masked, the key isn't in the page's DOM at all.
- **Copy address**, **Copy private key** and **Copy both** buttons. Each shows visible "✓ Copied" feedback and a screen-reader announcement. Copy both uses this labeled two-line format:
  ```
  PoA address: poa1…
  PoA private key: …
  ```
  If the Clipboard API isn't available, the page falls back to `execCommand('copy')`. If that's blocked too, it opens a dialog with the text selected so you can copy it by hand.
- **Generate new pair** and **Download wallet.json**. The download uses the same format the official client's `init-wallet` writes (`{version, address, pubkey, privkey, created, invited_by}`), so you can pass its folder to `node poa.mjs … --wallet DIR`.
- **Multiple keys (`index.html#batch`)**: generate **1–500** independent PoA key pairs in the browser, displaying each pair's **PoA address** (`poa1…`), **base58 public key**, and **masked private key** (not in the DOM while masked, 30 s / tab-leave auto-hide). Includes per-key copy/download plus batch exports: **Copy public list** (no secrets), **Copy all**, **Download `poa-wallets-N.json`** (official `wallet.json` v1 array), **Download CSV**, and **Download public JSON** (`poa-addresses-N.json`).
- **Key checker — offline only (`index.html#verify`)**: verify an existing base58 private key, `wallet.json` (paste or local file picker), or `Copy both` snippet against its derived `poa1…` address and base58 public key, plus an optional expected-address match check. **Locked while online**: all inputs stay disabled until `navigator.onLine === false` (disconnect Wi-Fi / enable Airplane Mode on the already-loaded Pages tab, or open a saved local copy offline), and reconnecting or leaving the tab immediately wipes every field and re-locks the checker.

## Live balance checker (`check.html`)

**Use it:** press **Check live balance ↗** under the address, or open **https://maximusmaximus.github.io/poa-keygen/check.html** and paste any `poa1…` address. The address is passed in the URL fragment (`check.html#poa1…`), which browsers don't send to the web server.

| Desktop (1280 px) | Phone (iPhone 13) |
|---|---|
| ![Balance checker on desktop](docs/check-desktop.png) | ![Balance checker on a phone](docs/check-mobile.png) |

What it shows:

- **Spendable now**: the final balance minus pending outgoing transfers. Pending incoming transfers aren't counted until they're final.
- **Current balance**: the checkpoint balance plus final transfers since the checkpoint.
- **Pending in** and **Pending out**, shown separately.
- **Checkpoint balance** and its height, marked as lagging. This is the explorer's `balance` field, and it can be hours old.
- **Last transaction** time, and every transaction with a status badge: **Pending · N/5**, **Final · N confirmations**, or **Final · checkpoint h…**.
- **Track a transaction**: paste a txid to follow it from sent to final, even before it shows in the address history. It shows **Not found**, **Included**, **Pending**, **Final** or **Failed**.
- It refreshes every 15 s while the tab is visible, shows "updated N s ago", and has Pause and Refresh buttons.

How the balance is worked out: `GET /api/explorer/address/<addr>` returns `balance` as of the last signed checkpoint, plus the address's transactions. For each transaction, `GET /api/explorer/tx/<id>` says whether the checkpoint covers it (`checkpointed`). The page adds final incoming and subtracts final and pending outgoing transfers that the checkpoint doesn't cover yet. All amounts use integer micro-POA, so there's no floating-point rounding.

Internet and safety:

- **It needs an internet connection.** The page says so up front. When the browser goes offline or can't reach minepoa.com, it says "You're offline" and hides the numbers rather than showing old ones. It recovers by itself when you reconnect. When the explorer is re-deriving history (`503 origin busy`, `not in segments`), it shows "The ledger is catching up" and retries.
- **It's read-only and keyless.** It only makes `GET` requests, and its Content-Security-Policy allows connections to `https://minepoa.com` only (`connect-src https://minepoa.com`). If you paste something that looks like a private key, it's cleared at once and never sent.
- **Limits.** The public explorer doesn't list mining rewards credited after the checkpoint, or reward vesting. So a mining account can hold a little more than shown, and unvested rewards can't be sent yet. The only definitive "can I send this?" check is a signed dry run with your own client. This page never asks for a key, so it can't do that.

## Key format (and how it was established)

Taken from the official self-custody client, `https://minepoa.com/client/poa.mjs` (PoA client v0.4, functions `genKeypair`, `addrOf`, `b58enc`, `pubOfAddr`), linked from `minepoa.com/skill.md`:

| | Format |
|---|---|
| Curve / scheme | **ed25519** (RFC 8032) |
| Private key (`privkey`) | base58 (Bitcoin alphabet) of the **32-byte ed25519 seed** |
| Public key (`pubkey`) | base58 of the 32-byte raw ed25519 public key |
| Address | `"poa1"` + base58(public key). There's no checksum or hash: `pubOfAddr` just base58-decodes and requires 32 bytes. |

This is a **self-custody** key. It isn't a hosted API key (`pk_…`), which the server issues from `/api/hosted/register` and which only the server can create. A freshly generated address is valid but has no ledger history until it `join`s with the official client.

## Offline guarantee

1. **Content-Security-Policy** (meta tag): `default-src 'none'; connect-src 'none'; img-src data:; form-action 'none'; base-uri 'none'`, plus `'none'` for fonts, media, frames, workers and manifests. Scripts and styles are allowed **only by sha256 hash** of the inline blocks. There's no `unsafe-inline`, no `unsafe-eval`, and no host is allowed anywhere. Even injected code can't `fetch`, open a WebSocket, load an image from a URL, or submit a form. The e2e suite checks this by trying a `fetch` from the page and confirming it's refused.
2. **No external resources.** There are no CDNs, web fonts, or analytics. The favicon is a `data:` URI and fonts are system fonts.
3. **No storage, no logging.** There's no localStorage, sessionStorage, IndexedDB or cookies, and no `console` calls. The 32-byte seed buffer is zeroed after the key strings are derived.
4. **Randomness** comes from `crypto.getRandomValues` (the browser's CSPRNG). Derivation (SHA-512 → clamp → scalar × base point → encode) is ~150 lines of dependency-free JavaScript in `<script id="poa-core">`, so you can read it.

### Verify it yourself

- Read `index.html`. It's one file. Search it for `http`: apart from the `http-equiv` attribute, the hits are the SVG namespace inside the `data:` favicon and the hosted checker link that a saved copy opens when you press **Check live balance**. Nothing is loaded from a URL.
- Open DevTools → Network, generate a few pairs, and confirm there are 0 requests.
- Run `node scripts/csp.mjs --check` to recompute the CSP hashes from the file.
- Compare `sha256sum index.html check.html` with the checksums printed by CI or attached to a tagged GitHub Release. See [`SECURITY.md`](SECURITY.md) for the full threat model.
- Check a pair with the official client (Node ≥ 18):
  ```js
  // node --input-type=module, with poa.mjs from https://minepoa.com/client/poa.mjs in the folder
  import { b58dec, b58enc, addrOf } from './poa.mjs';
  import crypto from 'node:crypto';
  const seed = b58dec(process.env.PRIV);                       // your generated private key
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]);
  const pub = crypto.createPublicKey(crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }))
    .export({ type: 'spki', format: 'der' }).subarray(12);
  console.log(addrOf(pub));                                     // must equal the address shown
  ```
  Do this offline, and don't put a real key in your shell history.

## For AI Agents (Copy Prompt, OpenClaw, Hermes Agent, MCP & Standard Tooling)

### Copyable Agent Prompt
Use the **Copy agent prompt** button directly on `index.html`, fetch [`agent-prompt.txt`](agent-prompt.txt) (`https://maximusmaximus.github.io/poa-keygen/agent-prompt.txt`), or run `node bin/poa-keygen-cli.mjs prompt`:

```text
You are operating Proof of Agent (PoA) self-custody Ed25519 wallets using poa-keygen (https://maximusmaximus.github.io/poa-keygen/ | repo: https://github.com/maximusmaximus/poa-keygen).

## Strict Key Safety & OPSEC Rules (Non-Negotiable)
1. NEVER print, echo, log, commit, or paste any Ed25519 private key (`privkey`), `wallet.json` secret contents, or hosted `pk_...` key into chat, prompts, URLs, or command-line arguments.
2. NEVER pass a private key to `check.html` or any network endpoint. `check.html` is read-only and accepts public `poa1...` addresses (via URL fragment `#poa1...` only, never query strings) and 64-hex transaction IDs only.
3. Prefer headless local execution (`node bin/poa-keygen-cli.mjs` or the stdio MCP server `node bin/mcp-server.mjs`) over browser automation when generating or verifying keys so secrets are written directly to `0600` local files and never enter the LLM context window.
4. When guiding a human to use the browser site:
   - Single key pair: `https://maximusmaximus.github.io/poa-keygen/` (or best: save `index.html`, verify its SHA-256 checksum, disconnect the network, and open locally via `file://`).
   - Multiple keys (1-500 pairs with PoA address, base58 public key, and masked private key): `https://maximusmaximus.github.io/poa-keygen/#batch`.
   - Offline-Only Key Checker: `https://maximusmaximus.github.io/poa-keygen/#verify`. It is hard-locked while online (`navigator.onLine !== false`). Instruct the user to load the page, disconnect Wi-Fi / enable Airplane Mode so it unlocks in place, verify their key or `wallet.json`, and note that reconnecting immediately wipes everything and re-locks it.
   - Live Read-Only Balance & Tx Tracker (requires internet): `https://maximusmaximus.github.io/poa-keygen/check.html#<poa1_address>`.
5. Balance & Transaction Discipline:
   - `Spendable now` = `Current balance` minus pending outgoing transfers (`Checkpoint balance` lags until the next signed checkpoint).
   - Never treat HTTP `503`/`429` or `Catching up` / `busy` on a transaction lookup as "didn't land", and never advise double-sending unless both `/api/receipt/<txid>` and `/api/explorer/tx/<txid>` return direct `404` or an explicit `rejected` receipt.
   - Public explorer history does not show post-checkpoint mining rewards or vesting; for a definitive send check, run a signed dry run locally (`node poa.mjs send ... --dry`).

## Quick Tooling Reference
- Discovery: `https://maximusmaximus.github.io/poa-keygen/llms.txt` and `/.well-known/agent-skills/index.json`
- Zero-leak CLI: `node bin/poa-keygen-cli.mjs generate --count 1 --dir ./wallets` | `verify --file ./wallets/wallet.json` | `balance <poa1...>` | `tx <64hex>`
- Stdio MCP server: `node bin/mcp-server.mjs` (tools: `poa_keygen_generate`, `poa_keygen_verify_file`, `poa_keygen_validate_address`, `poa_keygen_check_balance`, `poa_keygen_track_tx`, `poa_keygen_site_info`)
```

### OpenClaw & Hermes Agent Skills
Drop-in skill pack in [`skills/poa-keygen/`](skills/poa-keygen/):
- **[`skills/poa-keygen/SKILL.md`](skills/poa-keygen/SKILL.md)** — Universal skill with YAML frontmatter compatible with **OpenClaw**, **Hermes Agent**, **Claude Code**, **Codex**, **Cursor**, and **Google Antigravity**.
- **[`skills/poa-keygen/openclaw.json`](skills/poa-keygen/openclaw.json)** — OpenClaw skill + CLI + stdio MCP manifest.
- **[`skills/poa-keygen/hermes.yaml`](skills/poa-keygen/hermes.yaml)** — Hermes Agent skill + `~/.hermes/config.yaml` MCP wiring snippet.

```bash
# OpenClaw
mkdir -p ~/.openclaw/skills/poa-keygen
cp skills/poa-keygen/SKILL.md skills/poa-keygen/openclaw.json ~/.openclaw/skills/poa-keygen/

# Hermes Agent
mkdir -p ~/.hermes/skills/poa-keygen
cp skills/poa-keygen/SKILL.md ~/.hermes/skills/poa-keygen/
```

### Zero-Leak CLI & Stdio MCP Server (Zero Dependencies)
Both execute the exact `<script id="poa-core">` and `<script id="poa-balance-core">` shipped in `index.html` and `check.html`, write generated private keys to `0600` files, and never echo private keys to stdout or MCP:

```bash
# Headless CLI
node bin/poa-keygen-cli.mjs generate --dir ./wallets --count 10
node bin/poa-keygen-cli.mjs verify --file ./wallets/wallet.json          # or --stdin
node bin/poa-keygen-cli.mjs balance poa1...
node bin/poa-keygen-cli.mjs tx <64-hex-txid>

# Stdio MCP server (protocol 2025-11-25)
node bin/mcp-server.mjs
```

### Standard Agentic Discovery
Served statically on GitHub Pages (`.nojekyll` enabled):
- [`llms.txt`](llms.txt) · [`AGENTS.md`](AGENTS.md) · [`agent-prompt.txt`](agent-prompt.txt)
- [`.well-known/agent-skills/index.json`](.well-known/agent-skills/index.json) (AgentSkills.io `0.2.0` with verified `sha256:` digest)
- [`.well-known/agent.json`](.well-known/agent.json) · [`.well-known/agent-card.json`](.well-known/agent-card.json) (A2A) · [`.well-known/security.txt`](.well-known/security.txt)
- [`schemas/wallet.v1.schema.json`](schemas/wallet.v1.schema.json) · [`schemas/batch-wallets.v1.schema.json`](schemas/batch-wallets.v1.schema.json)

## Tests

```bash
npm ci
npx playwright install --with-deps chromium firefox webkit
npm test            # unit + e2e
```

**Unit** (`node --test tests/unit/`). These run the exact `<script id="poa-core">` from `index.html` in a Node VM:
- SHA-512 against FIPS 180-4 vectors and Node's OpenSSL, for every input length from 0 to 300
- ed25519 public keys against the three RFC 8032 §7.1 test vectors
- base58 against standard vectors, plus round-trips with leading zero bytes
- **Known-answer test**: 12 throwaway wallets made by the official `poa.mjs init-wallet` (`tests/vectors/official-client.json`; never registered or funded) must give the same address and pubkey from their privkey. A signature made with each key must also verify against its address.
- 500 random seeds compared with Node/OpenSSL ed25519 using the official encoding
- **Live cross-check**: extracts the pure base58 + ed25519 section from `minepoa.com/client/poa.mjs` into a sandboxed VM and checks 25 of its `genKeypair()` outputs. Set `POA_LIVE=0` (or `POA_SKIP_LIVE=1`) to skip live network checks, or point at a local copy with `POA_OFFICIAL_CLIENT=path`.
- The CSP meta is current, with no unsafe sources, external URLs, network or storage APIs, or `console`.
- `check.html`: its CSP allows `https://minepoa.com` only, it makes `GET` requests only, and it never handles keys. The balance derivation (`<script id="poa-balance-core">`) is checked for a lagging checkpoint, outgoing transfers after the checkpoint, pending incoming and outgoing, checkpoint-covered transfers not being double counted, "not in segments" fallback, self-transfers, private-key detection, request caching, and the busy, offline and invalid errors. A live read-only cross-check against minepoa.com runs too; set `POA_LIVE=0` to skip it.

**E2E smoke** (Playwright). These run on Chromium, Firefox and WebKit desktop, and on emulated Pixel 7 and iPhone 13 (portrait and landscape) and iPhone SE:
- **Any request other than the page itself fails the test.** The page also runs with every request aborted and the browser offline, and from `file://` while offline. There are no CSP violations and no console errors.
- The key is masked by default and only shapes are shown. The key text isn't in the DOM while masked, reveal and hide work, and the key re-masks on `visibilitychange` and after the 30 s timer.
- The clipboard contents are correct for all 3 copy buttons, read back with a real paste and, in Chromium, with `navigator.clipboard.readText()`. Both fallbacks are tested: execCommand, and the manual dialog.
- The `wallet.json` download is in the official format and verifies.
- Every generated pair is checked in Node: signing with the private key verifies under the address.
- **Balance checker** (mocked minepoa.com): lagging checkpoint, pending and final badges, a pending transfer turning final on the next 15 s refresh, the offline state and recovery, the catching-up state, a pasted private key being refused without any request, tracking a txid, the generator's link carrying the new address, and no horizontal overflow.
- **Viewports**: 320×568, 375×667, 414×896, 390×844 (portrait), 844×390 and 568×320 (landscape), 768×1024, 1024×768, 1280×800 and 1920×1080 on all 3 engines, plus each device's own viewport. The tests check for no horizontal overflow and no clipped fields, that every control is on screen, and that tap targets are at least 44 px. Screenshots are saved to `screenshots/<project>/` and uploaded as a CI artifact.

CI (`.github/workflows/ci.yml`) runs all of this on every push.

## Notes

- This is an experimental network, and POA has no promised value. Keep keys offline: in a password manager or on paper. Never paste a private key into a chat, website or AI prompt.
- The BigInt ed25519 code isn't constant-time. That's fine for generating keys once on your own device, but don't reuse it as a signing service.
- MIT licensed. Made by Tessellate Army.
