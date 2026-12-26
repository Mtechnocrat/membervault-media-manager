import type { DownloadItem, DownloadQueue } from '@shared/types';
import type { DownloadRepository } from '../../database/repositories/download.repository';

export class DownloadQueueService {
  constructor(
    private readonly downloadRepo: DownloadRepository,
    private readonly getGlobalMaxConcurrency: () => number
  ) {}

  public listQueues(): DownloadQueue[] {
    return this.downloadRepo.listQueues();
  }

  public createQueue(name: string, maxConcurrency = 2): DownloadQueue {
    return this.downloadRepo.createQueue(name, maxConcurrency);
  }

  public updateQueue(
    id: string,
    patch: { name?: string; maxConcurrency?: number }
  ): DownloadQueue | null {
    return this.downloadRepo.updateQueue(id, patch);
  }

  public removeQueue(id: string): boolean {
    return this.downloadRepo.removeQueue(id);
  }

  /**
   * Selects queued downloads eligible to start right now, honoring both
   * global concurrency and each queue's max concurrency, ordered by priority DESC.
   */
  public pickRunnable(activeDownloadIds: Set<string>): DownloadItem[] {
    const globalLimit = Math.max(1, this.getGlobalMaxConcurrency());
    const availableGlobalSlots = globalLimit - activeDownloadIds.size;
    if (availableGlobalSlots <= 0) return [];

    const queues = this.downloadRepo.listQueues();
    const queueMap = new Map(queues.map((q) => [q.id, q]));
    const activeByQueue = new Map<string, number>();

    for (const q of queues) {
      activeByQueue.set(q.id, q.activeCount);
    }

    const candidates = this.downloadRepo.listNextQueued(50);
    const chosen: DownloadItem[] = [];

    for (const item of candidates) {
      if (chosen.length >= availableGlobalSlots) break;
      if (activeDownloadIds.has(item.id)) continue;
      const queue = queueMap.get(item.queueId);
      const qLimit = queue?.maxConcurrency ?? 2;
      const qActive = activeByQueue.get(item.queueId) ?? 0;
      if (qActive >= qLimit) continue;

      chosen.push(item);
      activeByQueue.set(item.queueId, qActive + 1);
    }

    return chosen;
  }
}
