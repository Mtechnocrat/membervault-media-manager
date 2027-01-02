import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CircleAlert,
  Clock3,
  Download,
  ExternalLink,
  LoaderCircle,
  MousePointer2,
  MonitorPlay,
  Puzzle,
  Radio
} from 'lucide-react';
import { useApp } from '../app/AppContext';
import { useBrowserConnection } from '../components/download/useBrowserConnection';
import './download-activity.css';

export function DownloadActivityPage() {
  const { handoff, navigate } = useApp();
  const isLinux = navigator.userAgent.toLowerCase().includes('linux');
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [streamError, setStreamError] = useState('');
  const [requesting, setRequesting] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const activeStream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const hasHandoff = useRef(!!handoff);
  hasHandoff.current = !!handoff;
  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeStream.current?.getTracks().forEach((track) => track.stop());
      activeStream.current = null;
    };
  }, []);
  useEffect(() => {
    if (!handoff && activeStream.current) {
      activeStream.current.getTracks().forEach((track) => track.stop());
      activeStream.current = null;
      setStream(null);
    }
  }, [handoff]);
  async function startLivePreview() {
    setRequesting(true);
    setStreamError('');
    try {
      const media = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false
      });
      if (!mounted.current || !hasHandoff.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      activeStream.current?.getTracks().forEach((track) => track.stop());
      activeStream.current = media;
      setStream(media);
      media.getVideoTracks()[0]?.addEventListener(
        'ended',
        () => {
          if (activeStream.current === media) {
            activeStream.current = null;
            setStream(null);
          }
        },
        { once: true }
      );
    } catch (error) {
      if (!mounted.current) return;
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[CineVault live view] Screen capture request failed:', error);
      if (error instanceof DOMException && error.name === 'NotAllowedError')
        setStreamError('Window sharing was cancelled or not allowed.');
      else if (
        error instanceof DOMException &&
        ['AbortError', 'NotReadableError'].includes(error.name)
      )
        setStreamError(
          isLinux
            ? `Linux could not start the selected capture (${errorName}). Reopen the system picker, choose the browser window (or Entire screen), and allow sharing. ${errorMessage}`
            : 'The selected window is unavailable. Reopen the picker and choose an open browser window.'
        );
      else
        setStreamError(
          `Could not start the live view (${errorName}). Check screen recording permission and try again. ${errorMessage}`
        );
    } finally {
      if (mounted.current) setRequesting(false);
    }
  }
  function stopLivePreview() {
    const current = activeStream.current;
    activeStream.current = null;
    current?.getTracks().forEach((track) => track.stop());
    setStream(null);
  }
  const [now, setNow] = useState(Date.now);
  const chrome = useBrowserConnection('chrome', !!handoff);
  const firefox = useBrowserConnection('firefox', !!handoff);
  const brave = useBrowserConnection('brave', !!handoff);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!handoff)
    return (
      <div className="activity-page activity-empty">
        <div className="activity-icon">
          <Activity />
        </div>
        <h1>No active browser download</h1>
        <p>Choose a title in Discover to start a new download.</p>
        <button className="mv-btn-primary" onClick={() => navigate('cinema')}>
          Explore titles <ArrowUpRight size={16} />
        </button>
      </div>
    );
  const events = handoff.events ?? [];
  const last = events.at(-1);
  const elapsed = last ? Math.max(0, Math.floor((now - last.at) / 1000)) : 0;
  const remaining =
    handoff.phase === 'waiting' ? Math.max(0, Math.ceil((handoff.expiresAt - now) / 1000)) : 0;
  const paused =
    handoff.phase === 'expired' ||
    handoff.phase === 'interrupted' ||
    handoff.unexpectedPage ||
    handoff.providerStep === 'failed';
  const connected = chrome.connected || brave.connected || firefox.connected;
  const connectedBrowser = [
    { name: 'Chrome', state: chrome },
    { name: 'Brave', state: brave },
    { name: 'Firefox', state: firefox }
  ].find(({ state }) => state.connected);
  const needsSiteAccess =
    handoff.phase === 'waiting' &&
    connectedBrowser &&
    !connectedBrowser.state.status?.providerAccess;
  const preview =
    previewEnabled && handoff.preview && now - handoff.preview.at < 12000 ? handoff.preview : null;
  const title = paused
    ? 'Needs your attention'
    : handoff.phase === 'checking'
      ? 'Checking your download'
      : handoff.phase === 'browser'
        ? 'Downloading in your browser'
        : handoff.phase === 'complete'
          ? 'Browser download complete'
          : 'Following your download';
  const detail = paused
    ? 'The latest update below shows where the flow stopped. Check the browser tab for more details.'
    : handoff.waitingForUser
      ? 'The provider is showing verification. Check the browser if the flow does not continue.'
      : handoff.providerStep === 'generating'
        ? 'The provider is preparing the file. Keep the browser tab open.'
        : 'CineVault is following updates from your browser. The activity below updates as steps are reported.';
  return (
    <div className="activity-page">
      <div className="activity-top">
        <button className="cinema-link" onClick={() => navigate('cinema')}>
          <ArrowLeft size={17} /> Back to Discover
        </button>
        <span>
          <Radio size={14} /> DOWNLOAD ACTIVITY
        </span>
      </div>
      <section className="activity-hero">
        <div className="activity-hero-copy">
          <div className="activity-eyebrow">
            <span className="activity-live" />{' '}
            {paused ? 'ACTION NEEDED' : connected ? 'BROWSER CONNECTED' : 'CONNECTING TO BROWSER'}
          </div>
          <h1>{title}</h1>
          <p>{detail}</p>
          <div className="activity-tags">
            <span>{handoff.source}</span>
            <span>{handoff.zip ? 'ZIP archive' : 'Video'}</span>
            <span>{connected ? 'Extension connected' : 'Extension not detected'}</span>
          </div>
        </div>
        <div className={'activity-orbit' + (paused ? ' is-paused' : '')} aria-hidden="true">
          <i />
          <i />
          <i />
          <div>
            {paused ? <CircleAlert /> : handoff.phase === 'complete' ? <Check /> : <Download />}
          </div>
        </div>
      </section>
      <div className="activity-grid">
        <section className="activity-panel activity-browser">
          <div className="activity-panel-head">
            <div>
              <span className="activity-overline">TRACKED BROWSER TAB</span>
              <h2>Browser preview</h2>
            </div>
            <span className={'activity-badge' + (paused ? ' warn' : '')}>
              {paused ? 'Paused' : handoff.phase === 'waiting' ? 'In progress' : handoff.phase}
            </span>
          </div>
          {isLinux && (
            <aside className="activity-linux-guide" aria-label="Linux screen sharing instructions">
              <div>
                <span className="activity-overline">LINUX SCREEN SHARING</span>
                <strong>Choose what CineVault can show</strong>
                <p>Share only the browser you are using for this download.</p>
              </div>
              <ol>
                <li>
                  <b>1</b>
                  <span>
                    Click <strong>Start live view</strong>.
                  </span>
                </li>
                <li>
                  <b>2</b>
                  <span>
                    In the desktop picker, select your{' '}
                    <strong>Chrome, Brave, or Firefox window</strong>.
                  </span>
                </li>
                <li>
                  <b>3</b>
                  <span>
                    Click <strong>Share</strong>. If no browser window is listed, choose{' '}
                    <strong>Entire screen</strong>.
                  </span>
                </li>
              </ol>
              <small>
                Keep the browser open and visible while sharing. The preview stays on this computer.
              </small>
            </aside>
          )}
          <div className="activity-preview">
            {stream ? (
              <video
                ref={video}
                autoPlay
                muted
                playsInline
                aria-label="Live view of the selected browser window"
              />
            ) : preview ? (
              <img src={preview.image} alt="Latest snapshot of the tracked browser tab" />
            ) : (
              <div className="activity-preview-empty">
                <MonitorPlay size={34} />
                <strong>{previewEnabled ? 'Waiting for browser preview' : 'Preview hidden'}</strong>
                <p>
                  {previewEnabled
                    ? isLinux
                      ? 'Use the Linux sharing guide above to choose the browser window or entire screen.'
                      : 'Click the browser extension icon and allow access to all sites. Keep the tracked tab selected in your browser.'
                    : 'The timeline continues and snapshots remain local while the picture is hidden.'}
                </p>
              </div>
            )}
            {stream && (
              <span className="activity-preview-badge">
                <span /> LIVE VIDEO
              </span>
            )}
            {!stream && preview && (
              <span className="activity-preview-badge">
                <span /> {now - preview.at > 6000 ? 'LAST SNAPSHOT' : 'UPDATING'}
              </span>
            )}
          </div>
          <div className="activity-preview-controls">
            <p>
              {stream
                ? 'Live view of the selected window. Use your browser to interact.'
                : preview
                  ? 'Snapshots update about every 3 seconds. Clicks and typing stay in your browser.'
                  : 'Snapshots stay on this computer and may continue while the picture is hidden.'}
            </p>
            <div className="activity-preview-buttons">
              <button
                className="mv-btn-secondary"
                disabled={requesting}
                onClick={() => (stream ? stopLivePreview() : void startLivePreview())}
              >
                {stream ? 'Stop live view' : requesting ? 'Opening…' : 'Start live view'}
              </button>
              {!stream && (
                <button
                  className="cinema-link"
                  onClick={() => setPreviewEnabled((value) => !value)}
                >
                  {previewEnabled ? 'Hide picture' : 'Show picture'}
                </button>
              )}
            </div>
          </div>
          {streamError && (
            <p role="alert" className="activity-stream-error">
              {streamError}
            </p>
          )}
          {needsSiteAccess && (
            <aside className="activity-permission-guide" aria-label="Enable browser site access">
              <div className="activity-permission-copy">
                <span className="activity-overline">ONE-TIME BROWSER PERMISSION</span>
                <strong>Let CineVault follow this page in {connectedBrowser.name}</strong>
                <p>
                  You stay in control. Open the extension menu on the provider page and approve the
                  browser prompt yourself.
                </p>
              </div>
              <ol className="activity-permission-steps">
                <li>
                  <span>
                    <Puzzle size={17} />
                  </span>
                  <b>Open Extensions</b>
                  <small>Click the puzzle-piece icon</small>
                </li>
                <li>
                  <span>
                    <MousePointer2 size={17} />
                  </span>
                  <b>Choose CineVault</b>
                  <small>Open its extension menu</small>
                </li>
                <li>
                  <span>3</span>
                  <b>Review access</b>
                  <small>Approve only if you agree</small>
                </li>
              </ol>
              <p className="activity-permission-footnote">
                CineVault never approves browser permission prompts for you.
              </p>
            </aside>
          )}
          <div className="activity-stage">
            <div className="activity-stage-art">
              <MonitorPlay size={34} />
              <span />
            </div>
            <div>
              <strong>{last?.text ?? 'Connecting to your browser'}</strong>
              <p>
                {elapsed < 60
                  ? 'Updated ' + elapsed + ' sec ago'
                  : 'Last update ' + Math.floor(elapsed / 60) + ' min ago'}
              </p>
            </div>
          </div>
          {handoff.preparationPercent !== undefined && (
            <div
              className="activity-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={handoff.preparationPercent}
            >
              <div>
                <span>Provider preparation</span>
                <strong>{handoff.preparationPercent}%</strong>
              </div>
              <i>
                <b style={{ width: handoff.preparationPercent + '%' }} />
              </i>
            </div>
          )}
          <div className="activity-browser-note">
            <ExternalLink size={16} />
            <p>
              {isLinux
                ? 'The selected browser window is shown here. Click Stop live view when you are done; the preview is not uploaded.'
                : 'Start live view and choose your browser window. The video stays on this computer and stops when you leave this screen or choose Stop live view. Switch to the browser to interact. If the provider opens a different window, start live view again and select that window.'}
            </p>
          </div>
          {handoff.title && (
            <div className="activity-file">
              <span>SELECTED FILE</span>
              <strong>{handoff.title}</strong>
            </div>
          )}
        </section>
        <section className="activity-panel">
          <div className="activity-panel-head">
            <div>
              <span className="activity-overline">LIVE UPDATES</span>
              <h2>Activity timeline</h2>
            </div>
            <Activity size={19} />
          </div>
          {events.length ? (
            <ol className="activity-timeline" aria-live="polite">
              {events.map((event, i) => (
                <li key={event.id}>
                  <span className={'activity-dot ' + event.tone}>
                    {i === events.length - 1 && handoff.phase === 'waiting' && !paused ? (
                      <LoaderCircle size={13} className="animate-spin" />
                    ) : event.tone === 'attention' ? (
                      <CircleAlert size={13} />
                    ) : (
                      <Check size={13} />
                    )}
                  </span>
                  <div>
                    <strong>{event.text}</strong>
                    <time>
                      {new Date(event.at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      })}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="activity-muted">Waiting for the first update from your browser.</p>
          )}
          {handoff.phase === 'waiting' && (
            <div className="activity-time">
              <Clock3 size={15} /> Tracking expires in {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, '0')}
            </div>
          )}
        </section>
      </div>
      <div className="activity-footer">
        <p>
          <span /> Keep the selected browser tab open while CineVault tracks the download.
        </p>
        <button className="mv-btn-secondary" onClick={() => navigate('downloads')}>
          Download Center <ArrowUpRight size={16} />
        </button>
      </div>
    </div>
  );
}
