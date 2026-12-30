// Run after make site with the isolated command from shared-sign-in.mjs.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { launchBrowser } from './web-host.mjs';

const unzip = promisify(execFile);
const zip = process.argv[2] || 'build/werkzeug-site.zip';
const files = new Set((await unzip('unzip', ['-Z1', zip])).stdout.trim().split('\n'));
const portable = !files.has('app/index.html');
const root = portable ? '/nested/' : '/app/';
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm',
  png: 'image/png', webmanifest: 'application/manifest+json' };
const downloads = new Map();
let damagedUpdate = false;
let sentBadBytes = false;
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (portable && !pathname.startsWith(root)) return response.writeHead(404).end();
  const file = pathname.slice(portable ? root.length : 1) + (pathname.endsWith('/') ? 'index.html' : '');
  if (!files.has(file)) return response.writeHead(404).end();
  const { stdout } = await unzip('unzip', ['-p', zip, file], { encoding: 'buffer', maxBuffer: 25 * 1024 ** 2 });
  const immutable = file.includes('runtime/');
  if (!damagedUpdate && /\.(zx|wasm)$/.test(file)) {
    downloads.set(file, (downloads.get(file) || 0) + 1);
    console.log(file, stdout.length, 'bytes sent');
  }
  response.writeHead(200, { 'Content-Type': types[file.split('.').pop()] || 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-store' });
  if (damagedUpdate && pathname.endsWith('/offline.js')) {
    // New runtime URLs must still undergo integrity checks even with a warm HTTP cache.
    response.end(stdout.toString().replace(/^const version = .+;/, 'const version = "damaged";')
      .replace('.wasm"', '.wasm?damaged"'));
  } else if (damagedUpdate && pathname.endsWith('.wasm')) {
    sentBadBytes = true;
    response.end('damaged runtime');
  } else {
    response.end(stdout);
  }
});
const profile = await mkdtemp(`${tmpdir()}/werk-cold-`);
let context;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}${root}`;
  context = await launchBrowser(profile);
  const page = await context.newPage();
  // Seed a stale version and another app's cache before installation.
  await page.goto(url + 'offline.js');
  await page.evaluate(async scope => {
    await caches.open(`werkzeug:${scope}:old`);
    await caches.open('unrelated');
    localStorage.setItem('offline-test', 'preserved');
  }, url);
  await page.goto(url);
  await page.locator('#werk-dashboard').waitFor();
  // Registration now starts after render. Wait for the worker's activate
  // handler to finish deleting the old cache before inspecting its replacement.
  await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(({ active }) => {
      if (active.state === 'activated') return;
      return new Promise((resolve, reject) => {
        active.addEventListener('statechange', () => {
          if (active.state === 'activated') resolve();
          if (active.state === 'redundant') reject(new Error('Offline installation failed'));
        });
      });
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Offline activation timed out')), 15000)),
  ]));
  const session = await context.newCDPSession(page);
  assert.deepEqual((await session.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  const paths = await page.evaluate(async scope => {
    const names = (await caches.keys()).filter(key => key.startsWith(`werkzeug:${scope}:`));
    if (names.length !== 1 || names[0].endsWith(':old')) throw new Error(`Unexpected caches: ${names}`);
    const cache = await caches.open(names[0]);
    return (await cache.keys()).map(request => new URL(request.url).pathname).sort();
  }, url);
  const runtime = [...files].filter(file => file.includes('runtime/') && !file.endsWith('/'));
  const base = portable ? root : '/';
  assert.deepEqual(paths, [root, ...runtime.map(file => base + file), base + 'icons/icon-192.png',
    base + 'icons/icon-512.png', base + 'manifest.webmanifest'].sort());

  const binaries = runtime.filter(file => /\.(zx|wasm)$/.test(file));
  assert.equal(binaries.length, 2);
  for (const file of binaries) assert.equal(downloads.get(file), 1, `Expected one download of ${file}`);

  // A partial update must never replace the working app, even with HTTP 200.
  damagedUpdate = true;
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    registration.addEventListener('updatefound', () => {
      const candidate = registration.installing;
      candidate.onstatechange = () => { window.updateState = candidate.state; };
    }, { once: true });
    await registration.update();
  });
  await page.waitForFunction(() => window.updateState === 'redundant', undefined, { timeout: 15000 });
  assert.ok(sentBadBytes);
  await context.close();
  server.close();
  server.closeAllConnections();
  context = await launchBrowser(profile);
  const cold = await context.newPage();
  const errors = [];
  cold.on('pageerror', error => errors.push(error.message));
  await cold.goto(url);
  await cold.locator('#werk-dashboard').waitFor();
  const start = await cold.evaluate(async () => {
    const manifest = document.querySelector('link[rel="manifest"]').href;
    const data = await (await fetch(manifest)).json();
    return new URL(data.start_url, manifest).href;
  });
  assert.equal(start, url);
  const keys = await cold.evaluate(() => caches.keys());
  assert.ok(keys.includes('unrelated'));
  assert.ok(!keys.includes(`werkzeug:${url}:old`));
  assert.equal(await cold.evaluate(() => localStorage.getItem('offline-test')), 'preserved');
  await cold.goto(url + '?arg=--app=workbook');
  await cold.locator('#wb-grid').waitFor();
  await cold.goto(url + '?arg=--app=pass');
  await cold.locator('[id$="pass-master"]').fill('disposable offline test');
  await cold.locator('[id$="pass-site"]').fill('werk.waozi.xyz');
  await cold.locator('[id$="pass-login"]').fill('offline-test');
  await cold.locator('[id$="pass-generate"]').click();
  await cold.waitForFunction(() => document.querySelector('[id$="pass-result"]')?.value.length > 0);
  assert.deepEqual(errors, []);
  console.log(root, 'rejected a damaged update and reopened Home, Workbook and Pass offline');
} finally {
  await context?.close();
  server.close();
  server.closeAllConnections();
  await rm(profile, { recursive: true, force: true });
}
