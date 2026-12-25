import { _electron } from 'playwright';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

if (process.platform !== 'win32' || !process.env.APPDATA) throw new Error('Teste disponível no Windows.');
const instance = `qa-${randomBytes(8).toString('hex')}`;
const executablePath = path.resolve(process.env.NEBULA_PACKAGED_EXE || 'release/win-unpacked/Nebula Launcher.exe');
const data = path.join(process.env.APPDATA, `Nebula Launcher ${instance}`);
let app;
try {
  const start = async () => {
    app = await _electron.launch({ executablePath, args: [`--nebula-instance=${instance}`], timeout: 30000 });
    const page = await app.firstWindow();
    await page.locator('.sidebar').waitFor();
    return page;
  };
  let page = await start();
  assert.equal(await page.locator('.brand-mark img').evaluate(img => img.complete && img.naturalWidth > 0), true);
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await page.getByText(`Versão ${version}`).waitFor();
  const previous = await page.evaluate(() => window.nebula.settings.get());
  await page.evaluate(value => window.nebula.settings.save(value), { ...previous, compactLibrary: !previous.compactLibrary });
  await app.close(); app = undefined;
  page = await start();
  assert.equal((await page.evaluate(() => window.nebula.settings.get())).compactLibrary, !previous.compactLibrary);
  await page.getByRole('button', { name: 'Biblioteca', exact: true }).click();
  await page.getByText('Biblioteca', { exact: true }).first().waitFor();
  console.log('OK: aplicativo empacotado, marca, navegação e persistência após reinício.');
} finally {
  if (app) await app.close().catch(() => {});
  await rm(data, { recursive: true, force: true });
}
