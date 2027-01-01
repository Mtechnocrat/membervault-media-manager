import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { catalogs, exactTitle, type BrowserHandoff, type Industry } from '@shared/cinema';
import { allowedPage, filterCatalogLinks } from '../cinema.service';

const report = z.object({
  requestId: z.string().uuid(),
  links: z
    .array(
      z.object({
        url: z.string().url().max(2048),
        title: z.string().trim().max(300),
        context: z.string().max(120).optional()
      })
    )
    .min(1)
    .max(60)
});

export function catalogRequest(industry: Industry, url: string) {
  if (industry === 'archive' || !allowedPage({ industry, url })) return null;
  const target = new URL(url);
  if (!catalogs[industry].hosts.includes(target.hostname)) return null;
  const slug = target.pathname.match(/^\/search\/([^/]+)\/?$/i)?.[1];
  let query = ['s', 'q', 'query', 'search']
    .map((key) => target.searchParams.get(key))
    .find(Boolean);
  if (slug) {
    try {
      query = decodeURIComponent(slug.replace(/\+/g, ' '));
    } catch {
      return null;
    }
  }
  const listing = /^\/(?:download-|(?:movies?|series|tv|web-series)\/)[^/]+\/?$/i.test(
    target.pathname
  );
  if (!listing && !query) return null;
  target.hash = '';
  if (query && !listing) {
    target.pathname = '/';
    target.search = '';
    target.searchParams.set('s', query.trim().toLowerCase().replace(/\s+/g, ' '));
  }
  target.pathname = target.pathname.replace(/\/$/, '');
  // Compare locally in the extension. No browsing history or search text
  // needs to cross the bridge just to discover whether a page matches.
  return {
    page: { industry, url },
    query,
    ticket: {
      requestId: randomUUID(),
      digest: createHash('sha256').update(target.href).digest('hex'),
      kind: listing ? ('files' as const) : ('results' as const)
    }
  };
}

export type CatalogRequest = NonNullable<ReturnType<typeof catalogRequest>>;

export function readCatalogReport(
  task: CatalogRequest,
  payload: unknown
): BrowserHandoff['catalog'] {
  const parsed = report.safeParse(payload);
  if (!parsed.success || parsed.data.requestId !== task.ticket.requestId) return;
  const kind = task.ticket.kind;
  const items = filterCatalogLinks(task.page, parsed.data.links, kind, true);
  if (!items.length) return;
  if (kind === 'results' && task.query) {
    const query = task.query;
    items.sort((a, b) => Number(exactTitle(query, b.title)) - Number(exactTitle(query, a.title)));
  }
  return { kind, items };
}
