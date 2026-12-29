// Run after make site, using the isolated browser command in shared-sign-in.mjs.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { launchBrowser, werk } from './web-host.mjs';

const unzip = promisify(execFile);
const zip = 'build/werkzeug-site.zip';
const files = new Set((await unzip('unzip', ['-Z1', zip])).stdout.trim().split('\n'));
const browser = await launchBrowser();
try {
  const context = await browser.newContext();
  context.setDefaultTimeout(20000);
  const errors = [];
  let blockRuntime = true;
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await context.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== werk) return route.abort();
    const file = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
    if (blockRuntime && file.endsWith('/werkzeug-web.js')) return route.abort();
    if (file.endsWith('/werkzeug-web.js')) await gate;
    if (file === 'icons/icon-192.png') return route.abort();
    if (!files.has(file)) return route.fulfill({ status: 404 });
    const { stdout } = await unzip('unzip', ['-p', zip, file], { encoding: 'buffer', maxBuffer: 25 * 1024 ** 2 });
    const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm',
      css: 'text/css', webp: 'image/webp', png: 'image/png', woff2: 'font/woff2' };
    await route.fulfill({ body: stdout, contentType: types[file.split('.').pop()] || 'application/octet-stream' });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  // Simulate a first visit before any working runtime can be cached.
  await page.goto(`${werk}/app/`);
  await page.getByText('Werkzeug could not load. Reload to try again.', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  blockRuntime = false;
  // A missing decorative icon must never report a failed calculator launch.
  await page.goto(`${werk}/app/?arg=--app=calculator`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('#startup img')?.complete);
  assert.equal(await page.locator('#startup span').innerText(), 'Werkzeug');
  resume();
  await page.locator('.calc-expression').waitFor();
  for (const name of ['2', '+', '3', '=']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  assert.equal(await page.locator('.calc-expression').innerText(), '5');
  await page.getByText('Scientific', { exact: true }).click();
  await page.locator('.calc-angle').waitFor();
  await page.goto(werk);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    if (process.env.WERK_PREVIEW) await page.screenshot({ path: `build/home-${width}.png`, fullPage: true });
  }
  const links = await page.locator('#tools a').evaluateAll(items => items.map(a => a.href));
  const tools = ['Auth', 'Calculator', 'Calendar', 'Clock', 'Pass', 'Workbook'];
  assert.equal(links.length, tools.length);
  for (const name of tools) {
    const href = `${werk}/app/?arg=--app=${name.toLowerCase()}`;
    assert.ok(links.includes(href), `Missing ${name} link`);
    await page.goto(href);
    await page.locator('.werk-tool-title').filter({ hasText: name }).waitFor();
    await page.locator('#startup').waitFor({ state: 'hidden' });
    await page.locator('#werk-back').click();
    await page.locator('#werk-dashboard').waitFor();
    assert.deepEqual(errors, []);
    console.log(name, 'opened and returned Home');
  }
  await page.goto(`${werk}/?mini`);
  await page.locator('.werk-mini').waitFor();
  assert.ok(new URL(page.url()).searchParams.getAll('arg').includes('--mini'));
  await context.setOffline(true);
  await page.locator('#werk-mini-workbook').click();
  await page.locator('#wb-grid').waitFor();
  await context.setOffline(false);
  console.log('Mini redirect and startup failure message passed');
} finally {
  await browser.close();
}
