import { archiveFiles, searchArchive } from './archive-catalog';
import https from 'node:https';
import { parse, type DefaultTreeAdapterTypes as Html } from 'parse5';
import {
  catalogs,
  qualities,
  exactTitle,
  directoryUrl,
  searchUrl,
  type CinemaLink,
  type CinemaSearch,
  type CinemaPage
} from '@shared/cinema';
import { isSyntaxAllowedUrl, validateAndResolveUrl } from './download/url-security';
import { isSupportedVideoExtension } from '../utils/paths';

export function allowedPage({ industry, url }: CinemaPage) {
  if (url === directoryUrl(industry)) return true;
  if (!isSyntaxAllowedUrl(url)) return false;
  const parsed = new URL(url);
  return !parsed.port && catalogs[industry].hosts.includes(parsed.hostname);
}

const browserOnly =
  'MemberVault couldn’t load this page directly. Your browser has its own session.';

// No third-party scripts, cookies, images or frames run in the application.
async function readPage(
  page: CinemaPage,
  signal: AbortSignal,
  redirects = 0
): Promise<{ url: string; html: string }> {
  if (!allowedPage(page) || redirects > 4)
    throw new Error('Unexpected catalog redirect. Check Modlist for an updated address.');
  const { url, pinnedAddress } = await validateAndResolveUrl(page.url);
  const response = await new Promise<import('http').IncomingMessage>((resolve, reject) => {
    https
      .get(
        url,
        {
          agent: false,
          signal,
          family: pinnedAddress.family,
          lookup: (_host, _opts, callback) =>
            callback(null, pinnedAddress.address, pinnedAddress.family),
          headers: {
            Accept: page.industry === 'archive' ? 'application/json' : 'text/html',
            'Accept-Encoding': 'identity',
            'User-Agent': 'MemberVault/1.0'
          }
        },
        resolve
      )
      .on('error', reject);
  });
  const status = response.statusCode ?? 0;
  if (status >= 300 && status < 400 && response.headers.location) {
    response.destroy();
    return readPage(
      { ...page, url: new URL(response.headers.location, url).href },
      signal,
      redirects + 1
    );
  }
  if (response.headers['cf-mitigated'] === 'challenge') {
    response.destroy();
    throw new Error(browserOnly);
  }
  const expected = page.industry === 'archive' ? 'application/json' : 'text/html';
  if (status !== 200 || !response.headers['content-type']?.includes(expected)) {
    response.destroy();
    throw new Error(
      'Catalog did not return a page (HTTP ' + status + '). Try opening it in your browser.'
    );
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > 2 * 1024 * 1024) throw new Error('Catalog page exceeds 2 MB.');
    chunks.push(chunk);
  }
  const html = Buffer.concat(chunks).toString('utf8');
  if (
    expected === 'text/html' &&
    /<title[^>]*>\s*(?:Just a moment|Verify (?:you are|you're) human)/i.test(html)
  )
    throw new Error(browserOnly);
  return { url: url.href, html };
}

function* elements(node: Html.ParentNode, depth = 0): Generator<Html.Element> {
  if (depth > 80) return;
  for (const child of node.childNodes) {
    if (
      !('tagName' in child) ||
      ['script', 'style', 'template', 'footer', 'aside', 'noscript'].includes(child.tagName)
    )
      continue;
    yield child;
    yield* elements(child, depth + 1);
  }
}
function label(node: Html.ParentNode, depth = 0): string {
  if (depth > 40) return '';
  return node.childNodes
    .map((n): string =>
      'value' in n
        ? n.value
        : 'tagName' in n && !['script', 'style'].includes(n.tagName)
          ? label(n, depth + 1)
          : ''
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractLinks(page: CinemaPage, html: string, mode: 'results' | 'files') {
  return filterCatalogLinks(page, htmlLinks(html, mode), mode);
}

function* htmlLinks(html: string, mode: 'results' | 'files') {
  let context = '';
  for (const node of elements(parse(html))) {
    if (mode === 'files' && /^(?:h[1-6]|p|strong)$/.test(node.tagName)) {
      const heading = label(node);
      if (qualities(heading).length === 1 && heading.length <= 300) context = heading.slice(0, 120);
      else if (/^h[1-6]$/.test(node.tagName)) context = '';
    }
    if (node.tagName !== 'a') continue;
    const href = node.attrs.find((a) => a.name === 'href')?.value;
    if (!href || href.length > 2048) continue;
    yield { url: href, title: label(node).slice(0, 300), context };
  }
}

// Browser-supplied labels and URLs are untrusted. Apply the same constraints as
// the built-in HTML reader before sending any choices to Discover.
export function filterCatalogLinks(
  page: CinemaPage,
  candidates: Iterable<CinemaLink & { context?: string }>,
  mode: 'results' | 'files',
  includeBrowserChoices = false
) {
  const links = new Map<string, CinemaLink>();
  for (const { url: href, title, context } of candidates) {
    const url = URL.parse(href, page.url);
    if (!url || !isSyntaxAllowedUrl(url.href)) continue;
    url.hash = '';
    if (url.href.length > 2048) continue;
    if (mode === 'results') {
      if (
        !allowedPage({ ...page, url: url.href }) ||
        !title ||
        !/^\/(?:download-|(?:movies?|series|tv|web-series)\/)[^/]+\/?$/i.test(url.pathname)
      )
        continue;
      links.set(url.href, { url: url.href, title: title.replace(/^download\s+/i, '') });
    } else if (
      !url.port &&
      !/\b(advert|promo|preview)\b/i.test(title + ' ' + url.pathname) &&
      !/\b(trailer|sample|teaser)\b/i.test(title + ' ' + url.pathname)
    ) {
      const direct = isSupportedVideoExtension(url.pathname) || /\.zip$/i.test(url.pathname);
      if (
        !direct &&
        (!includeBrowserChoices ||
          /\b(?:resume[\s_-]+cloud|cloud[\s_-]+resume|telegram[\s_-]+file)\b/i.test(
            title + ' ' + url.pathname
          ) ||
          /\.[a-z0-9]{1,8}$/i.test(url.pathname) ||
          /^\/(?:download-|(?:movies?|series|tv|web-series)\/)/i.test(url.pathname) ||
          !/\b(?:zip|episodes?|\d{3,4}p|[48]k)\b/i.test((context ?? '') + ' ' + title) ||
          !/\b(?:zip|episodes?|download|\d{3,4}p|[48]k)\b/i.test(title))
      )
        continue;
      const caption = title || url.pathname.split('/').pop()!;
      if (!links.has(url.href))
        links.set(url.href, {
          url: url.href,
          ...(!direct ? { browserOnly: true } : {}),
          title:
            context && !qualities(caption + ' ' + url.pathname).length
              ? context + ' · ' + caption
              : caption
        });
    }
    if (links.size === 60) break;
  }
  return [...links.values()];
}

function formSearchUrl(input: CinemaSearch, home: { url: string; html: string }) {
  const doc = parse(home.html);
  for (const form of elements(doc)) {
    if (form.tagName !== 'form') continue;
    const attr = (el: Html.Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
    const field = [...elements(form)].find(
      (el) =>
        el.tagName === 'input' &&
        (attr(el, 'type') === 'search' ||
          ['s', 'q', 'search', 'query'].includes(attr(el, 'name') ?? ''))
    );
    const name = field && attr(field, 'name');
    if (!name) continue;
    const url = URL.parse(attr(form, 'action') || home.url, home.url);
    if (
      !url ||
      !allowedPage({ industry: input.industry, url: url.href }) ||
      (attr(form, 'method') ?? 'get').toLowerCase() !== 'get'
    )
      throw new Error('This search form requires a browser. Open Modlist to continue.');
    url.searchParams.set(name, input.query.trim());
    return url.href;
  }
  return searchUrl(input, new URL(home.url).hostname);
}

// Cache only catalog routing information, never the user's searches.
const catalogCache = new Map<string, { expires: number; home: { url: string; html: string } }>();
async function catalogHome(input: CinemaSearch, read: typeof readPage, signal: AbortSignal) {
  const cached = catalogCache.get(input.industry);
  if (read === readPage && cached && cached.expires > Date.now()) return cached.home;
  const { industry } = input;

  const directory = await read({ industry, url: directoryUrl(industry) }, signal);
  const target =
    directory.url === directoryUrl(industry)
      ? label(parse(directory.html)).match(/https:\/\/[^\s/]+/i)?.[0]
      : directory.url;
  if (
    !target ||
    !allowedPage({ industry, url: target }) ||
    new URL(target).hostname === 'modlist.in'
  )
    throw new Error('Modlist returned an unfamiliar address. Open the directory to check it.');
  const home =
    directory.url === target
      ? directory
      : await read({ industry, url: new URL(target).href }, signal);
  if (read === readPage) catalogCache.set(industry, { home, expires: Date.now() + 300000 });
  return home;
}

export async function searchCinema(input: CinemaSearch, read = readPage) {
  const signal = AbortSignal.timeout(18000);
  const { industry } = input;
  if (industry === 'archive') return searchArchive(input, read, signal);
  const home = await catalogHome(input, read, signal);
  const result = await read({ industry, url: formSearchUrl(input, home) }, signal);
  const items = extractLinks({ industry, url: result.url }, result.html, 'results');
  if (
    !items.length &&
    !/no results|not found|nothing found|no posts|no matches/i.test(label(parse(result.html)))
  )
    throw new Error('Could not read search results. Try the search in your browser.');
  items.sort(
    (a, b) => Number(exactTitle(input.query, b.title)) - Number(exactTitle(input.query, a.title))
  );
  return { url: result.url, items };
}

export async function cinemaFiles(page: CinemaPage, read = readPage) {
  if (page.industry === 'archive') return archiveFiles(page, read, AbortSignal.timeout(12000));
  const detail = await read(page, AbortSignal.timeout(12000));
  return extractLinks({ ...page, url: detail.url }, detail.html, 'files');
}
