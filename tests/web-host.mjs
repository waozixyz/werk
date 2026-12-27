import { readFile } from 'node:fs/promises';
import { chromium } from '../../../ziran/ziran/node_modules/playwright-core/index.mjs';

export const werk = 'https://werk.waozi.xyz';
const build = new URL('../build/', import.meta.url);

export function launchBrowser(profile, extraArgs = []) {
  const env = { ...process.env, HARMONY_DESKTOP_RECOVERY: '0' };
  for (const k of ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS']) delete env[k];
  const options = { executablePath: process.env.WERK_TEST_BROWSER || '/usr/bin/chromium', env, headless: true,
    args: [...extraArgs, '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] };
  return profile ? chromium.launchPersistentContext(profile, options) : chromium.launch(options);
}

export async function serveWerkzeug(route) {
  const { origin, pathname } = new URL(route.request().url());
  if (origin === werk && /^\/werkzeug-web[\w.-]+$/.test(pathname)) {
    const type = pathname.endsWith('.html') ? 'text/html' : pathname.endsWith('.wasm')
      ? 'application/wasm' : pathname.endsWith('.zx') ? 'application/octet-stream' : 'text/javascript';
    return route.fulfill({ body: await readFile(new URL(pathname.slice(1), build)), contentType: type });
  }
  return route.abort();
}
