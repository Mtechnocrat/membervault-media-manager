import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import https from 'node:https';
import type { IncomingMessage, ClientRequest } from 'node:http';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthorizedHttpProvider } from '@main/services/download/providers/authorized-http.provider';
import { cinemaFiles } from '@main/services/cinema.service';

afterEach(() => vi.restoreAllMocks());

it.each([
  ['video/mp4', 'episode.mp4', true],
  ['text/html', 'episode.mp4', false],
  ['video/mp4', 'installer.exe', false]
] as const)(
  'rechecks %s and %s on transfer after a successful probe',
  async (mime, name, valid) => {
    const [file] = await cinemaFiles(
      { industry: 'bollywood', url: 'https://moviesleech.baby/download-test/' },
      async ({ url }) => ({
        url,
        html: '<a href="https://files.example/episode.mp4">Episode 1</a>'
      })
    );
    const provider = new AuthorizedHttpProvider({
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }]
    });
    const bytes = Buffer.from('test payload');
    const request = (opts: https.RequestOptions, callback: (response: IncomingMessage) => void) => {
      const head = opts.method === 'HEAD';
      const response = Object.assign(Readable.from(head ? [] : [bytes]), {
        statusCode: 200,
        headers: {
          'content-type': head ? 'video/mp4' : mime,
          'content-length': String(bytes.length),
          'content-disposition': 'attachment; filename="' + (head ? 'episode.mp4' : name) + '"'
        }
      });
      return Object.assign(new EventEmitter(), {
        end: () => callback(response as unknown as IncomingMessage)
      }) as ClientRequest;
    };
    vi.spyOn(https, 'request').mockImplementation(request as typeof https.request);
    expect((await provider.probe(file.url)).downloadable).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), 'cinema-test-'));
    try {
      const tempPath = join(dir, 'episode.part');
      const transfer = provider.download({
        url: file.url,
        downloadId: 'fixture',
        tempPath,
        resumeFromBytes: 0,
        expectedEtag: null,
        signal: new AbortController().signal,
        onProgress: vi.fn(),
        onDiskSpaceCheck: async () => {}
      });
      if (valid) {
        await expect(transfer).resolves.toMatchObject({
          fileName: name,
          downloadedBytes: bytes.length
        });
        expect(readFileSync(tempPath)).toEqual(bytes);
      } else await expect(transfer).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA' });
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }
);
