#!/usr/bin/env node
// Zero-dependency Stdio MCP Server for poa-keygen (JSON-RPC 2.0, MCP protocol 2025-11-25).
// Compatible with OpenClaw, Hermes Agent, Claude Code, Codex, Cursor, and Antigravity.
// Security invariant: NEVER returns raw private keys over MCP.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  ROOT, INDEX_HTML, CHECK_HTML, AGENT_PROMPT,
  loadKeygenCore, loadBalanceCore, sha256File, generateWalletsToDir,
} from './load-runtime.mjs';

const SERVER_INFO = { name: 'poa-keygen', version: '1.1.0' };
const PROTOCOL_VERSION = '2025-11-25';
const SKILL_PATH = path.join(ROOT, 'skills', 'poa-keygen', 'SKILL.md');

const TOOLS = [
  {
    name: 'poa_keygen_generate',
    description: 'Generate 1 to 500 self-custody Proof of Agent (PoA) Ed25519 key pairs 100% offline and write 0600 wallet file(s) to a local directory. Returns ONLY public addresses, base58 public keys, and saved file paths — never returns private keys.',
    inputSchema: {
      type: 'object',
      required: ['dir'],
      additionalProperties: false,
      properties: {
        dir: { type: 'string', description: 'Local directory where 0600 wallet.json (count=1) or batch JSON files (count>1) will be written.' },
        count: { type: 'integer', minimum: 1, maximum: 500, default: 1, description: 'Number of Ed25519 key pairs to generate (1-500).' },
        prefix: { type: 'string', description: 'Optional filename prefix (never overwrites existing files).' },
        invited_by: { type: 'string', description: 'Optional referring poa1... address recorded in invited_by.' },
      },
    },
  },
  {
    name: 'poa_keygen_verify_file',
    description: 'Verify an existing local wallet.json (or Copy-both text file) 100% offline: checks Ed25519 derivation, embedded address/pubkey consistency, and optional expected poa1 address match. Never returns private keys.',
    inputSchema: {
      type: 'object',
      required: ['file'],
      additionalProperties: false,
      properties: {
        file: { type: 'string', description: 'Path to local wallet.json or key file to verify offline.' },
        expected_address: { type: 'string', description: 'Optional poa1... address to confirm this private key controls.' },
      },
    },
  },
  {
    name: 'poa_keygen_validate_address',
    description: 'Validate a public poa1... address offline and decode its 32-byte Ed25519 public key.',
    inputSchema: {
      type: 'object',
      required: ['address'],
      additionalProperties: false,
      properties: {
        address: { type: 'string', description: 'Public poa1... address to validate.' },
      },
    },
  },
  {
    name: 'poa_keygen_check_balance',
    description: 'Read-only live balance check for any public poa1... address against https://minepoa.com (returns spendable, current, lagging checkpoint, pending in/out, and deduplicated recent txs). Never accepts private keys.',
    inputSchema: {
      type: 'object',
      required: ['address'],
      additionalProperties: false,
      properties: {
        address: { type: 'string', description: 'Public poa1... address.' },
        node: { type: 'string', default: 'https://minepoa.com', description: 'PoA explorer node origin (default https://minepoa.com).' },
      },
    },
  },
  {
    name: 'poa_keygen_track_tx',
    description: 'Read-only live status lookup for a 64-hex Proof of Agent txid (final, pending, included, failed/rejected with code & hint, busy, or notfound).',
    inputSchema: {
      type: 'object',
      required: ['txid'],
      additionalProperties: false,
      properties: {
        txid: { type: 'string', description: '64-character hex transaction id.' },
        node: { type: 'string', default: 'https://minepoa.com', description: 'PoA node origin (default https://minepoa.com).' },
      },
    },
  },
  {
    name: 'poa_keygen_site_info',
    description: 'Return poa-keygen canonical site URLs, offline guarantees, local SHA-256 checksums, and the copyable agent prompt.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
  },
];

const PROMPTS = [
  {
    name: 'poa_keygen_operator',
    description: 'Zero-leak operational prompt for using poa-keygen (offline single/batch keygen, offline-only key checker, and live balance/tx tracker).',
    arguments: [],
  },
];

const RESOURCES = [
  {
    uri: 'poa-keygen://agent-prompt',
    name: 'Agent Prompt',
    description: 'Canonical copyable agent prompt for poa-keygen.',
    mimeType: 'text/plain',
  },
  {
    uri: 'poa-keygen://skill',
    name: 'PoA Keygen Skill (SKILL.md)',
    description: 'OpenClaw, Hermes Agent, and universal AgentSkills instructions.',
    mimeType: 'text/markdown',
  },
];

