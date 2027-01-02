import { useState } from 'react';
import { ArrowUpRight, Globe, LoaderCircle } from 'lucide-react';
import type { CinemaPage } from '@shared/cinema';
import { useApp } from '../../app/AppContext';

interface Props extends CinemaPage {
  error: string;
  disabled?: boolean;
  // On a listing the format comes from the episode picker. On a failed search
  // the user chooses the format here because no title details are available.
  listingZip?: boolean;
}

export function CatalogBrowserActions({ industry, url, error, disabled, listingZip }: Props) {
  const { handoff, notify, settings } = useApp();
  const current = handoff?.pageUrl?.split('#')[0] === url.split('#')[0] ? handoff : null;
  const [searchZip, setSearchZip] = useState(current?.zip ?? false);
  const [pending, setPending] = useState(false);
  const captureZip = listingZip ?? searchZip;
  const waiting = current?.phase === 'waiting' && current.zip === captureZip;
  const transferring = current?.phase === 'checking' || current?.phase === 'browser';
  const busy = disabled || pending || transferring;
  const browserName =
    settings?.catalogBrowser === 'brave'
      ? 'Brave'
      : settings?.catalogBrowser === 'firefox'
        ? 'Firefox'
        : 'Chrome';

  async function start(useExistingTab: boolean, zip = captureZip) {
    if (busy) return;
    setPending(true);
    try {
      const result = await window.memberVault.cinema.open({
        industry,
        url,
        captureZip: zip,
        useExistingTab
      });
      if (!result.ok) notify('error', result.error.message);
      else setSearchZip(zip);
    } catch {
      notify('error', 'Couldn’t start browser tracking. Please try again.');
    } finally {
      setPending(false);
    }
  }

  if (current?.phase === 'waiting' && current.catalog?.kind === 'files')
    return (
      <div className="catalog-handoff-note" role="status">
        <Globe size={19} />
        <p>
          {current.catalog.items.some((file) => file.browserOnly)
            ? 'Choose a quality and start the download. If the provider needs attention, continue in your ' +
              browserName +
              ' tab. CineVault will show recognized handoff steps here.'
            : 'Choose a file to add to Download Center.'}
        </p>
      </div>
    );
  return (
    <div className="catalog-handoff">
      <div className="catalog-handoff-note" role="status">
        <Globe size={19} />
        <div>
          <strong>{error && !current ? 'Continue in your browser' : 'Browser handoff'}</strong>
          <p>
            {error && !current
              ? 'CineVault could not load this page directly. Your ' +
                browserName +
                ' session can open it; the extension can return visible choices when connected.'
              : 'CineVault opens the selected catalog in ' +
                browserName +
                ' and tracks supported handoff steps while you stay in the app.'}
          </p>
        </div>
      </div>
      {error && !current && <p className="catalog-handoff-error">{error}</p>}
      {waiting && current.providerStep && (
        <p className="catalog-handoff-status" role="status">
          {current.unexpectedPage
            ? 'The provider opened an unexpected page. Reopen the listing and select a link that starts at the server list.'
            : 'Keep the provider tab open. CineVault will follow recognized verification steps.'}
        </p>
      )}
      {waiting && !current.providerStep && (
        <p className="catalog-handoff-status" role="status">
          {current.waitingForCatalog
            ? 'Keep the matching tab visible. If no choices appear here, start the download on the site and the extension will track it.'
            : 'Start the ' +
              (captureZip ? 'ZIP' : 'video') +
              ' download in your browser. The extension will send it to Download Center.'}
        </p>
      )}
      {transferring ? (
        <p className="catalog-handoff-status" role="status">
          Tracking your download.
        </p>
      ) : (
        <div className="catalog-handoff-actions">
          {!waiting && (
            <button
              type="button"
              disabled={busy}
              className="catalog-handoff-primary"
              onClick={() => void start(true)}
            >
              {pending ? <LoaderCircle size={15} className="animate-spin" /> : <Globe size={15} />}
              Use open tab
            </button>
          )}
          <button
            type="button"
            className="catalog-handoff-secondary"
            disabled={busy}
            onClick={() => void start(false)}
          >
            {current?.providerStep ? 'Reopen listing' : 'Open in new tab'}{' '}
            <ArrowUpRight size={15} />
          </button>
          {listingZip === undefined && industry !== 'archive' && (
            <label className="catalog-handoff-zip">
              <input
                type="checkbox"
                checked={searchZip}
                disabled={busy}
                onChange={(event) => {
                  if (waiting) void start(true, event.target.checked);
                  else setSearchZip(event.target.checked);
                }}
              />
              Capture next ZIP instead (3 min)
            </label>
          )}
        </div>
      )}
    </div>
  );
}
