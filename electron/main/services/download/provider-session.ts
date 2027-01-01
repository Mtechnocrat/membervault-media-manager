import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ProviderStep } from '@shared/cinema';

export interface ProviderChoice {
  url: string;
  quality: string;
  route: 'cloud' | 'telegram';
  title?: string;
}

const event = z.object({
  id: z.string().uuid(),
  action: z.enum([
    'status',
    'manual',
    'checkpoint',
    'progress',
    'unexpected',
    'fast',
    'retry',
    'backup',
    'resume',
    'cloud',
    'generating',
    'download',
    'telegram',
    'failed'
  ]),
  page: z.string().uuid().optional(),
  checkpoint: z.enum(['continue', 'generate', 'go']).optional(),
  progress: z.number().int().min(0).max(100).optional(),
  file: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional()
});

// The desktop serializes steps across tabs. Two copies of a page cannot
// claim the same click, even if both loaded before either finished.
export class ProviderSession {
  readonly id = randomUUID();
  step: ProviderStep = 'server';
  private waitingForUser = false;
  private unexpectedPage = false;
  private owner?: string;
  private file?: string;
  private launched = false;
  private readonly cloudPages = new Set<string>();
  private generationClicked = false;
  private progress?: number;
  constructor(private readonly choice: ProviderChoice) {}

  launch(id: string) {
    if (id !== this.id || this.launched) return null;
    this.launched = true;
    return this.choice.url;
  }

  advance(payload: unknown, origin: string) {
    const input = event.safeParse(payload);
    if (
      !input.success ||
      input.data.id !== this.id ||
      !this.launched ||
      (this.owner && this.owner !== origin)
    )
      return null;
    const { action, file, page, checkpoint, progress } = input.data;
    const cloud = this.choice.route === 'cloud';
    switch (action) {
      case 'status':
        break;
      case 'unexpected':
        if (!['server', 'retry', 'fast', 'backup'].includes(this.step) || this.waitingForUser)
          return null;
        this.unexpectedPage = true;
        break;
      case 'manual':
        if (this.step !== 'fast' && this.step !== 'backup') return null;
        this.unexpectedPage = false;
        this.waitingForUser = true;
        break;
      case 'checkpoint':
        if (!this.waitingForUser || !checkpoint || !['fast', 'backup'].includes(this.step))
          return null;
        break;
      case 'progress':
        if (!['cloud', 'generating'].includes(this.step) || progress === undefined) return null;
        this.progress = progress;
        break;
      case 'fast':
        if (this.step !== 'server') return null;
        break;
      case 'retry':
        if (this.step !== 'fast') return null;
        this.launched = false;
        break;
      case 'backup':
        if (this.step !== 'retry') return null;
        break;
      case 'failed':
        if (this.step !== 'backup') return null;
        break;
      case 'telegram':
      case 'resume':
        if (
          (action === 'resume') !== cloud ||
          !file ||
          !this.waitingForUser ||
          (this.step !== 'fast' && this.step !== 'backup')
        )
          return null;
        this.file = file;
        break;
      case 'cloud':
        if (
          !cloud ||
          !page ||
          this.cloudPages.has(page) ||
          this.cloudPages.size >= 3 ||
          !['resume', 'cloud', 'generating'].includes(this.step) ||
          !file ||
          this.file !== file
        )
          return null;
        this.cloudPages.add(page);
        break;
      case 'generating':
        if (
          !cloud ||
          this.generationClicked ||
          !['resume', 'cloud'].includes(this.step) ||
          !file ||
          this.file !== file
        )
          return null;
        this.generationClicked = true;
        break;
      case 'download':
        if (!cloud || !['resume', 'generating'].includes(this.step) || !file || this.file !== file)
          return null;
        break;
    }
    this.owner = origin;
    if (
      action !== 'status' &&
      action !== 'manual' &&
      action !== 'unexpected' &&
      action !== 'checkpoint' &&
      action !== 'progress'
    ) {
      this.unexpectedPage = false;
      this.step = action;
      this.waitingForUser = false;
    }
    return {
      step: this.step,
      waitingForUser: this.waitingForUser,
      unexpectedPage: this.unexpectedPage,
      cloudPages: [...this.cloudPages],
      generationClicked: this.generationClicked,
      progress: this.progress,
      quality: this.choice.quality,
      route: this.choice.route
    };
  }
}
