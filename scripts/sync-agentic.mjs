#!/usr/bin/env node
// Keeps .well-known/agent-skills/poa-keygen/SKILL.md and .well-known/agent-skills/index.json
// (with exact sha256 digest) in sync with skills/poa-keygen/SKILL.md, and verifies that
// index.html's embedded agent prompt matches agent-prompt.txt.
//
//   node scripts/sync-agentic.mjs         syncs mirror + digest
//   node scripts/sync-agentic.mjs --check exits 1 if out of sync
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_SKILL = path.join(ROOT, 'skills', 'poa-keygen', 'SKILL.md');
const MIRROR_SKILL = path.join(ROOT, '.well-known', 'agent-skills', 'poa-keygen', 'SKILL.md');
const SKILLS_INDEX = path.join(ROOT, '.well-known', 'agent-skills', 'index.json');
const PROMPT_FILE = path.join(ROOT, 'agent-prompt.txt');
const INDEX_HTML = path.join(ROOT, 'index.html');

const norm = s => s.replace(/\r\n?/g, '\n');
const sha256 = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

export function expectedSkillsIndex(skillText) {
  const clean = norm(skillText);
  return JSON.stringify({
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: 'poa-keygen',
        type: 'skill-md',
        description: 'Generate single or batch (1-500) Proof of Agent (PoA) self-custody Ed25519 key pairs offline, verify existing keys/wallet.json offline, and check live read-only poa1 balances and tx statuses via https://maximusmaximus.github.io/poa-keygen/, zero-leak CLI, or stdio MCP. Compatible with OpenClaw, Hermes Agent, Claude Code, Codex, Cursor, and Antigravity.',
        url: 'https://maximusmaximus.github.io/poa-keygen/.well-known/agent-skills/poa-keygen/SKILL.md',
        digest: 'sha256:' + sha256(clean),
      },
    ],
  }, null, 2) + '\n';
}

export function extractHtmlPrompt(html) {
  const m = norm(html).match(/<pre\b[^>]*id="agent-prompt-text"[^>]*>([\s\S]*?)<\/pre>/);
  if (!m) return null;
  return m[1]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const skill = norm(fs.readFileSync(SRC_SKILL, 'utf8'));
  const wantIndex = expectedSkillsIndex(skill);
  const prompt = norm(fs.readFileSync(PROMPT_FILE, 'utf8')).trim();
  const htmlPrompt = extractHtmlPrompt(fs.readFileSync(INDEX_HTML, 'utf8'));

  if (check) {
    let bad = false;
    if (!fs.existsSync(MIRROR_SKILL) || norm(fs.readFileSync(MIRROR_SKILL, 'utf8')) !== skill) {
      console.error('.well-known/agent-skills/poa-keygen/SKILL.md is stale: run `node scripts/sync-agentic.mjs`');
      bad = true;
    }
    if (!fs.existsSync(SKILLS_INDEX) || norm(fs.readFileSync(SKILLS_INDEX, 'utf8')) !== wantIndex) {
      console.error('.well-known/agent-skills/index.json is stale: run `node scripts/sync-agentic.mjs`');
      bad = true;
    }
    if (htmlPrompt !== prompt) {
      console.error('index.html #agent-prompt-text does not match agent-prompt.txt');
      bad = true;
    }
    if (bad) process.exit(1);
    console.log('agentic discovery files and embedded prompt are up to date');
  } else {
    fs.mkdirSync(path.dirname(MIRROR_SKILL), { recursive: true });
    fs.writeFileSync(MIRROR_SKILL, skill, 'utf8');
    fs.writeFileSync(SKILLS_INDEX, wantIndex, 'utf8');
    console.log('Synced .well-known/agent-skills/poa-keygen/SKILL.md and index.json (sha256:' + sha256(skill) + ')');
  }
}
