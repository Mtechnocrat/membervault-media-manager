import { mkdir, readFile, writeFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import type { CatalogBrowser } from '@shared/types';

// Browser profiles retain the unpacked path. Avoid the temporary mount used by AppImage.
export async function stageExtension(
  sourceRoot: string,
  documents: string,
  browser: CatalogBrowser
) {
  const source = join(sourceRoot, 'browser-extension', browser === 'brave' ? 'chrome' : browser);
  const manifest = await readFile(join(source, 'manifest.json'));
  const { version } = JSON.parse(manifest.toString());
  if (typeof version !== 'string' || !/^\d+(\.\d+){1,3}$/.test(version))
    throw new Error('Invalid extension version.');
  const script = browser === 'firefox' ? 'background.js' : 'service-worker.js';
  const sourceCode = await readFile(join(source, script));
  // Both browsers use Chromium APIs; identify the staged copy in the local heartbeat.
  const code =
    browser === 'brave'
      ? Buffer.concat([Buffer.from("globalThis.MEMBER_VAULT_BROWSER = 'brave';\n"), sourceCode])
      : sourceCode;
  const folder = join(documents, 'MemberVault', 'Extensions', browser + '-' + version);
  await mkdir(folder, { recursive: true });
  if (!(await lstat(folder)).isDirectory())
    throw new Error('Choose a regular directory for the extension.');
  for (const [name, bytes] of [
    [script, code],
    ['catalog.js', await readFile(join(source, 'catalog.js'))],
    ['provider.js', await readFile(join(source, 'provider.js'))],
    ['manifest.json', manifest]
  ] as const) {
    const path = join(folder, name);
    try {
      await writeFile(path, bytes, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (!(await lstat(path)).isFile() || !(await readFile(path)).equals(bytes))
        throw new Error(
          'The files in ' + folder + ' have changed. Rename that folder and retry setup.'
        );
    }
  }
  return { folder, path: browser === 'firefox' ? join(folder, 'manifest.json') : folder };
}
