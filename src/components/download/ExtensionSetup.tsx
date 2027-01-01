import { useBrowserConnection } from './useBrowserConnection';
import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  FolderOpen,
  Globe,
  LoaderCircle,
  Puzzle,
  Radio,
  ShieldAlert
} from 'lucide-react';
import type { CatalogBrowser } from '@shared/types';
import { setupPages, type SetupAction } from '@shared/extension';
import { useApp } from '../../app/AppContext';

export function ExtensionSetup() {
  const { settings, reloadSettings, notify } = useApp();
  const browser = settings?.catalogBrowser ?? 'chrome';
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  async function choose(name: CatalogBrowser) {
    if (browser === name || saving || running) return;
    setSaving(true);
    try {
      const result = await window.memberVault.settings.update({ catalogBrowser: name });
      if (!result.ok) notify('error', result.error.message);
      else await reloadSettings();
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="mv-card extension-panel">
      <div className="bridge-head">
        <h2>
          <Puzzle size={19} />
          Browser capture
        </h2>
        <div
          className="browser-switch"
          role="group"
          aria-label="Preferred browser"
          data-browser={browser}
        >
          {(['chrome', 'brave', 'firefox'] as const).map((name) => (
            <button
              key={name}
              disabled={!settings || saving || running}
              type="button"
              onClick={() => void choose(name)}
              aria-pressed={name === browser}
            >
              {{ chrome: 'Chrome', brave: 'Brave', firefox: 'Firefox' }[name]}
            </button>
          ))}
        </div>
      </div>
      <SetupSteps
        key={browser}
        browser={browser}
        pending={saving || running || !settings}
        setRunning={setRunning}
      />
    </section>
  );
}

function SetupSteps({
  browser,
  pending,
  setRunning
}: {
  browser: CatalogBrowser;
  pending: boolean;
  setRunning: (value: boolean) => void;
}) {
  const firefox = browser === 'firefox';
  const name = { chrome: 'Chrome', brave: 'Brave', firefox: 'Firefox' }[browser];
  const { status, connected, offline, supportsProvider } = useBrowserConnection(browser);
  const [attempt, setAttempt] = useState<'idle' | 'manual' | 'waiting'>('idle');
  const [path, setPath] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const waiting = attempt === 'waiting' || attempt === 'manual';
  async function run(action: SetupAction) {
    if (pending) return;
    setRunning(true);
    setError('');
    setFeedback('');
    try {
      const result = await window.memberVault.cinema.setup(browser, action);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      if (result.data.path) setPath(result.data.path);
      if (action === 'start') setAttempt(result.data.launched ? 'waiting' : 'manual');
      setFeedback(
        action === 'folder'
          ? 'Folder opened'
          : action === 'address'
            ? 'Page address copied. Copy the path again before choosing the extension.'
            : firefox
              ? 'Manifest path copied'
              : 'Folder path copied'
      );
    } catch {
      setError('Setup could not start. Reopen CineVault and try again.');
    } finally {
      setRunning(false);
    }
  }
  const unit = firefox ? 'manifest.json' : 'the ' + name + ' folder';
  return (
    <div className="setup-steps">
      <div className="bridge-status" data-connected={connected} role="status">
        <span className="bridge-signal">
          {connected ? (
            <Check size={19} />
          ) : offline ? (
            <ShieldAlert size={19} />
          ) : (
            <Radio size={19} />
          )}
        </span>
        <div>
          <strong>
            {connected
              ? name + ' connected · v' + status?.version
              : offline
                ? 'Local capture unavailable'
                : waiting
                  ? 'Waiting for ' + name
                  : name + ' extension setup'}
          </strong>
          <p>
            {connected
              ? 'CineVault received a connection check within the last 90 seconds.'
              : offline
                ? 'The local server could not start on port 43197. Close any other CineVault instance and restart the app.'
                : 'Click the CineVault toolbar icon to check an existing connection, or set up the extension below.'}
          </p>
        </div>
      </div>
      {connected && !supportsProvider && (
        <p className="setup-feedback">
          Remove the old extension and load version 1.6.2 below for automatic server selection.
        </p>
      )}
      {!supportsProvider && (
        <ol>
          <li>
            <span>1</span>
            <div>
              <strong>Open the extensions page</strong>
              <p>
                CineVault copies the path to {unit} and asks {name} to open its setup page.
              </p>
              <button
                disabled={pending}
                className="mv-btn-primary"
                onClick={() => void run('start')}
              >
                {pending ? (
                  <LoaderCircle className="animate-spin" size={15} />
                ) : (
                  <ArrowUpRight size={16} />
                )}
                Copy path &amp; open {name}
              </button>
              {waiting && (
                <div className="setup-address">
                  <p>
                    {attempt === 'manual'
                      ? 'Could not launch ' + name + '. Open it and paste this address.'
                      : 'If the page didn’t open, paste this address in ' + name + '.'}
                  </p>
                  <button type="button" disabled={pending} onClick={() => void run('address')}>
                    <code>{setupPages[browser]}</code>
                    <Copy size={13} />
                  </button>
                </div>
              )}
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <strong>
                {firefox
                  ? 'Choose Load Temporary Add-on'
                  : 'Enable Developer mode and choose Load unpacked'}
              </strong>
              <p>
                Paste the copied path into the file picker
                {firefox ? ' and open manifest.json.' : ' and select the folder.'} On Linux, press
                Ctrl+L to enter a path.
              </p>
              {firefox && (
                <p>Firefox removes temporary add-ons at restart. Allow local access if prompted.</p>
              )}
              <div className="setup-actions">
                <button disabled={pending} onClick={() => void run('path')}>
                  <Copy size={14} />
                  Copy path
                </button>
                <button disabled={pending} onClick={() => void run('folder')}>
                  <FolderOpen size={14} />
                  Show folder
                </button>
              </div>
              {path && <code className="setup-path">{path}</code>}
            </div>
          </li>
        </ol>
      )}
      {supportsProvider && (
        <p className="setup-feedback">
          {status?.providerAccess
            ? 'Automatic server selection enabled. Click the extension icon and allow access to all sites to enable the in-app tab preview.'
            : 'Optional browser access is off. Click the extension icon and allow access to all sites for server selection and the in-app tab preview. Basic capture works without it.'}
        </p>
      )}
      {supportsProvider && (
        <button className="cinema-link" disabled={pending} onClick={() => void run('folder')}>
          <FolderOpen size={14} />
          Show extension folder
        </button>
      )}
      {feedback && (
        <p role="status" className="setup-feedback">
          {feedback}
        </p>
      )}
      {error && (
        <p role="alert" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
      <p className="setup-info">
        <Globe size={14} /> {name} opens Discover links. Each enabled extension sends supported
        video download URLs to this computer. Allow catalog access for MoviesMod and MoviesLeech to
        return visible choices. Reload open tabs after installation. ZIP capture is opt-in.
      </p>
    </div>
  );
}
