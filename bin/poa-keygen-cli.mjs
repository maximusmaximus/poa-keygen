#!/usr/bin/env node
// Zero-dependency, zero-leak CLI for poa-keygen (OpenClaw / Hermes Agent / human operator friendly).
// Runs the exact pure-JS derivation and balance cores embedded in index.html and check.html.
import fs from 'node:fs';
import path from 'node:path';
import {
  INDEX_HTML, CHECK_HTML, AGENT_PROMPT,
  loadKeygenCore, loadBalanceCore, sha256File, generateWalletsToDir,
} from './load-runtime.mjs';

function usage() {
  return [
    'poa-keygen CLI (zero-leak by default)',
    '',
    'Commands:',
    '  generate --dir DIR [--count 1..500] [--prefix NAME] [--invited-by poa1...]',
    '      Generate 1..500 Ed25519 key pairs offline into 0600 wallet file(s).',
    '      Prints ONLY public addresses, pubkeys, and file paths (never privkeys).',
    '  verify --file PATH [--expect poa1...]',
    '  verify --stdin [--expect poa1...]',
    '      Verify a wallet.json, Copy-both block, or base58 privkey offline.',
    '      Never accepts raw private keys on argv (prevents ps/history leaks).',
    '  validate <poa1...>',
    '      Validate a poa1 address offline and inspect its 32-byte public key.',
    '  balance <poa1...> [--node https://minepoa.com]',
    '      Read-only live balance check (Spendable, Current, Checkpoint, Pending).',
    '  tx <64-hex-txid> [--node https://minepoa.com]',
    '      Read-only live transaction status check.',
    '  prompt',
    '      Print the copyable agent system/usage prompt (agent-prompt.txt).',
    '  checksums',
    '      Print SHA-256 checksums of index.html and check.html.',
  ].join('\n');
}

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { flags[k] = next; i++; }
      else flags[k] = true;
    } else {
      pos.push(a);
    }
  }
  return { cmd: pos[0] || 'help', pos: pos.slice(1), flags };
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
  if (cmd === 'help' || flags.help) {
    process.stdout.write(usage() + '\n');
    return;
  }
  if (cmd === 'prompt') {
    process.stdout.write(fs.readFileSync(AGENT_PROMPT, 'utf8'));
    return;
  }
  if (cmd === 'checksums') {
    process.stdout.write(JSON.stringify({
      'index.html': sha256File(INDEX_HTML),
      'check.html': sha256File(CHECK_HTML),
    }, null, 2) + '\n');
    return;
  }
  if (cmd === 'generate') {
    if (!flags.dir) throw new Error('--dir is required (private keys are written to disk, never printed to stdout)');
    const res = generateWalletsToDir({
      count: flags.count ? Number(flags.count) : 1,
      dir: String(flags.dir),
      invitedBy: flags['invited-by'] ? String(flags['invited-by']) : null,
      prefix: flags.prefix ? String(flags.prefix) : null,
    });
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    return;
  }
  if (cmd === 'verify') {
    if (pos.length > 0) {
      throw new Error('Refusing private key on CLI argv (leaks to ps/shell history). Use --file <wallet.json> or --stdin.');
    }
    const core = loadKeygenCore();
    let raw;
    if (flags.file) raw = fs.readFileSync(path.resolve(String(flags.file)), 'utf8');
    else if (flags.stdin) raw = await readStdin();
    else throw new Error('Specify --file <path> or --stdin.');
    const res = core.verifyKey(raw, flags.expect ? String(flags.expect) : '');
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    if (!res.consistent) process.exitCode = 2;
    return;
  }
  if (cmd === 'validate') {
    const addr = pos[0] || flags.address;
    if (!addr) throw new Error('Usage: validate <poa1...>');
    const core = loadKeygenCore();
    const clean = String(addr).trim();
    const raw = core.pubOfAddr(clean);
    process.stdout.write(JSON.stringify({
      valid: true,
      address: clean,
      pubkey: core.b58enc(raw),
      pubkeyHex: Buffer.from(raw).toString('hex'),
      bytes: raw.length,
    }, null, 2) + '\n');
    return;
  }
  if (cmd === 'balance') {
    const addr = pos[0] || flags.address;
    if (!addr) throw new Error('Usage: balance <poa1...>');
    const B = loadBalanceCore();
    if (B.looksLikePrivkey(addr)) throw new Error('Refused: input looks like a private key, not a public poa1 address.');
    const checker = B.makeChecker({ fetch: globalThis.fetch, node: flags.node || 'https://minepoa.com' });
    const res = await checker.check(String(addr).trim());
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    return;
  }
  if (cmd === 'tx') {
    const txid = pos[0] || flags.txid;
    if (!txid) throw new Error('Usage: tx <64-hex-txid>');
    const B = loadBalanceCore();
    if (B.looksLikePrivkey(txid)) throw new Error('Refused: input looks like a private key, not a txid.');
    const checker = B.makeChecker({ fetch: globalThis.fetch, node: flags.node || 'https://minepoa.com' });
    const res = await checker.watchTx(String(txid).trim().toLowerCase());
    process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    return;
  }
  throw new Error(`Unknown command: ${cmd}\n\n${usage()}`);
}

main().catch(err => {
  process.stderr.write(`Error: ${err && err.message ? err.message : String(err)}\n`);
  process.exit(1);
});
