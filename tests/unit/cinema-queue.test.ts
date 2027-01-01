import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import https from 'node:https';
import type { IncomingMessage, ClientRequest } from 'node:http';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { DatabaseManager } from '@main/database/connection';
import { AppContext } from '@main/ipc/context';
import { Logger } from '@main/services/logger.service';
import { initAppPaths } from '@main/utils/paths';
import { cinemaFiles } from '@main/services/cinema.service';
import { describeFile } from '@shared/cinema';
import dns from 'node:dns';

it.each(['motion.webm', 'season.zip', 'invalid.zip'])(
  'queues a catalog file through the real manager and storage: %s',
  async (name) => {
    const zip = name.endsWith('.zip');
    const bytes = readFileSync('tests/fixtures/' + (name === 'invalid.zip' ? 'motion.webm' : name));
    const dir = mkdtempSync(join(tmpdir(), 'mv-cinema-'));
    const paths = initAppPaths(dir);
    const db = new DatabaseManager(':memory:');
    const ctx = new AppContext(db, paths, new Logger(paths.logsDir), () => null);
    try {
      vi.spyOn(
        dns.promises as {
          lookup: (name: string, opts: { all: true }) => Promise<dns.LookupAddress[]>;
        },
        'lookup'
      ).mockImplementation(async () => [{ address: '93.184.216.34', family: 4 }]);
      const request = (
        opts: https.RequestOptions,
        callback: (response: IncomingMessage) => void
      ) => {
        const stream = Object.assign(Readable.from(opts.method === 'HEAD' ? [] : [bytes]), {
          statusCode: 200,
          headers: {
            'content-type': zip ? 'application/zip' : 'video/webm',
            'content-length': String(bytes.length)
          }
        });
        return Object.assign(new EventEmitter(), {
          end: () => callback(stream as unknown as IncomingMessage)
        }) as ClientRequest;
      };
      vi.spyOn(https, 'request').mockImplementation(request as typeof https.request);
      const [file] = await cinemaFiles(
        { industry: 'hollywood', url: 'https://moviesmod.ceo/download-motion/' },
        async ({ url }) => ({
          url,
          html: '<a href="https://files.example/' + name + '">Motion 720p</a>'
        })
      );
      expect(describeFile(file)).toMatchObject({ quality: '720p', zip });
      expect((await ctx.downloadManager.probeUrl(file.url)).downloadable).toBe(true);
      const item = await ctx.downloadManager.enqueue({ sourceUrl: file.url, title: 'Motion' });
      await vi.waitFor(() =>
        expect(ctx.downloadRepo.getById(item.id)?.status).toBe(
          name === 'invalid.zip' ? 'failed' : 'completed'
        )
      );
      const saved = ctx.downloadRepo.getById(item.id)!;
      if (name === 'invalid.zip') expect(saved.errorCode).toBe('INVALID_ZIP');
      else expect(readFileSync(saved.destinationPath!)).toEqual(bytes);
      expect(Boolean(ctx.mediaRepo.getByVideoId(item.videoId))).toBe(!zip);
    } finally {
      await ctx.downloadManager.shutdownAsync();
      vi.restoreAllMocks();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
);