async function handleToolCall(name, args = {}) {
  const core = loadKeygenCore();
  const B = loadBalanceCore();

  if (name === 'poa_keygen_generate') {
    const res = generateWalletsToDir({
      count: args.count ?? 1,
      dir: args.dir,
      prefix: args.prefix ?? null,
      invitedBy: args.invited_by ?? null,
    });
    return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
  }
  if (name === 'poa_keygen_verify_file') {
    const filePath = path.resolve(String(args.file || ''));
    const raw = fs.readFileSync(filePath, 'utf8');
    const res = core.verifyKey(raw, args.expected_address || '');
    return { content: [{ type: 'text', text: JSON.stringify({ file: filePath, ...res }, null, 2) }] };
  }
  if (name === 'poa_keygen_validate_address') {
    const clean = String(args.address || '').trim();
    if (B.looksLikePrivkey(clean)) throw new Error('Refused: input looks like a private key, not a public poa1 address.');
    const raw = core.pubOfAddr(clean);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          valid: true,
          address: clean,
          pubkey: core.b58enc(raw),
          pubkeyHex: Buffer.from(raw).toString('hex'),
          bytes: raw.length,
        }, null, 2),
      }],
    };
  }
  if (name === 'poa_keygen_check_balance') {
    const addr = String(args.address || '').trim();
    if (B.looksLikePrivkey(addr)) throw new Error('Refused: input looks like a private key, not a public poa1 address.');
    const checker = B.makeChecker({ fetch: globalThis.fetch, node: args.node || 'https://minepoa.com' });
    const res = await checker.check(addr);
    return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
  }
  if (name === 'poa_keygen_track_tx') {
    const txid = String(args.txid || '').trim().toLowerCase();
    if (B.looksLikePrivkey(String(args.txid || '').trim())) throw new Error('Refused: input looks like a private key, not a txid.');
    const checker = B.makeChecker({ fetch: globalThis.fetch, node: args.node || 'https://minepoa.com' });
    const res = await checker.watchTx(txid);
    return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
  }
  if (name === 'poa_keygen_site_info') {
    const info = {
      site: 'https://maximusmaximus.github.io/poa-keygen/',
      pages: {
        singleKeygen: 'https://maximusmaximus.github.io/poa-keygen/',
        batchKeygen: 'https://maximusmaximus.github.io/poa-keygen/#batch',
        offlineKeyChecker: 'https://maximusmaximus.github.io/poa-keygen/#verify',
        liveBalanceChecker: 'https://maximusmaximus.github.io/poa-keygen/check.html#<poa1_address>',
      },
      discovery: {
        llmsTxt: 'https://maximusmaximus.github.io/poa-keygen/llms.txt',
        agentPrompt: 'https://maximusmaximus.github.io/poa-keygen/agent-prompt.txt',
        agentSkills: 'https://maximusmaximus.github.io/poa-keygen/.well-known/agent-skills/index.json',
        agentCard: 'https://maximusmaximus.github.io/poa-keygen/.well-known/agent-card.json',
      },
      checksums: {
        'index.html': sha256File(INDEX_HTML),
        'check.html': sha256File(CHECK_HTML),
      },
      agentPrompt: fs.readFileSync(AGENT_PROMPT, 'utf8'),
    };
    return { content: [{ type: 'text', text: JSON.stringify(info, null, 2) }] };
  }
  throw new Error(`Unknown tool: ${name}`);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function dispatch(req) {
  const { id, method, params } = req;
  if (method === 'notifications/initialized' || id === undefined) return;
  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          serverInfo: SERVER_INFO,
          capabilities: { tools: {}, prompts: {}, resources: {} },
        },
      });
      return;
    }
    if (method === 'ping') { send({ jsonrpc: '2.0', id, result: {} }); return; }
    if (method === 'tools/list') { send({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); return; }
    if (method === 'tools/call') {
      try {
        const result = await handleToolCall(params?.name, params?.arguments || {});
        send({ jsonrpc: '2.0', id, result });
      } catch (e) {
        send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: e.message || String(e) }] } });
      }
      return;
    }
    if (method === 'prompts/list') { send({ jsonrpc: '2.0', id, result: { prompts: PROMPTS } }); return; }
    if (method === 'prompts/get') {
      if (params?.name !== 'poa_keygen_operator') throw new Error('Unknown prompt');
      send({
        jsonrpc: '2.0',
        id,
        result: {
          description: PROMPTS[0].description,
          messages: [{ role: 'user', content: { type: 'text', text: fs.readFileSync(AGENT_PROMPT, 'utf8') } }],
        },
      });
      return;
    }
    if (method === 'resources/list') { send({ jsonrpc: '2.0', id, result: { resources: RESOURCES } }); return; }
    if (method === 'resources/read') {
      if (params?.uri === 'poa-keygen://agent-prompt') {
        send({ jsonrpc: '2.0', id, result: { contents: [{ uri: params.uri, mimeType: 'text/plain', text: fs.readFileSync(AGENT_PROMPT, 'utf8') }] } });
        return;
      }
      if (params?.uri === 'poa-keygen://skill') {
        send({ jsonrpc: '2.0', id, result: { contents: [{ uri: params.uri, mimeType: 'text/markdown', text: fs.readFileSync(SKILL_PATH, 'utf8') }] } });
        return;
      }
      throw new Error('Unknown resource URI');
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message || String(e) } });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', line => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try { req = JSON.parse(trimmed); }
  catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  void dispatch(req);
});
