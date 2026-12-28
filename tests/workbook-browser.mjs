// Run the isolated browser command from shared-sign-in.mjs with this filename.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { launchBrowser, serveWerkzeug, werk } from './web-host.mjs';

const samples = process.env.WORKBOOK_SAMPLES || join(
  process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'harmony/plan-reference/reference/workbook-engine/samples');
const fixture = await readFile(`${samples}/browser-localstorage.json`, 'utf8');
const legacy = await readFile(`${samples}/linux-workbook.gnumeric`);
const key = 'kryon.workbook.v1';
// Exercise the browser download provider without opening a real filesystem dialog.
const browser = await launchBrowser(undefined, ['--disable-blink-features=FileSystemAccessLocal']);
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
  const original = () => page.evaluate(key => localStorage.getItem(key), key);
  async function keys(...names) {
    await grid.focus();
    for (const name of names) await page.keyboard.press(name);
  }
  async function download(csv = false) {
    if (csv) {
      await page.getByText('File', { exact: true }).click();
      await page.getByText('Export first sheet as CSV…', { exact: true }).waitFor();
    }
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      csv ? page.getByText('Export first sheet as CSV…', { exact: true }).click() : keys('Control+Shift+s')
    ]);
    assert.ok(file.suggestedFilename().endsWith(csv ? '.csv' : '.gnumeric'));
    return readFile(await file.path());
  }
  async function open(name, buffer, accept = true) {
    await keys('Control+o');
    const dialog = page.getByText('Replace the workbook stored in this browser?', { exact: true });
    await dialog.waitFor();
    if (!accept) {
      await page.getByText('Cancel', { exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      return;
    }
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'), page.getByText('Continue', { exact: true }).click()
    ]);
    await chooser.setFiles({ name, buffer, mimeType: name.endsWith('.csv') ? 'text/csv' : 'application/x-gnumeric' });
  }
  // Read the saved document independently of the UI and old localStorage key.
  async function inspect(file) {
    const xml = gunzipSync(file).toString();
    assert.doesNotMatch(xml, /gnm:Version|ziran-lang[.]org\/spreadsheet\//);
    return page.evaluate(xml => {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
      return all(doc, 'Sheet').map(sheet => ({
        cells: Object.fromEntries(all(sheet, 'Cell').map(cell => [
          cell.getAttribute('Row') * 16384 + Number(cell.getAttribute('Col')),
          { text: cell.textContent, type: cell.getAttribute('ValueType'), expr: cell.getAttribute('ExprID') }
        ])),
        hidden: all(sheet, 'RowInfo').filter(row => row.getAttribute('Hidden') === '1').map(row => row.getAttribute('No')),
        formats: all(sheet, 'Style').map(style => style.getAttribute('Format')),
        tab: sheet.getAttribute('TabColor')
      }));
    }, xml);
  }

  await page.goto(`${werk}/werkzeug-web.html?arg=--app=workbook`);
  await grid.getByText('$20.25', { exact: true }).waitFor();
  await keys('Control+Home', 'ArrowRight', 'ArrowRight', 'ArrowDown', '4', 'Enter', 'Control+s');
  await grid.getByText('$22.75', { exact: true }).waitFor();
  const file = await download();
  const workbook = await inspect(file);
  assert.equal(workbook.length, 2);
  assert.equal(workbook[0].cells[16386].text, '4');
  assert.ok(workbook[0].formats.includes('$#,##0.00'));
  assert.ok(workbook[0].hidden.includes('2'));
  assert.equal(workbook[0].cells[65539].text.toUpperCase(), '=SUM(D2:D4)');
  assert.equal(workbook[1].cells[0].text, "='Sheet1'!D5*2");
  assert.equal(workbook[1].tab, '3333:6666:9999');
  assert.equal(await original(), fixture);
  await page.reload();
  await grid.getByText('$22.75', { exact: true }).waitFor();
  assert.deepEqual(await inspect(await download()), workbook);
  const incoming = Buffer.from('Name,Count\nSample,6\n');
  await open('other.csv', incoming, false);
  assert.deepEqual(await inspect(await download()), workbook);
  await open('other.csv', incoming);
  await grid.getByText('Sample', { exact: true }).waitFor();
  await open('both.gnumeric', file);
  await grid.getByText('$22.75', { exact: true }).waitFor();
  assert.deepEqual(await inspect(await download()), workbook);
  console.log('Cancelled replacement, CSV Open and two-sheet Gnumeric reimport passed');

  const csv = (await download(true)).toString();
  assert.deepEqual(csv.trimEnd().split(/\r?\n/), [
    'Item,Price,Count,Sum', 'Bread,$2.50,$4.00,$10.00', 'Milk,$1.20,$4.00,$4.80',
    '"Käse, alt",$7.95,$1.00,$7.95', 'Total,,,$22.75', 'Big,yes'
  ]);
  console.log('Browser migration, edits, formulas, formatting, CSV and reload passed');

  await open('linux.gnumeric', legacy);
  const literal = '=IF(D5>20,"yes","no")';
  await grid.getByText(literal, { exact: true }).waitFor();
  const [exported] = await inspect(await download());
  const parent = exported.cells[16387];
  assert.equal(parent.text, '=B2*C2');
  // Shared expressions may use the anchor's ID instead of repeating the formula.
  for (const [row, expected] of [[2, '=B3*C3'], [3, '=B4*C4']]) {
    const cell = exported.cells[row * 16384 + 3];
    assert.notEqual(cell.type, '60');
    if (cell.text) assert.equal(cell.text, expected);
    else assert.ok(parent.expr && cell.expr === parent.expr);
  }
  assert.deepEqual(exported.cells[81921], { type: '60', text: literal, expr: null });
  const legacyCsv = (await download(true)).toString();
  assert.equal(legacyCsv.trimEnd().split(/\r?\n/).at(-1), 'Big,"=IF(D5>20,""yes"",""no"")"');
  assert.ok(legacyCsv.includes('Total,,,20.25'), legacyCsv);
  assert.equal(await original(), fixture);
  assert.deepEqual(errors, []);
  console.log('Legacy gzip import and export retained relative formulas and literal text');
} finally {
  await browser.close();
}
