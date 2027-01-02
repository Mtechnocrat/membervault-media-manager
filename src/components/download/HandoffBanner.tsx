import { useEffect, useState } from 'react';
import { CheckCircle2, Globe, LoaderCircle, X } from 'lucide-react';
import { useBrowserConnection } from './useBrowserConnection';
import { useApp } from '../../app/AppContext';

export function HandoffBanner({ onSetup }: { onSetup: () => void }) {
  const { openImportMedia, notify, navigate, page, handoff: status } = useApp();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (status?.phase !== 'waiting') return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status]);
  const chrome = useBrowserConnection('chrome', status?.phase === 'waiting');
  const firefox = useBrowserConnection('firefox', status?.phase === 'waiting');
  const brave = useBrowserConnection('brave', status?.phase === 'waiting');
  if (!status) return null;
  const connected = [
    chrome.connected && 'Chrome',
    brave.connected && 'Brave',
    firefox.connected && 'Firefox'
  ]
    .filter(Boolean)
    .join(' or ');
  const captureStep = connected
    ? 'Start the download in your open ' + connected + ' tab.'
    : chrome.offline || brave.offline || firefox.offline
      ? 'Local capture is unavailable. Open Extension setup to troubleshoot.'
      : 'CineVault needs access to this page to track the download. In the browser, open Extensions (puzzle-piece icon), choose CineVault, then review and approve access yourself. CineVault never clicks or grants browser permission prompts.';
  const { phase, source, zip, catalog, waitingForCatalog } = status;
  const instructions = {
    server: 'Looking for Fast Server. Keep the selected tab open.',
    fast: 'Fast Server selected. Waiting for the verification sequence in your browser.',
    retry: 'Fast Server failed. Returning to the server list.',
    backup: 'Using Server 2. Waiting for the verification sequence in your browser.',
    resume: 'Resume Cloud selected. Waiting for the matching download page.',
    cloud: 'Cloud Resume selected. Waiting for the next page or the download.',
    generating: 'Preparing the cloud file. Keep the browser tab open until the download starts.',
    download: 'Cloud download requested. Waiting for the browser to start the transfer.',
    telegram: 'Telegram selected. Finish in Telegram. App downloads are outside browser capture.',
    failed: 'Both servers reported an error. Choose another link manually.'
  };
  const helper = [chrome, brave, firefox].some(
    (client) => client.connected && client.status?.providerAccess
  );
  const nextStep = status.unexpectedPage
    ? status.providerStep === 'server' || status.providerStep === 'retry'
      ? 'The expected server option is missing. Return to the server list or choose another link.'
      : 'The file page appeared before the verification step. Return to the provider tab or finish manually.'
    : status.waitingForUser
      ? 'CineVault is following the verification sequence. If it stalls, continue in the open tab.'
      : status.providerStep && connected
        ? helper
          ? instructions[status.providerStep]
          : 'CineVault needs access to this provider page for automatic tracking. Click its extension icon and review the access prompt yourself; CineVault will not approve it for you.'
        : catalog
          ? catalog.kind === 'results'
            ? 'Select a title in Discover to open its listing.'
            : 'Choose the quality and file in Discover.'
          : waitingForCatalog && connected
            ? chrome.supportsCatalog || brave.supportsCatalog || firefox.supportsCatalog
              ? 'Keep the matching tab visible. Results and file choices will appear in Discover.'
              : 'Update the extension to version 1.6.2 in Extension setup to return results automatically.'
            : captureStep;
  const seconds = Math.max(0, Math.ceil((status.expiresAt - now) / 1000));
  const text = {
    waiting: [
      status.unexpectedPage
        ? 'Paused'
        : status.waitingForUser
          ? 'Waiting for you'
          : status.providerStep
            ? 'Provider'
            : catalog
              ? 'Choices received'
              : waitingForCatalog
                ? 'Waiting for the catalog'
                : 'Waiting for ' + (zip ? 'a ZIP' : 'a video'),
      nextStep
    ],
    checking: ['Checking download', 'Keep the browser open while CineVault checks the file.'],
    browser: [
      'Downloading in your browser',
      'The direct link could not be queued. CineVault will show when the browser finishes.'
    ],
    complete: [
      'Browser download complete',
      zip
        ? 'Find the ZIP in your browser downloads. Extract trusted episodes before importing.'
        : 'Import the downloaded video to play it offline.'
    ],
    interrupted: [
      'Browser download interrupted',
      'Open your browser downloads to resume or retry.'
    ],
    expired: [
      'Browser tracking expired',
      'Check your browser downloads. Choose “Use open tab” in Discover to restart tracking.'
    ]
  }[phase];
  const Icon = phase === 'complete' ? CheckCircle2 : phase === 'checking' ? LoaderCircle : Globe;
  async function dismiss() {
    const res = await window.memberVault.cinema.dismiss();
    if (!res.ok) notify('error', res.error.message);
  }
  return (
    <section className="handoff-banner" data-phase={phase} aria-label="Browser handoff status">
      <Icon
        size={20}
        className={phase === 'checking' ? 'animate-spin' : ''}
        style={{ color: 'var(--accent)' }}
      />
      <div
        role="status"
        className="min-w-0 flex-1"
        aria-live={phase === 'waiting' ? 'off' : 'polite'}
      >
        <span className="handoff-banner-source">{source} · BROWSER HANDOFF</span>
        <strong className="handoff-banner-state">{text[0]}</strong>
        <p>{text[1]}</p>
      </div>
      {phase === 'waiting' && (
        <div className="handoff-countdown" role="timer" aria-label={`${seconds} seconds remaining`}>
          <span>TIME REMAINING</span>
          <strong>
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </strong>
        </div>
      )}
      {status.providerStep && page !== 'activity' && (
        <button className="handoff-banner-primary" onClick={() => navigate('activity')}>
          View activity
        </button>
      )}
      {phase === 'waiting' && !catalog && (
        <button className="handoff-banner-secondary" onClick={onSetup}>
          Extension setup
        </button>
      )}
      {phase === 'complete' && (
        <button
          className="handoff-banner-primary"
          onClick={() => {
            void dismiss();
            openImportMedia();
          }}
        >
          Import video
        </button>
      )}
      <button
        className="handoff-banner-dismiss"
        aria-label="Dismiss browser tracking"
        title="Dismiss browser tracking"
        onClick={() => void dismiss()}
      >
        <X size={18} />
      </button>
    </section>
  );
}
