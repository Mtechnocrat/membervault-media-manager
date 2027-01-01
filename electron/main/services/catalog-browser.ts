import { setupPages } from '@shared/extension';
import { shell } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { posix, win32 } from 'node:path';
import { homedir } from 'node:os';
import type { CatalogBrowser } from '@shared/types';

export function browserPaths(
  browser: CatalogBrowser,
  platform = process.platform,
  env = process.env
) {
  const firefox = browser === 'firefox';
  if (platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(
      (root): root is string => !!root && win32.isAbsolute(root)
    );
    return roots.map((root) =>
      win32.join(
        root,
        ...(firefox
          ? ['Mozilla Firefox', 'firefox.exe']
          : browser === 'brave'
            ? ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe']
            : ['Google', 'Chrome', 'Application', 'chrome.exe'])
      )
    );
  }
  if (platform === 'darwin') {
    const executable = firefox
      ? 'Firefox.app/Contents/MacOS/firefox'
      : browser === 'brave'
        ? 'Brave Browser.app/Contents/MacOS/Brave Browser'
        : 'Google Chrome.app/Contents/MacOS/Google Chrome';
    return [
      posix.join('/Applications', executable),
      posix.join(homedir().replaceAll('\\', '/'), 'Applications', executable)
    ];
  }
  return firefox
    ? [
        '/usr/bin/firefox',
        '/usr/bin/firefox-esr',
        '/usr/local/bin/firefox',
        '/snap/bin/firefox',
        '/opt/firefox/firefox'
      ]
    : browser === 'brave'
      ? [
          '/usr/bin/brave-browser',
          '/usr/bin/brave-browser-stable',
          '/usr/local/bin/brave-browser',
          '/snap/bin/brave'
        ]
      : ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome'];
}

// Setup addresses are fixed here. Never send a browser-internal address to the OS protocol handler.
export function openSetupPage(browser: CatalogBrowser) {
  return launch(browser, setupPages[browser]);
}
export async function openInBrowser(url: string, browser: CatalogBrowser) {
  if (!(await launch(browser, url))) await shell.openExternal(url);
}

async function launch(browser: CatalogBrowser, url: string): Promise<boolean> {
  const executable = browserPaths(browser).find((p) => existsSync(p));
  if (!executable) return false;
  return new Promise((resolve) => {
    const child = spawn(executable, browser === 'firefox' ? ['-new-tab', url] : [url], {
      stdio: 'ignore',
      detached: true,
      shell: false
    });
    // A launcher may start successfully and then fail (for example, an unavailable Snap).
    const timer = setTimeout(() => finish(true), 800);
    function finish(ok: boolean) {
      clearTimeout(timer);
      child.unref();
      resolve(ok);
    }
    child.once('error', () => finish(false));
    child.once('exit', (code) => finish(code === 0));
  });
}
