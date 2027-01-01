import type { CatalogBrowser } from '@shared/types';
import type { BridgeStatus } from '@shared/extension';

export class ExtensionPresence {
  listening = false;
  private readonly clients = new Map<
    CatalogBrowser,
    { lastSeen: number; version: string; providerAccess: boolean }
  >();
  seen(origin: string, version: unknown, providerAccess = false, reportedBrowser?: unknown) {
    if (typeof version !== 'string' || !/^\d{1,5}(\.\d{1,5}){1,3}$/.test(version)) return false;
    const firefox = origin.startsWith('moz-extension://');
    if (
      reportedBrowser !== undefined &&
      (firefox
        ? reportedBrowser !== 'firefox'
        : !['chrome', 'brave'].includes(String(reportedBrowser)))
    )
      return false;
    const browser = firefox ? 'firefox' : reportedBrowser === 'brave' ? 'brave' : 'chrome';
    this.clients.set(browser, { lastSeen: Date.now(), version, providerAccess });
    return true;
  }
  status(browser: CatalogBrowser): BridgeStatus {
    const client = this.clients.get(browser);
    return {
      listening: this.listening,
      providerAccess: client?.providerAccess ?? false,
      lastSeen: client?.lastSeen ?? null,
      version: client?.version ?? null
    };
  }
}
