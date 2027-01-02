import { useState } from 'react';
import type { CatalogBrowser } from '@shared/types';
import chrome from '../../assets/install-chrome.webm';
import brave from '../../assets/install-brave.webm';
import firefox from '../../assets/install-firefox.webm';

const clips = { chrome, brave, firefox };

export function InstallVideo({
  browser,
  onEnded
}: {
  browser: CatalogBrowser;
  onEnded?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="install-demo">
      {!failed && (
        <video
          key={browser}
          controls
          muted
          playsInline
          autoPlay={!!onEnded}
          preload="metadata"
          aria-label={browser + ' extension installation simulation'}
          src={clips[browser]}
          onError={() => setFailed(true)}
          onEnded={onEnded}
        />
      )}
      <figcaption>
        <strong>{failed ? 'Video unavailable. ' : 'Simulated walkthrough · '}</strong>
        {browser === 'firefox'
          ? 'Click Load Temporary Add-on, then open manifest.json in the Firefox folder. Repeat after restarting Firefox.'
          : 'Turn on Developer mode, click Load unpacked, then select the folder CineVault prepared for ' +
            (browser === 'brave' ? 'Brave' : 'Chrome') +
            '.'}
      </figcaption>
    </figure>
  );
}
