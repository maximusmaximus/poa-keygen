# Security Policy

## Threat Model & Guarantees

`poa-keygen` is split into two distinct static surfaces with separate Content-Security-Policies:

1. **`index.html` (Key Generator & Offline Key Checker)** — `default-src 'none'; connect-src 'none'`, hash-pinned inline scripts and styles only, zero external assets, zero storage (`localStorage`, `sessionStorage`, `IndexedDB`, cookies), and zero `console` output. Private keys stay masked and absent from the DOM until revealed, auto-hide after 30 s or when the tab loses visibility, and the 32-byte seed and SHA-512 working buffer are zeroed immediately after derivation.
2. **`check.html` (Read-Only Live Balance & Transaction Checker)** — `connect-src https://minepoa.com` only, `GET`-only requests, never asks for or stores private keys, and immediately clears anything resembling a private key or `wallet.json` before any network call.

## Best Practices for Users

- **Prefer a saved offline copy:** Download `index.html`, verify its SHA-256 checksum against the tagged GitHub Release `SHA256SUMS`, disconnect from the internet, and open the local file in your browser. A hosted copy on GitHub Pages can change between visits and does not serve HTTP `X-Frame-Options` / `frame-ancestors` headers.
- **Never paste a private key into a website, chat, prompt, or shell history.**
- **Do not reuse `poa-core` as a server-side signing service:** The pure-JS BigInt Ed25519 derivation is designed for one-shot client-side key generation and verification, not constant-time signing under side-channel attack.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories on `maximusmaximus/poa-keygen` (or by contacting the repository maintainer directly) rather than opening a public issue with an active exploit. Include reproduction steps, affected file/commit, and expected impact.
