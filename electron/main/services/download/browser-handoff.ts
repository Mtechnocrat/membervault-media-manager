import { ProviderSession, type ProviderChoice } from './provider-session';
import { randomUUID } from 'node:crypto';
import { catalogRequest, readCatalogReport, type CatalogRequest } from './catalog-return';
import type { BrowserHandoff, HandoffEvent, Industry } from '@shared/cinema';

// Only one handoff is shown at a time. The extension receives a one-use receipt
// for browser-only transfers, never the user's local filename or cookies.
export class BrowserHandoffService {
  private state: BrowserHandoff | null = null;
  private receipt: string | null = null;
  private origin = '';
  private task: CatalogRequest | null = null;
  private provider?: ProviderSession;
  private timer?: NodeJS.Timeout;
  constructor(private readonly publish: (status: BrowserHandoff | null) => void) {}

  get current() {
    return this.state;
  }
  get canCaptureZip() {
    return this.state?.phase === 'waiting' && this.state.zip && this.state.expiresAt > Date.now();
  }

  private addEvent(text: string, tone: HandoffEvent['tone'] = 'normal') {
    const event = { id: randomUUID(), at: Date.now(), text, tone };
    return [...(this.state?.events ?? []), event].slice(-40);
  }

  private set(status: BrowserHandoff | null) {
    clearTimeout(this.timer);
    this.state = status;
    if (status?.phase !== 'waiting') this.provider = undefined;
    if (status?.phase !== 'waiting' || status.catalog) this.task = null;
    if (status?.expiresAt) {
      this.timer = setTimeout(
        () => {
          if (this.state === status) this.expire();
        },
        Math.max(0, status.expiresAt - Date.now())
      );
      this.timer.unref();
    }
    this.publish(status);
  }

  get catalogTicket() {
    if (!this.state || this.state.expiresAt <= Date.now()) return null;
    return this.task?.ticket ?? null;
  }

  receiveCatalog(payload: unknown) {
    if (!this.state || !this.task || !this.catalogTicket) return false;
    const catalog = readCatalogReport(this.task, payload);
    if (!catalog) return false;
    this.set({ ...this.state, catalog, waitingForCatalog: false });
    return true;
  }

  get providerLaunchUrl() {
    return this.provider ? 'http://127.0.0.1:43197/launch/' + this.provider.id : null;
  }

  launchProvider(id: string) {
    if (!this.state || this.state.expiresAt <= Date.now()) return null;
    return this.provider?.launch(id) ?? null;
  }

  providerEvent(payload: unknown, origin: string) {
    if (!this.state || this.state.expiresAt <= Date.now()) return null;
    const ticket = this.provider?.advance(payload, origin);
    if (!ticket) return null;
    const action =
      typeof payload === 'object' && payload !== null && 'action' in payload
        ? payload.action
        : null;
    const labels: Record<string, [string, HandoffEvent['tone']]> = {
      fast: ['Opening Fast Server', 'normal'],
      retry: ['Fast Server reported an error. Returning to the server list', 'attention'],
      backup: ['Opening Server 2', 'normal'],
      manual: [
        'Verification page detected. Follow the browser if it needs your input',
        'attention'
      ],
      unexpected: ['The page did not match the expected step', 'attention'],
      resume: ['Opening the cloud file page', 'normal'],
      cloud: ['Cloud Resume requested', 'normal'],
      generating: ['Cloud link requested. Waiting for the provider to prepare the file', 'normal'],
      download: ['Download requested', 'normal'],
      telegram: ['Opening the Telegram option', 'normal'],
      failed: ['Both servers reported an error', 'attention']
    };
    const checkpoint =
      typeof payload === 'object' && payload !== null && 'checkpoint' in payload
        ? payload.checkpoint
        : null;
    const checkpointText: Record<string, string> = {
      continue: 'Continuing through the provider page',
      generate: 'Requesting a provider link',
      go: 'Opening the provider download page'
    };
    if (action === 'checkpoint' && typeof checkpoint === 'string' && checkpointText[checkpoint])
      labels.checkpoint = [checkpointText[checkpoint], 'normal'];
    const previous = this.state;
    const changed =
      previous.providerStep !== ticket.step ||
      !!previous.waitingForUser !== ticket.waitingForUser ||
      !!previous.unexpectedPage !== ticket.unexpectedPage;
    const entry = typeof action === 'string' ? labels[action] : undefined;
    const events =
      (changed || action === 'cloud' || action === 'checkpoint') && entry
        ? this.addEvent(...entry)
        : previous.events;
    const isNewGeneration =
      this.state.providerStep !== ticket.step &&
      ['resume', 'cloud', 'generating'].includes(ticket.step);
    if (
      this.state.providerStep !== ticket.step ||
      action === 'cloud' ||
      action === 'checkpoint' ||
      this.state.preparationPercent !== ticket.progress ||
      !!this.state.waitingForUser !== ticket.waitingForUser ||
      !!this.state.unexpectedPage !== ticket.unexpectedPage
    )
      this.set({
        ...this.state,
        events,
        preparationPercent: ticket.progress,
        providerStep: ticket.step,
        waitingForUser: ticket.waitingForUser,
        unexpectedPage: ticket.unexpectedPage,
        expiresAt: isNewGeneration
          ? Math.max(this.state.expiresAt, Date.now() + 15 * 60 * 1000)
          : this.state.expiresAt
      });
    return { ...ticket, zip: this.state.zip, expiresAt: this.state.expiresAt };
  }

