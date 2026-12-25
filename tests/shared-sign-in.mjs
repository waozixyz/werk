// make -j1 web && unshare -rn sh -c 'ip link set lo up && exec 3<"$TMPDIR" && TMPDIR=/proc/$$/fd/3 node tests/shared-sign-in.mjs'
// Browser requests never leave this test. Use the real hub, bridge and Werkzeug build.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from '../../../ziran/node_modules/playwright-core/index.mjs';
import { ml_dsa44 } from '../../../ziran/node_modules/@noble/post-quantum/ml-dsa.js';

const werk = 'https://werk.waozi.xyz';
const account = 'https://account.waozi.xyz';
const peer = 'https://dew.waozi.xyz';
const hub = new URL('../../website/account/', import.meta.url);
const build = new URL('../build/', import.meta.url);
const policy = (await readFile(new URL('_headers', hub), 'utf8'))
  .match(/^\/hub\n  Content-Security-Policy: (.+)$/m)[1];
function fixture(name) {
  const { publicKey, secretKey } = ml_dsa44.keygen();
  const owner = createHash('sha256').update(publicKey).digest('hex');
  const key = ['account-key-v1', 'algorithm=ML-DSA-44', `public_id=${owner}`,
    `public_key=${Buffer.from(publicKey).toString('hex')}`,
    `private_key=${Buffer.from(secretKey).toString('hex')}`, ''].join('\n');
  const profile = JSON.stringify({ version: 1, owner_id: owner, name,
    nodes: ['https://api.waozi.xyz'], preferred: 0 });
  return { owner, key, profile };
}
const cancelled = fixture('Iris Test');
const alice = fixture('Orchid Test');
const bob = fixture('Peony Test');
const env = { ...process.env, HARMONY_DESKTOP_RECOVERY: '0' };
for (const k of ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS']) delete env[k];
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', env, headless: true,
  args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  context.setDefaultTimeout(8000);
  let requests = 0;
  let offline = false;
  await context.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (offline && origin === account) return route.abort();
    if (origin === account && pathname === '/hub') return route.fulfill({
      body: await readFile(new URL('hub.html', hub)), contentType: 'text/html',
      headers: { 'Content-Security-Policy': policy } });
    if (origin === account && pathname === '/share.js') return route.fulfill({
      body: await readFile(new URL('share.js', hub)), contentType: 'text/javascript' });
    if (origin === peer) return route.fulfill({ contentType: 'text/html',
      body: `<body><script src="${account}/share.js"></script></body>` });
    if (origin === werk && /^\/werkzeug-web[\w.-]+$/.test(pathname)) {
      const type = pathname.endsWith('.html') ? 'text/html' : pathname.endsWith('.wasm')
        ? 'application/wasm' : pathname.endsWith('.zx') ? 'application/octet-stream' : 'text/javascript';
      return route.fulfill({ body: await readFile(new URL(pathname.slice(1), build)), contentType: type });
    }
    if (origin === 'https://api.waozi.xyz') requests++;
    return route.abort();
  });
  const source = await context.newPage();
  await source.goto(peer);
  assert.ok(await source.evaluate(async () => (await WaoziAccount.load(3000)).available));
  const shareFixture = async data => {
    const ok = await source.evaluate(async ({ owner, key, profile }) => {
      if (!(await WaoziAccount.share(key, owner, false))?.ok) return false;
      const frame = document.querySelector('iframe').contentWindow;
      return new Promise(resolve => {
        const timer = setTimeout(() => resolve(false), 3000);
        function receive(event) {
          if (event.origin !== 'https://account.waozi.xyz' || event.source !== frame || event.data.id !== 'fixture') return;
          clearTimeout(timer);
          removeEventListener('message', receive);
          resolve(event.data.ok);
        }
        addEventListener('message', receive);
        frame.postMessage({ type: 'profile', id: 'fixture', owner, profile }, 'https://account.waozi.xyz');
      });
    }, data);
    assert.ok(ok);
  };
  await shareFixture(cancelled);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.name));
  const open = async () => {
    await page.goto(werk + '/werkzeug-web.html');
    await page.locator('#werk-profile').click({ timeout: 20000 });
    if (!offline) await page.waitForSelector('iframe[title="Waozi sign-in"]', { state: 'attached' });
  };
  // Keep the recovery document inside the test page. Return only comparisons.
  const stored = (expected, temporary = false, seed = false) => page.evaluate(
    async ({ expected, temporary, seed }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('ziran-documents');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const tx = db.transaction('documents', seed ? 'readwrite' : 'readonly');
        const docs = tx.objectStore('documents');
        const id = name => `ziran:entity:document:${name}`;
        const markers = JSON.stringify({ version: 1, accounts: [expected?.owner], joins: [] });
        if (seed) {
          const put = (name, text) => docs.put({ key: id(name), namespace: 'entity', name, text });
          put('account.key', expected.key);
          if (temporary) put('account-temporary.json', markers);
        }
        const selection = docs.get(id('account.key'));
        const flags = docs.get(id('account-temporary.json'));
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
        return (expected ? selection.result?.text === expected.key : !selection.result) &&
          (!temporary || flags.result?.text === markers);
      } finally { db.close(); }
    }, { expected, temporary, seed });
  const saves = write => page.evaluate(async write => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('/pass-data');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction('FILE_DATA', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('FILE_DATA');
      const paths = ['/pass-data/apps/pass/profiles.tsv', '/pass-data/records/auth.txt'];
      const reads = paths.map((path, i) => {
        if (write) store.put({ timestamp: new Date(), mode: 0o100600,
          contents: new TextEncoder().encode(`local fixture ${i}`) }, path);
        return store.get(path);
      });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      return reads.every((r, i) => r.result && new TextDecoder().decode(r.result.contents) === `local fixture ${i}`);
    } finally { db.close(); }
  }, write);
  const signOut = async () => {
    await page.locator('#entity-sign-out').click();
    await page.locator('#entity-server-sign-out').click();
    await page.locator('#entity-sign-in').waitFor();
  };
  const offer = page.getByRole('button', { name: /^Continue as / });
  const first = page.getByRole('button', { name: 'Continue as Orchid Test', exact: true });
  const second = page.getByRole('button', { name: 'Continue as Peony Test', exact: true });
  const guest = async () => {
    assert.ok(await stored(null), 'shared account selected before confirmation');
    assert.ok(await saves(false), 'local records changed');
    assert.equal(requests, 0, 'preview contacted the account server');
  };
  const hubHas = data => source.evaluate(async owner =>
    (await WaoziAccount.load(1000)).owner === owner, data.owner);
  // Span three 250 ms account polls when checking that nothing changes.
  const observe = () => page.waitForTimeout(800);
  const forget = data => source.evaluate(async owner =>
    (await WaoziAccount.share('', owner, false))?.ok, data.owner);
  const withdraw = data => source.evaluate(async ({ key, owner }) =>
    (await WaoziAccount.withdraw(key, owner))?.ok, data);
  await open();
  await page.getByRole('button', { name: 'Continue as Iris Test', exact: true }).waitFor();
  assert.ok(await saves(true));
  await guest();
  await page.locator('#entity-shared-dismiss').click();
  await offer.waitFor({ state: 'hidden' });
  await observe();
  assert.equal(await offer.count(), 0);
  assert.ok(await hubHas(cancelled));
  await guest();
  await shareFixture(bob);
  await second.waitFor();
  // Click after the bridge receives withdrawal, before the next UI refresh.
  await page.evaluate(() => {
    const frame = document.querySelector('iframe[title="Waozi sign-in"]').contentWindow;
    addEventListener('message', function stale(event) {
      if (event.origin !== 'https://account.waozi.xyz' || event.source !== frame ||
          event.data?.type !== 'changed' || event.data.key) return;
      removeEventListener('message', stale);
      const button = document.querySelector('#entity-shared-accept');
      window.staleClick = !!button;
      button?.click();
    });
  });
  assert.ok(await withdraw(bob));
  await offer.waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(() => window.staleClick));
  await guest();
  await shareFixture(alice);
  await first.waitFor();
  await shareFixture(bob);
  await second.waitFor();
  assert.equal(await first.count(), 0);
  assert.ok(await forget(bob));
  await offer.waitFor({ state: 'hidden' });
  await guest();
  console.log('Guest preview, cancellation, replacement, withdrawal and sign-out passed');

  await shareFixture(alice);
  await first.click();
  await page.locator('#entity-sign-out').waitFor();
  assert.ok(await stored(alice));
  assert.ok(await forget(alice));
  await page.locator('#entity-sign-in').waitFor();
  assert.ok(await stored(null));
  assert.ok(await saves(false));
  console.log('Matching sign-out from another tab passed');

  await shareFixture(alice);
  await first.click();
  await page.locator('#entity-sign-out').waitFor();
  assert.ok(await stored(alice));
  assert.ok(await saves(false));
  await shareFixture(bob);
  await observe();
  assert.ok(await stored(alice), 'hub replaced an existing account');
  assert.ok(await hubHas(bob), 'accepting an offer overwrote a newer hub selection');
  assert.equal(await offer.count(), 0);
  await signOut();
  assert.ok(await stored(null));
  assert.ok(await saves(false));
  await second.waitFor();
  await second.click();
  await page.locator('#entity-sign-out').waitFor();
  assert.ok(await stored(bob));
  await signOut();
  await source.waitForFunction(async owner => {
    const result = await WaoziAccount.load(1000);
    return result.available && result.signed_out === owner && !result.key && !result.profile;
  }, bob.owner);
  assert.ok(await stored(null));
  assert.ok(await saves(false));
  console.log('Explicit sign-in, existing account protection and matching hub logout passed');

  offline = true;
  await open();
  await page.locator('#entity-sign-in').waitFor();
  assert.equal(await offer.count(), 0);
  assert.ok(await stored(null));
  assert.ok(await saves(false));
  assert.ok(await stored(alice, true, true));
  offline = false;
  await shareFixture(bob);
  await open();
  await page.waitForFunction(async () => (await WaoziAccount.load(1000)).available);
  await observe();
  assert.ok(await stored(alice, true), 'temporary selection changed');
  assert.ok(await hubHas(bob), 'temporary selection changed the hub');
  assert.equal(await offer.count(), 0);
  assert.ok(await saves(false));
  assert.deepEqual(errors, []);
  console.log('Unavailable hub, temporary selection and local Pass/Auth data passed');
} finally {
  await browser.close();
}
