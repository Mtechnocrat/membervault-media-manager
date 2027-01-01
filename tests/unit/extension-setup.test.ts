import { describe, it, expect, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { stageExtension } from '@main/services/extension-setup';
import { setupPages } from '@shared/extension';
import { openSetupPage } from '@main/services/catalog-browser';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';

vi.mock('electron', () => ({ shell: {} }));
vi.mock('node:fs', () => ({ existsSync: () => true }));
vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    queueMicrotask(() => child.emit('exit', 0));
    return child;
  })
}));
describe.each(['firefox', 'chrome', 'brave'] as const)('%s setup', (browser) => {
  it('opens the fixed internal page without a command shell', async () => {
    expect(await openSetupPage(browser)).toBe(true);
    const call = vi.mocked(spawn).mock.calls.at(-1)!;
    expect(call[1]).toContain(setupPages[browser]);
    expect(call[2]).toMatchObject({ shell: false });
  });
  it('stages a reloadable extension with the correct picker path and protects edited files', async () => {
    const documents = await mkdtemp(join(tmpdir(), 'mv-setup-'));
    try {
      const staged = await stageExtension(process.cwd(), documents, browser);
      const path = join(staged.folder, 'manifest.json');
      expect(staged.path).toBe(browser === 'firefox' ? path : staged.folder);
      const manifest = JSON.parse(await readFile(path, 'utf8'));
      expect(manifest.host_permissions).toEqual(['http://127.0.0.1/*']);
      expect(manifest.version).toBe('1.6.2');
      expect(manifest.optional_host_permissions).toEqual(['https://*/*', '<all_urls>']);
      expect(await readFile(join(staged.folder, 'provider.js'), 'utf8')).toBe(
        await readFile('browser-extension/chrome/provider.js', 'utf8')
      );
      expect(manifest.content_scripts[0].matches).toEqual([
        'https://moviesmod.ceo/*',
        'https://moviesmod.deal/*',
        'https://moviesleech.baby/*'
      ]);
      expect(await readFile(join(staged.folder, 'catalog.js'), 'utf8')).toBe(
        await readFile('browser-extension/chrome/catalog.js', 'utf8')
      );
      const worker = manifest.background.service_worker ?? manifest.background.scripts[0];
      const code = await readFile(join(staged.folder, worker), 'utf8');
      expect(code).toContain('43197/hello');
      if (browser === 'brave')
        expect(code).toBe(
          "globalThis.MEMBER_VAULT_BROWSER = 'brave';\n" +
            (await readFile('browser-extension/chrome/service-worker.js', 'utf8'))
        );
      expect(await stageExtension(process.cwd(), documents, browser)).toEqual(staged);
      await writeFile(path, 'custom');
      await expect(stageExtension(process.cwd(), documents, browser)).rejects.toThrow(
        'have changed'
      );
      expect(await readFile(path, 'utf8')).toBe('custom');
    } finally {
      await rm(documents, { recursive: true, force: true });
    }
  });
});
