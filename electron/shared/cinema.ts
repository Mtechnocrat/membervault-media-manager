export const catalogs = {
  hollywood: { label: 'Hollywood', name: 'MoviesMod', hosts: ['moviesmod.ceo', 'moviesmod.deal'] },
  bollywood: { label: 'Bollywood', name: 'MoviesLeech', hosts: ['moviesleech.baby'] },
  archive: { label: 'Public domain', name: 'Internet Archive', hosts: ['archive.org'] }
};

export type Industry = keyof typeof catalogs;
export interface CinemaLink {
  browserOnly?: boolean;
  title: string;
  url: string;
}
export interface CinemaSearch {
  industry: Industry;
  query: string;
}
export interface CinemaPage {
  industry: Industry;
  url: string;
}

export function directoryUrl(industry: Industry) {
  if (industry === 'archive') return 'https://archive.org/details/movies';
  return 'https://modlist.in/?type=' + industry;
}

export function searchUrl({ industry, query }: CinemaSearch, host = catalogs[industry].hosts[0]) {
  const url = new URL('https://' + host);
  if (industry === 'archive') {
    url.pathname = '/search';
    url.searchParams.set('query', archiveQuery(query));
  } else url.searchParams.set('s', query.trim());
  return url.href;
}

export function browserSearchUrl(input: CinemaSearch) {
  const query = input.query.trim();
  if (input.industry !== 'hollywood' || !query || /^\.{1,2}$/.test(query)) return searchUrl(input);
  return (
    'https://' + catalogs.hollywood.hosts[0] + '/search/' + encodeURIComponent(query.toLowerCase())
  );
}

export function exactTitle(query: string, title: string) {
  const normalize = (s: string) =>
    s
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .trim();
  const match = title.match(/^(.+?)\s*\(((?:19|20)\d\d)\)/);
  return (
    normalize(query) !== '' &&
    (normalize(query) === normalize(title) ||
      (!!match &&
        [normalize(match[1]), normalize(match[1] + ' ' + match[2])].includes(normalize(query))))
  );
}

export function qualities(text: string) {
  return Array.from(
    new Set(
      Array.from(
        text.matchAll(/(?:^|[^\d])(360|480|540|576|720|1080|1440|2160|4320)\s*p|\b(4k|8k)\b/gi),
        (match) => {
          const value = (match[1] || match[2]).toLowerCase();
          if (value === '2160' || value === '4k') return '4K';
          if (value === '4320' || value === '8k') return '8K';
          return value + 'p';
        }
      )
    )
  );
}

export function describeFile(file: CinemaLink) {
  const path = new URL(file.url).pathname;
  const quality = qualities(file.title)[0] ?? qualities(path)[0] ?? 'Unspecified';
  const zip = /\.zip$/i.test(path) || (!!file.browserOnly && /\bzip\b/i.test(file.title));
  return { ...file, quality, zip };
}
// Keep the destination URLs unchanged. A quality-only label provides no
// distinction when the listing also supplied a complete label for that choice.
export function preferDescriptiveOptions(files: CinemaLink[]) {
  const described = files.map(describeFile);
  const bareQuality = (title: string) =>
    /^(?:360|480|540|576|720|1080|1440|2160|4320)\s*p$|^[48]k$/i.test(title.trim());
  return described.filter(
    (file) =>
      !bareQuality(file.title) ||
      !described.some(
        (other) =>
          other.url !== file.url &&
          other.quality === file.quality &&
          other.zip === file.zip &&
          !bareQuality(other.title)
      )
  );
}
export function isSeries(text: string) {
  return /\b(?:seasons?|series|episodes?|ep\s*\d+|s\d{1,2}(?:e\d{1,3})?)\b/i.test(text);
}

export type ProviderStep =
  | 'server'
  | 'fast'
  | 'retry'
  | 'backup'
  | 'resume'
  | 'cloud'
  | 'generating'
  | 'download'
  | 'telegram'
  | 'failed';

export interface HandoffEvent {
  id: string;
  at: number;
  text: string;
  tone: 'normal' | 'attention' | 'success';
}

export interface BrowserHandoff {
  title?: string;
  preview?: { image: string; at: number };
  preparationPercent?: number;
  events?: HandoffEvent[];
  providerStep?: ProviderStep;
  waitingForUser?: boolean;
  unexpectedPage?: boolean;
  waitingForCatalog?: boolean;
  catalog?: { kind: 'results' | 'files'; items: CinemaLink[] };
  // The originating Discover page, including any quality text fragment.
  pageUrl?: string;
  phase: 'waiting' | 'checking' | 'browser' | 'complete' | 'interrupted' | 'expired';
  zip: boolean;
  source: string;
  expiresAt: number;
}

export function archiveQuery(query: string) {
  const title = query
    .replace(/[^\p{L}\p{N}\p{M} ]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  if (!title) return 'identifier:__empty_search__';
  const licenses = ['https', 'http'].flatMap((scheme) =>
    ['zero', 'mark'].map(
      (kind) => 'licenseurl:"' + scheme + '://creativecommons.org/publicdomain/' + kind + '/1.0/"'
    )
  );
  return 'mediatype:movies AND title:"' + title + '" AND (' + licenses.join(' OR ') + ')';
}
