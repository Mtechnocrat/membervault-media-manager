import { describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '@main/database/connection';
import { SettingsRepository, SETTING_KEYS } from '@main/database/repositories/settings.repository';
import { updateSettingsSchema } from '@shared/schemas';
import { browserPaths } from '@main/services/catalog-browser';

vi.mock('electron', () => ({ shell: { openExternal: vi.fn() } }));

describe('Discover browser selection', () => {
  it('defaults to Chrome, remembers Firefox and ignores invalid settings', () => {
    const db = new DatabaseManager(':memory:');
    try {
      const settings = new SettingsRepository(db.open(), '/media');
      expect(settings.getSettings().catalogBrowser).toBe('chrome');
      const patch = updateSettingsSchema.parse({ catalogBrowser: 'firefox' });
      settings.setRaw(SETTING_KEYS.CATALOG_BROWSER, patch.catalogBrowser!);
      expect(new SettingsRepository(db.open(), '/media').getSettings().catalogBrowser).toBe(
        'firefox'
      );
      const brave = updateSettingsSchema.parse({ catalogBrowser: 'brave' });
      settings.setRaw(SETTING_KEYS.CATALOG_BROWSER, brave.catalogBrowser!);
      expect(new SettingsRepository(db.open(), '/media').getSettings().catalogBrowser).toBe(
        'brave'
      );
      expect(updateSettingsSchema.safeParse({ catalogBrowser: 'custom.exe' }).success).toBe(false);
      settings.setRaw(SETTING_KEYS.CATALOG_BROWSER, '../other');
      expect(settings.getSettings().catalogBrowser).toBe('chrome');
    } finally {
      db.close();
    }
  });
  it('keeps browser executables distinct across desktop platforms', () => {
    expect(browserPaths('firefox', 'linux')).toContain('/snap/bin/firefox');
    expect(browserPaths('firefox', 'darwin')).toContain(
      '/Applications/Firefox.app/Contents/MacOS/firefox'
    );
    expect(browserPaths('brave', 'linux')).toContain('/usr/bin/brave-browser');
    expect(browserPaths('brave', 'darwin')).toContain(
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    );
    const env = { ProgramFiles: 'C:\\Program Files' };
    expect(browserPaths('brave', 'win32', env)).toEqual([
      'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'
    ]);
    expect(browserPaths('firefox', 'win32', env)).toEqual([
      'C:\\Program Files\\Mozilla Firefox\\firefox.exe'
    ]);
    expect(browserPaths('chrome', 'win32', env)).toEqual([
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    ]);
  });
});
