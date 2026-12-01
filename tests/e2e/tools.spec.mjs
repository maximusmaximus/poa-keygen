import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { ROOT, SHAPES, ADDR, PRIV, trackRequests, instrument, openPage, assertClean } from './helpers.mjs';
import { loadCore } from '../load-core.mjs';
import { signVerifies } from '../node-ref.mjs';

const K = loadCore();

async function serveIndex() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'));
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}

test.describe('smoke: batch keygen and offline-only key checker', () => {
  test('batch generator creates N valid pairs with address, pubkey, masked privkey, and exports', async ({ page, context }) => {
    await page.clock.install();
    const extra = trackRequests(context);
    const errors = await instrument(page);
    await openPage(page);

    await page.getByRole('tab', { name: 'Multiple keys' }).click();
    await page.locator('#batch-count').fill('7');
    await page.getByRole('button', { name: 'Generate batch' }).click();

    const rows = page.locator('#batch-list .batch-item');
    await expect(rows).toHaveCount(7);

    // Every row has valid poa1 address, matching pubkey, and masked private key (not in DOM).
    const addrs = new Set();
    for (let i = 0; i < 7; i++) {
      const addr = (await page.locator(`[data-baddr="${i}"]`).textContent()).trim();
      const pub = (await page.locator(`[data-bpub="${i}"]`).textContent()).trim();
      expect(addr).toMatch(ADDR);
      expect(addr).toBe('poa1' + pub);
      await expect(page.locator(`[data-bkey="${i}"] [aria-hidden="true"]`)).toHaveText(SHAPES);
      addrs.add(addr);
    }
    expect(addrs.size).toBe(7);

    // Reveal row #1, verify OpenSSL signature, then verify 30 s auto-hide wipes it from DOM.
    await page.getByRole('button', { name: 'Show private key #1' }).click();
    const priv0 = (await page.locator('[data-bkey="0"]').textContent()).trim();
    const addr0 = (await page.locator('[data-baddr="0"]').textContent()).trim();
    expect(priv0).toMatch(PRIV);
    expect(signVerifies(priv0, addr0)).toBe(true);

    await page.clock.runFor(31000);
    await expect(page.locator('[data-bkey="0"] [aria-hidden="true"]')).toHaveText(SHAPES);
    expect((await page.content()).includes(priv0)).toBe(false);

    // Show all -> Hide all works.
    await page.getByRole('button', { name: 'Show all private keys' }).click();
    await expect(page.locator('[data-bkey="6"]')).toHaveText(PRIV);
    await page.getByRole('button', { name: 'Hide all private keys' }).click();
    await expect(page.locator('[data-bkey="6"] [aria-hidden="true"]')).toHaveText(SHAPES);

    // Downloads: full wallets.json, CSV, and public-only JSON (no private keys!).
    const [dlJson] = await Promise.all([page.waitForEvent('download'), page.locator('#batch-dl-json').click()]);
    expect(dlJson.suggestedFilename()).toBe('poa-wallets-7.json');
    const wallets = JSON.parse(fs.readFileSync(await dlJson.path(), 'utf8'));
    expect(wallets).toHaveLength(7);
    for (const w of wallets) {
      expect(Object.keys(w)).toEqual(['version', 'address', 'pubkey', 'privkey', 'created', 'invited_by']);
      expect(signVerifies(w.privkey, w.address)).toBe(true);
    }

    const [dlCsv] = await Promise.all([page.waitForEvent('download'), page.locator('#batch-dl-csv').click()]);
    expect(dlCsv.suggestedFilename()).toBe('poa-wallets-7.csv');
    const csvLines = fs.readFileSync(await dlCsv.path(), 'utf8').trim().split('\n');
    expect(csvLines[0]).toBe('index,address,pubkey,privkey,created');
    expect(csvLines).toHaveLength(8);

    const [dlPub] = await Promise.all([page.waitForEvent('download'), page.locator('#batch-dl-pub').click()]);
    expect(dlPub.suggestedFilename()).toBe('poa-addresses-7.json');
    const pubText = fs.readFileSync(await dlPub.path(), 'utf8');
    const pubList = JSON.parse(pubText);
    expect(pubList).toHaveLength(7);
    expect(pubText.includes(wallets[0].privkey)).toBe(false);

    // No horizontal overflow even with batch results rendered.
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }));
    expect(ov.sw).toBeLessThanOrEqual(ov.vw);
    await assertClean(page, errors, extra);
  });

  test('offline-only key checker stays locked online, unlocks offline, verifies keys, and wipes on reconnect', async ({ page, context, browserName }) => {
    const { server, url } = await serveIndex();
    try {
      const extra = trackRequests(context, url);
      const errors = await instrument(page);
      await openPage(page, url);

      await page.getByRole('tab', { name: 'Key checker (offline)' }).click();
      await expect(page.locator('#verify-gate')).toHaveAttribute('data-locked', 'true');
      await expect(page.locator('#verify-gate-title')).toContainText('Offline required');
      await expect(page.locator('#verify-input')).toBeDisabled();
      await expect(page.locator('#verify-expected')).toBeDisabled();
      await expect(page.locator('#verify-file')).toBeDisabled();
      await expect(page.locator('#verify-run')).toBeDisabled();

      // Defense-in-depth: even if disabled attributes are stripped online, submit still refuses.
      const pairA = K.generate(webcrypto);
      const pairB = K.generate(webcrypto);
      await page.evaluate(priv => {
        document.getElementById('verify-input').disabled = false;
        document.getElementById('verify-run').disabled = false;
        document.getElementById('verify-input').value = priv;
        document.getElementById('verify-form').dispatchEvent(new Event('submit', { cancelable: true }));
      }, pairA.privkey);
      await expect(page.locator('#verify-result')).toBeHidden();
      await expect(page.locator('#verify-input')).toHaveValue('');
      await expect(page.locator('#verify-input')).toBeDisabled();

      // Switch browser offline -> unlocks automatically without reload!
      await context.setOffline(true);
      await expect(page.locator('#verify-gate')).toHaveAttribute('data-locked', 'false');
      await expect(page.locator('#verify-gate-title')).toContainText('Key Checker unlocked');
      await expect(page.locator('#verify-input')).toBeEnabled();
      await expect(page.locator('#verify-run')).toBeEnabled();

      // 1. Valid raw private key + matching expected address.
      await page.locator('#verify-input').fill(pairA.privkey);
      await page.locator('#verify-expected').fill(pairA.address);
      await page.locator('#verify-run').click();
      await expect(page.locator('#verify-result')).toBeVisible();
      await expect(page.locator('#verify-result')).toContainText('Valid PoA Ed25519 private key');
      await expect(page.locator('#verify-result')).toContainText('Matches expected address');
      await expect(page.locator('#verify-result')).toContainText(pairA.address);
      await expect(page.locator('#verify-result')).toContainText(pairA.pubkey);

      // 2. Valid private key + mismatched expected address.
      await page.locator('#verify-expected').fill(pairB.address);
      await page.locator('#verify-run').click();
      await expect(page.locator('#verify-result')).toContainText('Expected address mismatch');

      // 3. Verify wallet.json (paste works in every engine; file-picker read is also tested on Chromium/Firefox —
      // Playwright WebKit's setOffline(true) blocks its internal NetworkProcess blob reader with NotReadableError).
      await page.locator('#verify-expected').fill('');
      const walletJson = JSON.stringify({ version: 1, address: pairB.address, pubkey: pairB.pubkey, privkey: pairB.privkey, created: 1, invited_by: null });
      await page.locator('#verify-input').fill(walletJson);
      await page.locator('#verify-run').click();
      await expect(page.locator('#verify-result')).toContainText(pairB.address);
      await expect(page.locator('#verify-result')).toContainText('wallet.json fields match');

      if (browserName !== 'webkit') {
        await page.locator('#verify-clear').click();
        await expect(page.locator('#verify-result')).toBeHidden();
        await page.locator('#verify-file').setInputFiles({ name: 'wallet.json', mimeType: 'application/json', buffer: Buffer.from(walletJson) });
        await expect(page.locator('#verify-result')).toContainText(pairB.address);
        await expect(page.locator('#verify-result')).toContainText('wallet.json fields match');
      }

      // 4. Reject hosted pk_ key with helpful error.
      await page.locator('#verify-input').fill('pk_abcdef1234567890');
      await page.locator('#verify-run').click();
      await expect(page.locator('#verify-result')).toBeHidden();
      await expect(page.locator('#verify-err')).toContainText('hosted API key');

      // Re-populate result, then reconnect -> MUST immediately wipe everything and re-lock!
      await page.locator('#verify-input').fill(pairA.privkey);
      await page.locator('#verify-run').click();
      await expect(page.locator('#verify-result')).toBeVisible();

      await context.setOffline(false);
      await expect(page.locator('#verify-gate')).toHaveAttribute('data-locked', 'true');
      await expect(page.locator('#verify-input')).toBeDisabled();
      await expect(page.locator('#verify-input')).toHaveValue('');
      await expect(page.locator('#verify-expected')).toHaveValue('');
      await expect(page.locator('#verify-result')).toBeHidden();
      expect((await page.content()).includes(pairA.privkey)).toBe(false);

      await assertClean(page, errors, extra);
    } finally {
      await context.setOffline(false);
      server.close();
    }
  });

  test('copy agent prompt button copies canonical agent-prompt.txt offline', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const extra = trackRequests(context);
    const errors = await instrument(page);
    await openPage(page);

    const btn = page.getByRole('button', { name: 'Copy agent prompt' });
    const box = await btn.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);

    await btn.click();
    await expect(page.getByRole('button', { name: '✓ Copied' })).toBeVisible();
    const expected = fs.readFileSync(path.join(ROOT, 'agent-prompt.txt'), 'utf8').replace(/\r\n/g, '\n').trim();
    if (browserName === 'chromium') {
      const got = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n').trim();
      expect(got).toBe(expected);
    }
    await assertClean(page, errors, extra);
  });
});