  receivePreview(payload: unknown, origin: string) {
    if (
      !this.state ||
      this.state.phase !== 'waiting' ||
      this.state.expiresAt <= Date.now() ||
      typeof payload !== 'object' ||
      payload === null ||
      !('id' in payload) ||
      !('image' in payload) ||
      typeof payload.id !== 'string' ||
      typeof payload.image !== 'string' ||
      payload.image.length > 900000 ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(payload.image)
    )
      return false;
    const bytes = Buffer.from(payload.image.slice('data:image/jpeg;base64,'.length), 'base64');
    if (
      bytes.length < 4 ||
      bytes[0] !== 0xff ||
      bytes[1] !== 0xd8 ||
      bytes[2] !== 0xff ||
      !this.provider?.advance({ id: payload.id, action: 'status' }, origin)
    )
      return false;
    if (this.state.preview && Date.now() - this.state.preview.at < 1500) return false;
    this.set({ ...this.state, preview: { image: payload.image, at: Date.now() } });
    return true;
  }

  start(
    source: string,
    zip: boolean,
    pageUrl?: string,
    industry?: Industry,
    choice?: ProviderChoice
  ) {
    this.provider = choice ? new ProviderSession(choice) : undefined;
    this.task = industry && pageUrl ? catalogRequest(industry, pageUrl) : null;
    this.receipt = null;
    const waiting = {
      source,
      title: choice?.title,
      events: [
        {
          id: randomUUID(),
          at: Date.now(),
          text: choice
            ? 'Opening the selected provider in your browser'
            : 'Waiting for the browser',
          tone: 'normal' as const
        }
      ],
      zip,
      pageUrl,
      waitingForCatalog: !!this.task,
      providerStep: this.provider?.step,
      phase: 'waiting' as const,
      expiresAt: Date.now() + (choice ? 15 * 60 * 1000 : 180000)
    };
    this.set(waiting);
    return waiting;
  }
  clear() {
    this.receipt = null;
    this.set(null);
  }
  private expire() {
    this.receipt = null;
    if (this.state)
      this.set({
        ...this.state,
        events: this.addEvent('Browser tracking expired', 'attention'),
        phase: 'expired',
        expiresAt: 0
      });
  }

  claim(zip: boolean, origin: string) {
    if (
      this.state?.phase !== 'waiting' ||
      this.state.zip !== zip ||
      this.state.expiresAt <= Date.now()
    )
      return null;
    const id = randomUUID();
    this.receipt = id;
    this.origin = origin;
    this.set({
      ...this.state,
      events: this.addEvent('Browser download detected. Checking the link'),
      phase: 'checking',
      expiresAt: Date.now() + 45000
    });
    return id;
  }

  owns(id: string) {
    return this.receipt === id;
  }
  queued(id: string) {
    if (this.owns(id)) this.clear();
  }
  fallback(id: string) {
    if (!this.state || !this.owns(id) || this.state.phase !== 'checking') return false;
    this.set({
      ...this.state,
      events: this.addEvent('The browser is handling this download', 'attention'),
      phase: 'browser',
      expiresAt: Date.now() + 86400000
    });
    return true;
  }
  finish(id: string, origin: string, status: 'complete' | 'interrupted') {
    if (!this.owns(id) || this.origin !== origin || this.state?.phase !== 'browser') return false;
    this.receipt = null;
    this.set({
      ...this.state,
      events: this.addEvent(
        status === 'complete' ? 'Browser download completed' : 'Browser download interrupted',
        status === 'complete' ? 'success' : 'attention'
      ),
      phase: status,
      expiresAt: 0
    });
    return true;
  }
}
