import type Database from 'better-sqlite3';
import type { AppSettings, StorageMode, ThemeMode } from '@shared/types';

export const SETTING_KEYS = {
  CATALOG_BROWSER: 'catalog_browser',
  THEME: 'theme',
  DEFAULT_IMPORT_MODE: 'default_import_mode',
  MANAGED_MEDIA_DIR: 'managed_media_dir',
  DEFAULT_PLAYBACK_SPEED: 'default_playback_speed',
  COMPLETION_THRESHOLD: 'completion_threshold_percent',
  MAX_CONCURRENT_DOWNLOADS: 'max_concurrent_downloads',
  YOUTUBE_API_KEY: 'youtube_api_key_encrypted',
  YOUTUBE_API_KEY_ENCODING: 'youtube_api_key_encoding'
} as const;

export class SettingsRepository {
  constructor(
    private readonly db: Database.Database,
    private readonly defaultMediaDir: string
  ) {}

  public getRaw(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
      { value: string } | undefined;
    return row ? row.value : null;
  }

  public setRaw(key: string, value: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      )
      .run(key, value, now);
  }

  public removeRaw(key: string): void {
    this.db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
  }

  public getSettings(): AppSettings {
    const rawTheme = this.getRaw(SETTING_KEYS.THEME);
    const theme: ThemeMode =
      rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system' ? rawTheme : 'light';

    const rawImport = this.getRaw(SETTING_KEYS.DEFAULT_IMPORT_MODE);
    const defaultImportMode: StorageMode =
      rawImport === 'external_reference' ? 'external_reference' : 'managed_copy';

    const managedMediaDir = this.getRaw(SETTING_KEYS.MANAGED_MEDIA_DIR) || this.defaultMediaDir;

    const rawSpeed = Number(this.getRaw(SETTING_KEYS.DEFAULT_PLAYBACK_SPEED) ?? '1');
    const defaultPlaybackSpeed =
      Number.isFinite(rawSpeed) && rawSpeed >= 0.25 && rawSpeed <= 4 ? rawSpeed : 1;

    const rawThreshold = Number(this.getRaw(SETTING_KEYS.COMPLETION_THRESHOLD) ?? '90');
    const completionThresholdPercent =
      Number.isFinite(rawThreshold) && rawThreshold >= 50 && rawThreshold <= 100
        ? Math.round(rawThreshold)
        : 90;

    const rawConcurrency = Number(this.getRaw(SETTING_KEYS.MAX_CONCURRENT_DOWNLOADS) ?? '2');
    const maxConcurrentDownloads =
      Number.isFinite(rawConcurrency) && rawConcurrency >= 1 && rawConcurrency <= 8
        ? Math.round(rawConcurrency)
        : 2;

    const youtubeApiKeyConfigured = Boolean(this.getRaw(SETTING_KEYS.YOUTUBE_API_KEY));

    return {
      catalogBrowser:
        this.getRaw(SETTING_KEYS.CATALOG_BROWSER) === 'firefox'
          ? 'firefox'
          : this.getRaw(SETTING_KEYS.CATALOG_BROWSER) === 'brave'
            ? 'brave'
            : 'chrome',
      theme,
      defaultImportMode,
      managedMediaDir,
      defaultPlaybackSpeed,
      completionThresholdPercent,
      maxConcurrentDownloads,
      youtubeApiKeyConfigured
    };
  }
}
