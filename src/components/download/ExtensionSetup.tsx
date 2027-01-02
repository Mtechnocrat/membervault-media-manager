import { InstallVideo } from './InstallVideo';
import { useBrowserConnection } from './useBrowserConnection';
import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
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
      <details
        onToggle={(event) => {
          if (!event.currentTarget.open) event.currentTarget.querySelector('video')?.pause();
        }}
        className="install-replay"
        key={'demo-' + browser}
      >
        <summary>
          Watch the {{ chrome: 'Chrome', brave: 'Brave', firefox: 'Firefox' }[browser]} installation
          video
        </summary>
        <InstallVideo browser={browser} />
      </details>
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
  const [guideStep, setGuideStep] = useState(0);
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
      if (action === 'start') {
        setAttempt(result.data.launched ? 'waiting' : 'manual');
        setGuideStep(1);
      }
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
        <section className="extension-guide" aria-label="Install the CineVault browser extension">
          <div className="extension-guide-heading">
            <div>
              <span className="extension-guide-kicker">3-step setup</span>
              <h3>Add CineVault to {name}</h3>
            </div>
            <span className="extension-guide-count">0{guideStep + 1} / 03</span>
          </div>
          <div className="extension-guide-steps" role="group" aria-label="Setup steps">
            {[
              'Prepare extension',
              firefox ? 'Load temporary add-on' : 'Enable developer mode',
              'Choose extension folder'
            ].map((label, step) => (
              <button
                key={label}
                type="button"
                className="extension-guide-tab"
                data-active={guideStep === step}
                aria-current={guideStep === step ? 'step' : undefined}
                onClick={() => setGuideStep(step)}
              >
                <span>0{step + 1}</span>
                {label}
              </button>
            ))}
          </div>
          <div className="extension-guide-panel" key={guideStep}>
            <div className="extension-guide-number">0{guideStep + 1}</div>
            <div className="extension-guide-copy">
              {guideStep === 0 ? (
                <>
                  <strong>Open the extensions page</strong>
                  <p>
                    CineVault already includes the extension. Prepare its local folder, copy its
                    path, and open {name}’s extension manager.
                  </p>
                  <button
                    disabled={pending}
                    className="mv-btn-primary extension-guide-action"
                    onClick={() => void run('start')}
                  >
                    {pending ? (
                      <LoaderCircle className="animate-spin" size={17} />
                    ) : (
                      <ArrowUpRight size={17} />
                    )}
                    Prepare extension &amp; open {name}
                  </button>
                  {waiting && (
                    <div className="setup-address">
                      <p>
                        {attempt === 'manual'
                          ? 'Could not open the manager automatically. Open this address in ' +
                            name +
                            '.'
                          : 'If the manager did not open, use this address in ' + name + '.'}
                      </p>
                      <button type="button" disabled={pending} onClick={() => void run('address')}>
                        <code>{setupPages[browser]}</code>
                        <Copy size={15} />
                      </button>
                    </div>
                  )}
                </>
              ) : guideStep === 1 ? (
                <>
                  <strong>
                    {firefox
                      ? 'Choose Load Temporary Add-on'
                      : 'Turn on Developer mode, then choose Load unpacked'}
                  </strong>
                  <p>
                    In the extension manager, use the browser’s install control. On Chrome or Brave,
                    switch on Developer mode first. Firefox uses a temporary add-on and removes it
                    when Firefox restarts.
                  </p>
                  <div className="extension-guide-tip">
                    <Globe size={17} />
                    {firefox
                      ? 'Choose the manifest.json file in the folder.'
                      : 'Choose the prepared browser folder. On Linux, Ctrl+L opens the path field.'}
                  </div>
                </>
              ) : (
                <>
                  <strong>Choose the folder prepared by CineVault</strong>
                  <p>
                    Paste the copied location into the file picker and load it. Afterward, click the
                    CineVault toolbar icon to check the connection and review any optional site
                    access request yourself.
                  </p>
                  <div className="setup-actions">
                    <button disabled={pending} onClick={() => void run('path')}>
                      <Copy size={15} />
                      Copy path
                    </button>
                    <button disabled={pending} onClick={() => void run('folder')}>
                      <FolderOpen size={15} />
                      Show folder
                    </button>
                  </div>
                  {path && <code className="setup-path">{path}</code>}
                </>
              )}
            </div>
          </div>
          <div className="extension-guide-controls">
            <button
              type="button"
              disabled={guideStep === 0}
              onClick={() => setGuideStep((step) => Math.max(0, step - 1))}
            >
              <ChevronLeft size={16} /> Previous
            </button>
            <span>Browser confirmation is required to finish installation.</span>
            <button
              type="button"
              disabled={guideStep === 2}
              onClick={() => setGuideStep((step) => Math.min(2, step + 1))}
            >
              Next <ChevronRight size={16} />
            </button>
          </div>
        </section>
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
