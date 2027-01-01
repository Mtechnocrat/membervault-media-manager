import { z } from 'zod';
import {
  archiveQuery,
  searchUrl,
  type CinemaLink,
  type CinemaPage,
  type CinemaSearch
} from '@shared/cinema';
import { isSupportedVideoExtension } from '../utils/paths';

type Read = (page: CinemaPage, signal: AbortSignal) => Promise<{ html: string }>;
const idPattern = /^[a-z0-9][a-z0-9_.-]{0,99}$/i;
const license = /^https?:\/\/creativecommons\.org\/publicdomain\/(?:zero|mark)\/1\.0\/?$/i;
const item = z.object({
  identifier: z.string(),
  title: z.string(),
  licenseurl: z.string(),
  year: z.coerce.string().optional()
});
const file = z.object({
  name: z.string(),
  height: z.coerce.number().optional(),
  private: z.unknown().optional()
});

export async function searchArchive(input: CinemaSearch, read: Read, signal: AbortSignal) {
  const url = new URL('https://archive.org/advancedsearch.php');
  url.searchParams.set('q', archiveQuery(input.query));
  for (const field of ['title', 'identifier', 'year', 'licenseurl'])
    url.searchParams.append('fl[]', field);
  url.searchParams.set('output', 'json');
  url.searchParams.set('rows', '40');
  const result = await read({ industry: 'archive', url: url.href }, signal);
  const docs = z
    .object({ response: z.object({ docs: z.array(z.unknown()) }) })
    .parse(JSON.parse(result.html)).response.docs;
  const items: CinemaLink[] = [];
  for (const doc of docs) {
    const parsed = item.safeParse(doc);
    if (!parsed.success) continue;
    const { identifier, title, licenseurl, year } = parsed.data;
    if (!idPattern.test(identifier) || !license.test(licenseurl)) continue;
    items.push({
      title: (title + (year && /^\d{4}$/.test(year) ? ' (' + year + ')' : '')).slice(0, 300),
      url: 'https://archive.org/details/' + identifier
    });
  }
  return { url: searchUrl(input), items };
}

export async function archiveFiles(page: CinemaPage, read: Read, signal: AbortSignal) {
  const identifier = new URL(page.url).pathname.match(/^\/details\/([^/]+)\/?$/)?.[1];
  if (!identifier || !idPattern.test(identifier)) throw new Error('Invalid Archive listing.');
  const result = await read(
    { industry: 'archive', url: 'https://archive.org/metadata/' + identifier },
    signal
  );
  const data = z
    .object({
      metadata: z.object({
        identifier: z.string(),
        licenseurl: z.string(),
        mediatype: z.string(),
        'access-restricted-item': z.unknown().optional()
      }),
      files: z.array(z.unknown())
    })
    .parse(JSON.parse(result.html));
  const meta = data.metadata;
  if (
    meta.identifier !== identifier ||
    meta.mediatype !== 'movies' ||
    !license.test(meta.licenseurl) ||
    meta['access-restricted-item']
  )
    throw new Error('This listing has restricted access or no recognized public domain label.');
  const items: CinemaLink[] = [];
  for (const row of data.files) {
    const parsed = file.safeParse(row);
    if (!parsed.success || parsed.data.private) continue;
    const { name, height } = parsed.data;
    if (!isSupportedVideoExtension(name) || /[\\/]/.test(name) || name.length > 260) continue;
    const url = 'https://archive.org/download/' + identifier + '/' + encodeURIComponent(name);
    if (url.length <= 2048) items.push({ title: (height ? height + 'p · ' : '') + name, url });
    if (items.length === 60) break;
  }
  return items;
}
