import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { ROOT } from '../load-core.mjs';
import { signVerifies } from '../node-ref.mjs';
import { expectedSkillsIndex, extractHtmlPrompt } from '../../scripts/sync-agentic.mjs';

const CLI = path.join(ROOT, 'bin', 'poa-keygen-cli.mjs');
const MCP = path.join(ROOT, 'bin', 'mcp-server.mjs');
const norm = s => s.replace(/\r\n?/g, '\n');

test('agentic discovery files, schemas, skills, and digests are valid and in sync', () => {
  assert.ok(fs.existsSync(path.join(ROOT, '.nojekyll')), '.nojekyll required for GitHub Pages .well-known serving');
  for (const rel of [
    'llms.txt', 'AGENTS.md', 'agent-prompt.txt', 'SECURITY.md',
    'skills/poa-keygen/SKILL.md', 'skills/poa-keygen/openclaw.json', 'skills/poa-keygen/hermes.yaml',
    '.well-known/agent.json', '.well-known/agent-card.json', '.well-known/security.txt',
    '.well-known/agent-skills/index.json', '.well-known/agent-skills/poa-keygen/SKILL.md',
    'schemas/wallet.v1.schema.json', 'schemas/batch-wallets.v1.schema.json',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
  }

  // Parse all JSON manifests & schemas.
  for (const rel of [
    'skills/poa-keygen/openclaw.json',
    '.well-known/agent.json',
    '.well-known/agent-card.json',
    '.well-known/agent-skills/index.json',
    'schemas/wallet.v1.schema.json',
    'schemas/batch-wallets.v1.schema.json',
  ]) {
    const obj = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    assert.equal(typeof obj, 'object');
  }

  // Verify SKILL.md frontmatter + exact mirror + SHA-256 digest in .well-known/agent-skills/index.json.
  const skill = norm(fs.readFileSync(path.join(ROOT, 'skills/poa-keygen/SKILL.md'), 'utf8'));
  assert.match(skill, /^---\nname: poa-keygen\ndescription: /);
  assert.match(skill, /openclaw/i);
  assert.match(skill, /hermes/i);
  const mirror = norm(fs.readFileSync(path.join(ROOT, '.well-known/agent-skills/poa-keygen/SKILL.md'), 'utf8'));
  assert.equal(mirror, skill);
  const indexText = norm(fs.readFileSync(path.join(ROOT, '.well-known/agent-skills/index.json'), 'utf8'));
  assert.equal(indexText, expectedSkillsIndex(skill));

  // Verify embedded agent prompt in index.html matches agent-prompt.txt verbatim.
  const promptText = norm(fs.readFileSync(path.join(ROOT, 'agent-prompt.txt'), 'utf8')).trim();
  const htmlPrompt = extractHtmlPrompt(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  assert.equal(htmlPrompt, promptText);
});

test('CLI: generate (single + batch), verify, validate, checksums, prompt, and zero-leak guard', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'poa-keygen-cli-'));
  try {
    // 1. Single generate writes wallet.json and never prints privkey to stdout.
    const singleDir = path.join(tmp, 'single');
    const out1 = execFileSync(process.execPath, [CLI, 'generate', '--dir', singleDir, '--count', '1'], { encoding: 'utf8' });
    const res1 = JSON.parse(out1);
    assert.equal(res1.count, 1);
    assert.equal(res1.accounts.length, 1);
    const walletPath = path.join(singleDir, 'wallet.json');
    const w = JSON.parse(fs.readFileSync(walletPath, 'utf8'));
    assert.equal(w.address, res1.accounts[0].address);
    assert.equal(w.pubkey, res1.accounts[0].pubkey);
    assert.ok(signVerifies(w.privkey, w.address));
    assert.equal(out1.includes(w.privkey), false, 'CLI stdout must never leak privkey');

    // 2. Batch generate (N=5) writes poa-wallets-5.json and poa-addresses-5.json without leaking privkeys.
    const batchDir = path.join(tmp, 'batch');
    const outB = execFileSync(process.execPath, [CLI, 'generate', '--dir', batchDir, '--count', '5'], { encoding: 'utf8' });
    const resB = JSON.parse(outB);
    assert.equal(resB.count, 5);
    assert.equal(resB.accounts.length, 5);
    const wallets = JSON.parse(fs.readFileSync(path.join(batchDir, 'poa-wallets-5.json'), 'utf8'));
    const pubList = JSON.parse(fs.readFileSync(path.join(batchDir, 'poa-addresses-5.json'), 'utf8'));
    assert.equal(wallets.length, 5);
    assert.equal(pubList.length, 5);
    for (const item of wallets) {
      assert.ok(signVerifies(item.privkey, item.address));
      assert.equal(outB.includes(item.privkey), false, 'batch stdout must never leak privkey');
      assert.equal(JSON.stringify(pubList).includes(item.privkey), false, 'public file must never contain privkey');
    }

    // 3. Verify --file passes on matching wallet and exits 2 on mismatched --expect.
    const outV = execFileSync(process.execPath, [CLI, 'verify', '--file', walletPath, '--expect', w.address], { encoding: 'utf8' });
    const resV = JSON.parse(outV);
    assert.equal(resV.valid, true);
    assert.equal(resV.consistent, true);
    assert.equal(resV.address, w.address);
    assert.equal(outV.includes(w.privkey), false);

    let mismatchCode = 0;
    try {
      execFileSync(process.execPath, [CLI, 'verify', '--file', walletPath, '--expect', wallets[0].address], { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) { mismatchCode = e.status; }
    assert.equal(mismatchCode, 2, 'mismatched --expect should exit 2');

    // 4. Verify refuses positional private key on CLI argv.
    assert.throws(
      () => execFileSync(process.execPath, [CLI, 'verify', w.privkey], { encoding: 'utf8', stdio: 'pipe' }),
      /Refusing private key on CLI argv/
    );

    // 5. Validate, checksums, and prompt work offline.
    const outVal = JSON.parse(execFileSync(process.execPath, [CLI, 'validate', w.address], { encoding: 'utf8' }));
    assert.equal(outVal.valid, true);
    assert.equal(outVal.pubkey, w.pubkey);
    assert.equal(outVal.bytes, 32);

    const outSum = JSON.parse(execFileSync(process.execPath, [CLI, 'checksums'], { encoding: 'utf8' }));
    assert.equal(outSum['index.html'], crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'index.html'))).digest('hex'));
    assert.equal(outSum['check.html'], crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'check.html'))).digest('hex'));

    const outPrompt = execFileSync(process.execPath, [CLI, 'prompt'], { encoding: 'utf8' });
    assert.equal(norm(outPrompt).trim(), norm(fs.readFileSync(path.join(ROOT, 'agent-prompt.txt'), 'utf8')).trim());
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('MCP stdio server: initialize, list tools/prompts/resources, generate & verify with zero key leakage', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'poa-keygen-mcp-'));
  const child = spawn(process.execPath, [MCP], { stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map();
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const resolve = pending.get(msg.id);
      if (resolve) { pending.delete(msg.id); resolve(msg); }
    }
  });
  let seq = 0;
  const rpc = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    const t = setTimeout(() => reject(new Error('MCP timeout for ' + method)), 5000);
    pending.set(id, msg => { clearTimeout(t); resolve(msg); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });

  try {
    const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } });
    assert.equal(init.result.serverInfo.name, 'poa-keygen');

    const tools = await rpc('tools/list');
    assert.deepEqual(tools.result.tools.map(t => t.name), [
      'poa_keygen_generate', 'poa_keygen_verify_file', 'poa_keygen_validate_address',
      'poa_keygen_check_balance', 'poa_keygen_track_tx', 'poa_keygen_site_info',
    ]);

    const prompts = await rpc('prompts/list');
    assert.equal(prompts.result.prompts[0].name, 'poa_keygen_operator');

    const resources = await rpc('resources/list');
    assert.equal(resources.result.resources.length, 2);
    const readPrompt = await rpc('resources/read', { uri: 'poa-keygen://agent-prompt' });
    assert.match(readPrompt.result.contents[0].text, /poa-keygen/);

    // Generate 3 keys via MCP -> written to disk, ZERO private keys in MCP response.
    const genResp = await rpc('tools/call', { name: 'poa_keygen_generate', arguments: { dir: tmp, count: 3 } });
    assert.ok(!genResp.result.isError);
    const genRaw = genResp.result.content[0].text;
    const genData = JSON.parse(genRaw);
    assert.equal(genData.count, 3);
    assert.equal(genData.accounts.length, 3);
    const wallets = JSON.parse(fs.readFileSync(path.join(tmp, 'poa-wallets-3.json'), 'utf8'));
    for (const w of wallets) {
      assert.ok(signVerifies(w.privkey, w.address));
      assert.equal(genRaw.includes(w.privkey), false, 'MCP response must NEVER contain privkey');
    }

    // Generate 1 key and verify via poa_keygen_verify_file -> zero privkey in MCP response.
    const oneDir = path.join(tmp, 'one');
    await rpc('tools/call', { name: 'poa_keygen_generate', arguments: { dir: oneDir, count: 1 } });
    const wOne = JSON.parse(fs.readFileSync(path.join(oneDir, 'wallet.json'), 'utf8'));
    const verResp = await rpc('tools/call', {
      name: 'poa_keygen_verify_file',
      arguments: { file: path.join(oneDir, 'wallet.json'), expected_address: wOne.address },
    });
    const verRaw = verResp.result.content[0].text;
    const verData = JSON.parse(verRaw);
    assert.equal(verData.valid, true);
    assert.equal(verData.consistent, true);
    assert.equal(verData.expectedAddressMatch, true);
    assert.equal(verRaw.includes(wOne.privkey), false, 'verify MCP response must NEVER contain privkey');

    // Validate address + refuse privkey passed to validate_address.
    const valOk = await rpc('tools/call', { name: 'poa_keygen_validate_address', arguments: { address: wOne.address } });
    assert.equal(JSON.parse(valOk.result.content[0].text).pubkey, wOne.pubkey);
    const valBad = await rpc('tools/call', { name: 'poa_keygen_validate_address', arguments: { address: wOne.privkey } });
    assert.equal(valBad.result.isError, true);

    const infoResp = await rpc('tools/call', { name: 'poa_keygen_site_info', arguments: {} });
    const info = JSON.parse(infoResp.result.content[0].text);
    assert.equal(info.site, 'https://maximusmaximus.github.io/poa-keygen/');
    assert.match(info.checksums['index.html'], /^[0-9a-f]{64}$/);
  } finally {
    child.stdin.end();
    child.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
