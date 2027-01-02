import { useState } from 'react';
import { ArrowRight, ChevronLeft } from 'lucide-react';
import type { CatalogBrowser } from '@shared/types';
import { InstallVideo } from './InstallVideo';
import { Modal } from '../common/Modal';
import mascot from '../../assets/cinevault-welcome-mascot.png';

const browsers: { id: CatalogBrowser; label: string }[] = [
  { id: 'chrome', label: 'Chrome' },
  { id: 'brave', label: 'Brave' },
  { id: 'firefox', label: 'Firefox' }
];

export function FirstRunWelcome({
  onClose,
  onOpenSetup
}: {
  onClose: () => void;
  onOpenSetup: (browser: CatalogBrowser) => Promise<void>;
}) {
  const [selected, selectBrowser] = useState<(typeof browsers)[number]>();
  const [opening, setOpening] = useState(false);
  const [hidden, setHidden] = useState(
    () => localStorage.getItem('cinevault-hide-welcome') === 'true'
  );
  async function startSetup() {
    if (opening || !selected) return;
    setOpening(true);
    try {
      await onOpenSetup(selected.id);
    } finally {
      setOpening(false);
    }
  }

  return (
    <Modal
      open
      title={!selected ? 'Welcome to CineVault' : selected.label + ' extension setup'}
      subtitle={
        !selected
          ? 'Your personal media library starts here.'
          : 'This short simulation shows where to click. Browser Setup opens when it ends.'
      }
      maxWidthClass="max-w-4xl"
      onClose={onClose}
    >
      {!selected ? (
        <div className="welcome-screen">
          <div className="welcome-mascot-wrap">
            <img src={mascot} alt="Friendly CineVault projector mascot holding a ticket" />
          </div>
          <div className="welcome-copy">
            <span className="welcome-kicker">LET’S GET STARTED</span>
            <h2>Which browser do you use?</h2>
            <p>Pick your browser to watch a 16-second setup guide.</p>
            <div className="welcome-browser-tabs" role="group" aria-label="Choose your browser">
              {browsers.map((item) => (
                <button type="button" key={item.id} onClick={() => selectBrowser(item)}>
                  {item.label}
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 my-4">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(event) => {
                  setHidden(event.target.checked);
                  localStorage.setItem('cinevault-hide-welcome', String(event.target.checked));
                }}
              />{' '}
              Don’t show this on startup
            </label>
            <div className="welcome-actions">
              <button type="button" className="welcome-skip" onClick={onClose}>
                I’ll do this later
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="welcome-tutorial">
          <InstallVideo key={selected.id} browser={selected.id} onEnded={() => void startSetup()} />
          <div className="welcome-tutorial-footer">
            <button type="button" disabled={opening} onClick={() => selectBrowser(undefined)}>
              <ChevronLeft size={18} /> Change browser
            </button>
            <button
              type="button"
              className="mv-btn-primary"
              disabled={opening}
              onClick={() => void startSetup()}
            >
              {opening ? 'Opening…' : 'Open Browser Setup'} <ArrowRight size={18} />
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
