// Loads the exact pure-JS cores embedded in index.html (<script id="poa-core">) and
// check.html (<script id="poa-balance-core">) into isolated Node VM contexts.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const INDEX_HTML = path.join(ROOT, 'index.html');
export const CHECK_HTML = path.join(ROOT, 'check.html');
export const AGENT_PROMPT = path.join(ROOT, 'agent-prompt.txt');

let _core = null;
let _balance = null;

export function loadKeygenCore() {
  if (_core) return _core;
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  const m = html.match(/<script id="poa-core">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('poa-core script not found in index.html');
  const sandbox = {
    crypto: crypto.webcrypto,
    Uint8Array, BigInt, Math, Object, Array, String, Number, Error, JSON,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(m[1], sandbox, { filename: 'index.html#poa-core' });
  _core = sandbox.PoaKeygen;
  return _core;
}

export function loadBalanceCore() {
  if (_balance) return _balance;
  const html = fs.readFileSync(CHECK_HTML, 'utf8');
  const m = html.match(/<script id="poa-balance-core">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('poa-balance-core script not found in check.html');
  const sandbox = {
    Uint8Array, BigInt, Math, Object, Array, String, Number, Error, Promise,
    setTimeout, clearTimeout, AbortController,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(m[1], sandbox, { filename: 'check.html#poa-balance-core' });
  _balance = sandbox.PoaBalance;
  return _balance;
}

export function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export function writeSecretFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });
  try { fs.chmodSync(filePath, 0o600); } catch { /* Windows ACLs */ }
}

export function generateWalletsToDir({ count = 1, dir, invitedBy = null, prefix = null }) {
  const core = loadKeygenCore();
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > core.MAX_BATCH) {
    throw new Error(`count must be an integer between 1 and ${core.MAX_BATCH}`);
  }
  if (!dir) throw new Error('dir is required');
  if (invitedBy !== null && invitedBy !== undefined && invitedBy !== '') {
    core.pubOfAddr(String(invitedBy).trim());
  }
  const absDir = path.resolve(dir);
  fs.mkdirSync(absDir, { recursive: true });
  try { fs.chmodSync(absDir, 0o700); } catch { /* Windows ACLs */ }

  const created = Math.floor(Date.now() / 1000);
  const inv = invitedBy ? String(invitedBy).trim() : null;
  const raw = core.generateBatch(n, crypto.webcrypto);
  const wallets = raw.map(p => ({
    version: 1,
    address: p.address,
    pubkey: p.pubkey,
    privkey: p.privkey,
    created,
    invited_by: inv,
  }));
  const publicAccounts = raw.map(p => ({ index: p.index, address: p.address, pubkey: p.pubkey }));

  const files = [];
  if (n === 1) {
    const walletPath = path.join(absDir, prefix ? `${prefix}.json` : 'wallet.json');
    if (fs.existsSync(walletPath)) throw new Error(`refusing to overwrite existing wallet file: ${walletPath}`);
    writeSecretFile(walletPath, JSON.stringify(wallets[0], null, 2) + '\n');
    files.push(walletPath);
  } else {
    const base = prefix || `poa-wallets-${n}`;
    const walletsPath = path.join(absDir, `${base}.json`);
    const pubPath = path.join(absDir, `${prefix ? `${prefix}-public` : `poa-addresses-${n}`}.json`);
    if (fs.existsSync(walletsPath)) throw new Error(`refusing to overwrite existing batch file: ${walletsPath}`);
    writeSecretFile(walletsPath, JSON.stringify(wallets, null, 2) + '\n');
    fs.writeFileSync(pubPath, JSON.stringify(publicAccounts, null, 2) + '\n', 'utf8');
    files.push(walletsPath, pubPath);
  }

  return {
    count: n,
    dir: absDir,
    files,
    accounts: publicAccounts,
    note: 'Private keys were written directly to 0600 file(s) on disk and omitted from output.',
  };
}
