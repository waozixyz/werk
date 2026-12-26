// Run the isolated browser command from shared-sign-in.mjs with this filename.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { launchBrowser, serveWerkzeug, werk } from './web-host.mjs';

const samples = `${homedir()}/plans/reference/workbook-engine/samples`;
const fixture = await readFile(`${samples}/browser-localstorage.json`, 'utf8');
const legacy = await readFile(`${samples}/linux-workbook.gnumeric`);
const key = 'kryon.workbook.v1';
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ serviceWorkers: 'block', storageState: {
    cookies: [], origins: [{ origin: werk, localStorage: [{ name: key, value: fixture }] }]
  } });
  context.setDefaultTimeout(15000);
  await context.route('**/*', serveWerkzeug);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const grid = page.locator('#wb-grid');
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  async function keys(...names) {
    await grid.focus();
    for (const name of names) await page.keyboard.press(name);
  }
  async function download(name) {
    page.once('dialog', dialog => dialog.accept(name));
    const [file] = await Promise.all([page.waitForEvent('download'), keys('Control+Shift+s')]);
    assert.equal(file.suggestedFilename(), name);
    return readFile(await file.path());
  }
  async function open(name, buffer, accept = true) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), keys('Control+o')]);
    await Promise.all([
      page.waitForEvent('dialog').then(dialog => {
        assert.equal(dialog.type(), 'confirm');
        return accept ? dialog.accept() : dialog.dismiss();
      }),
      chooser.setFiles({ name, buffer, mimeType: 'application/octet-stream' })
    ]);
    if (accept) {
      await page.waitForFunction(({ key, name }) => JSON.parse(localStorage.getItem(key)).name === name,
        { key, name });
    }
    assert.deepEqual(errors, []);
  }

  await page.goto(`${werk}/werkzeug-web.html?arg=--app=workbook`);
  await grid.getByText('$20.25', { exact: true }).waitFor();
  await keys('Control+Home', 'ArrowRight', 'ArrowRight', 'ArrowDown', '4', 'Enter', 'Control+s');
  await grid.getByText('$22.75', { exact: true }).waitFor();
  const workbook = await saved();
  const sheet = workbook.sheets[0];
  assert.equal(sheet.cells[16386].text, '4');
  assert.deepEqual(sheet.cells[16386].style, JSON.parse(fixture).sheets[0].cells[16386].style);
  assert.equal(sheet.hidden[2], true);
  assert.equal(sheet.cells[65539].text, '=SUM(D2:D4)');
  assert.equal(workbook.sheets[1].cells[0].text, "='Sheet1'!D5*2");
  const csv = (await download('first.csv')).toString();
  assert.ok(csv.includes('"Käse, alt",$7.95,$1.00,$7.95'));
  assert.ok(csv.includes('Total,,,$22.75'));
  assert.ok(csv.includes('Big,yes,,'));
  const file = await download('both.gnumeric');
  await page.reload();
  await grid.getByText('$22.75', { exact: true }).waitFor();
  assert.deepEqual(await saved(), workbook);
  console.log('Browser fixture, edit, formulas, formatting, CSV and reload passed');

  const incoming = Buffer.from('Name,Count\nSample,6\n');
  await open('other.csv', incoming, false);
  assert.deepEqual(await saved(), workbook);
  await open('other.csv', incoming);
  await grid.getByText('Sample', { exact: true }).waitFor();
  await open('both.gnumeric', file);
  await grid.getByText('$22.75', { exact: true }).waitFor();
  const restored = await saved();
  assert.equal(restored.sheets[0].cells[16386].text, '4');
  assert.equal(restored.sheets[1].tabColor.bgRgba, workbook.sheets[1].tabColor.bgRgba);
  assert.equal(restored.sheets[1].cells[0].text, workbook.sheets[1].cells[0].text);
  console.log('Cancelled replacement, CSV Open and two-sheet Gnumeric reimport passed');

  await open('linux.gnumeric', legacy);
  const literal = '=IF(D5>20,"yes","no")';
  const cells = (await saved()).sheets[0].cells;
  assert.equal(cells[32771].text, '=B3*C3');
  assert.equal(cells[49155].text, '=B4*C4');
  assert.equal(cells[81921].text, "'" + literal);
  await grid.getByText(literal, { exact: true }).waitFor();
  const legacyCsv = (await download('legacy.csv')).toString();
  assert.ok(legacyCsv.includes('Big,"=IF(D5>20,""yes"",""no"")",,'));
  assert.ok(legacyCsv.includes('Total,,,20.25'));
  const xml = gunzipSync(await download('legacy.gnumeric')).toString();
  const exported = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return [...doc.getElementsByTagNameNS('*', 'Cell')].map(cell =>
      [cell.getAttribute('Row'), cell.getAttribute('Col'), cell.getAttribute('ValueType'), cell.textContent]);
  }, xml);
  assert.deepEqual(exported.find(([r, c]) => r === '5' && c === '1'), ['5', '1', '60', literal]);
  for (const r of [2, 3]) {
    assert.deepEqual(exported.find(([row, c]) => row === String(r) && c === '3'),
      [String(r), '3', null, `=B${r + 1}*C${r + 1}`]);
  }
  assert.deepEqual(errors, []);
  console.log('Legacy gzip import and export retained relative formulas and literal text');
} finally {
  await browser.close();
}
