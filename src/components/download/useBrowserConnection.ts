import { useEffect, useState } from 'react';
import type { CatalogBrowser } from '@shared/types';
import type { BridgeStatus } from '@shared/extension';

export function useBrowserConnection(browser: CatalogBrowser, enabled = true) {
  const [status, setStatus] = useState<BridgeStatus | null>(null);
  useEffect(() => {
    if (!enabled) {
      setStatus(null);
      return;
    }
    let active = true;
    async function refresh() {
      try {
        const result = await window.memberVault.cinema.connection(browser);
        if (active) setStatus(result.ok ? result.data : null);
      } catch {
        if (active) setStatus(null);
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [browser, enabled]);
  const connected =
    !!status?.listening && !!status.lastSeen && Date.now() - status.lastSeen < 90000;
  const offline = status && !status.listening;
  const [major, minor, patch = 0] = status?.version?.split('.').map(Number) ?? [];
  const supportsCatalog = connected && (major > 1 || (major === 1 && minor >= 4));
  const supportsProvider =
    connected && (major > 1 || (major === 1 && (minor > 6 || (minor === 6 && patch >= 2))));
  return { status, connected, offline, supportsCatalog, supportsProvider };
}
