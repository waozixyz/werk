import { readFile } from 'node:fs/promises';
import { chromium } from '../../../ziran/node_modules/playwright-core/index.mjs';

export const werk = 'https://werk.waozi.xyz';
const build = new URL('../build/', import.meta.url);

export function launchBrowser() {
  const env = { ...process.env, HARMONY_DESKTOP_RECOVERY: '0' };
  for (const k of ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS']) delete env[k];
  return chromium.launch({ executablePath: '/usr/bin/chromium', env, headless: true,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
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
