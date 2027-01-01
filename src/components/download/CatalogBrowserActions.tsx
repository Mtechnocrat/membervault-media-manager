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
  const { handoff, notify } = useApp();
  const current = handoff?.pageUrl?.split('#')[0] === url.split('#')[0] ? handoff : null;
  const [searchZip, setSearchZip] = useState(current?.zip ?? false);
  const [pending, setPending] = useState(false);
  const captureZip = listingZip ?? searchZip;
  const waiting = current?.phase === 'waiting' && current.zip === captureZip;
  const transferring = current?.phase === 'checking' || current?.phase === 'browser';
  const busy = disabled || pending || transferring;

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
      <p className="sub" role="status">
        {current.catalog.items.some((file) => file.browserOnly)
          ? 'Choose a quality and start the download. If verification stalls, continue in your browser.'
          : 'Choose a file to add to Download Center.'}
      </p>
    );
  return (
    <div className="space-y-3">
      {error && !current && (
        <p className="sub" role="status">
          {error}
        </p>
      )}
      {waiting && current.providerStep && (
        <p className="sub" role="status">
          {current.unexpectedPage
            ? 'The provider opened an unexpected page. Reopen the listing and select a link that starts at the server list.'
            : 'Keep the provider tab open. CineVault will follow recognized verification steps.'}
        </p>
      )}
      {waiting && !current.providerStep && (
        <p className="sub" role="status">
          {current.waitingForCatalog
            ? 'Keep the matching tab visible. If no choices appear here, start the download on the site and the extension will track it.'
            : 'Start the ' +
              (captureZip ? 'ZIP' : 'video') +
              ' download in your browser. The extension will send it to Download Center.'}
        </p>
      )}
      {transferring ? (
        <p className="sub" role="status">
          Tracking your download.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          {!waiting && (
            <button
              type="button"
              disabled={busy}
              className={
                error
                  ? 'mv-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm'
                  : 'cinema-link'
              }
              onClick={() => void start(true)}
            >
              {pending ? <LoaderCircle size={15} className="animate-spin" /> : <Globe size={15} />}
              Use open tab
            </button>
          )}
          <button
            type="button"
            className="cinema-link"
            disabled={busy}
            onClick={() => void start(false)}
          >
            {current?.providerStep ? 'Reopen listing' : 'Open in new tab'}{' '}
            <ArrowUpRight size={15} />
          </button>
          {listingZip === undefined && industry !== 'archive' && (
            <label className="inline-flex items-center gap-2 text-xs">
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
      {error && !current && (
        <p className="sub">
          Already have the page open? Choose “Use open tab” and switch to it. The extension will
          check for visible choices.
        </p>
      )}
    </div>
  );
}
