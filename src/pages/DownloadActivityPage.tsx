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
  MonitorPlay,
  Radio
} from 'lucide-react';
import { useApp } from '../app/AppContext';
import { useBrowserConnection } from '../components/download/useBrowserConnection';
import './download-activity.css';

export function DownloadActivityPage() {
  const { handoff, navigate } = useApp();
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
      if (error instanceof DOMException && error.name === 'NotAllowedError')
        setStreamError('Window sharing was cancelled or not allowed.');
      else
        setStreamError(
          'Could not start the live view. Check screen recording permission and try again.'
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
                    ? 'Click the browser extension icon and allow access to all sites. Keep the tracked tab selected in your browser.'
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
              Start live view and choose your browser window. The video stays on this computer and
              stops when you leave this screen or choose Stop live view. Switch to the browser to
              interact. If the provider opens a different window, start live view again and select
              that window.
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
