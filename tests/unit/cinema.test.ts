import { describe, expect, it } from 'vitest';
import {
  allowedPage,
  cinemaFiles,
  extractLinks,
  searchCinema
} from '@main/services/cinema.service';
import {
  qualities,
  describeFile,
  preferDescriptiveOptions,
  isSeries,
  directoryUrl,
  exactTitle,
  searchUrl,
  type CinemaPage
} from '@shared/cinema';

const page: CinemaPage = { industry: 'hollywood', url: 'https://moviesmod.ceo/download-example/' };

describe('Cinema', () => {
  it.each(['hollywood', 'bollywood'] as const)(
    'routes %s through Modlist and submits the actual catalog form',
    async (industry) => {
      const host = industry === 'hollywood' ? 'moviesmod.ceo' : 'moviesleech.baby';
      const urls: string[] = [];
      const query = 'A & B हिंदी';
      const pages = [
        '<h4>Redirecting to https://' + host + '</h4>',
        '<nav><form action="/find"><input type="search" name="q"></form></nav>',
        '<h2><a href="/download-example/">Download A &amp; B हिंदी (2020) <b>720p</b></a></h2>'
      ];
      const result = await searchCinema({ industry, query }, async ({ url }) => {
        urls.push(url);
        return { url, html: pages.shift()! };
      });
      expect(urls).toEqual([
        directoryUrl(industry),
        'https://' + host + '/',
        'https://' + host + '/find?' + new URLSearchParams({ q: query })
      ]);
      expect(result.items).toEqual([
        { title: 'A & B हिंदी (2020) 720p', url: 'https://' + host + '/download-example/' }
      ]);
    }
  );

  it('rejects cross-catalog routing and untrusted pages', async () => {
    for (const url of [
      'http://moviesmod.ceo',
      'https://moviesmod.ceo.example',
      'https://moviesmod.ceo:8080',
      'https://user@moviesmod.ceo',
      'https://moviesleech.baby',
      directoryUrl('bollywood')
    ]) {
      expect(allowedPage({ ...page, url })).toBe(false);
    }
    await expect(
      searchCinema({ industry: page.industry, query: 'Film' }, async ({ url }) => ({
        url,
        html: 'Redirecting to https://moviesleech.baby'
      }))
    ).rejects.toThrow('unfamiliar');
  });

  it('rejects external form actions before sending search terms', async () => {
    await expect(
      searchCinema({ industry: page.industry, query: 'Film' }, async () => ({
        url: page.url,
        html: '<form action="//bad.example"><input name="s"></form>'
      }))
    ).rejects.toThrow('browser');
  });

  it('distinguishes empty results from a browser challenge', async () => {
    const input = { industry: page.industry, query: 'A & B' };
    expect(searchUrl(input)).toBe('https://moviesmod.ceo/?s=A+%26+B');
    const read = async () => ({ url: page.url, html: 'No results found' });
    expect((await searchCinema(input, read)).items).toEqual([]);
    await expect(
      searchCinema(input, async () => ({ url: page.url, html: 'Please wait' }))
    ).rejects.toThrow('browser');
  });

  it('ignores duplicate results, scripts and unrelated destinations', () => {
    const html =
      '<script><a href="/download-ad/">ad</a></script><a href="/download-example/">Example</a><a href="/download-example/#more">Example</a><a href="//other.example/download-ad/">ad</a><a href="/category/download/">More</a>';
    expect(extractLinks(page, html, 'results')).toEqual([{ url: page.url, title: 'Example' }]);
  });

  it('extracts separate episodes and rejects non-media, private, and trailer links', async () => {
    const html = [
      '/one.mkv',
      '/two.mp4?key=abc',
      '/one.mkv#dup',
      '/sample.mp4',
      '/trailer.mp4',
      'http://host/file.mp4',
      'https://127.0.0.1/media.mp4',
      '/more.zip',
      '/ad.exe',
      'javascript:void(0)'
    ]
      .map((href, i) => '<a href="' + href + '">Episode ' + (i + 1) + '</a>')
      .join('');
    const files = await cinemaFiles(page, async ({ url }) => ({ url, html }));
    expect(files.map((f) => f.url)).toEqual([
      'https://moviesmod.ceo/one.mkv',
      'https://moviesmod.ceo/two.mp4?key=abc',
      'https://moviesmod.ceo/more.zip'
    ]);
    expect(extractLinks(page, '<a href="https://example.org/redirect">Click</a>', 'files')).toEqual(
      []
    );
  });

  it('separates series editions, season ZIPs and episode files', () => {
    expect(qualities('480p · 720P | 1080p | 2160p 4K')).toEqual(['480p', '720p', '1080p', '4K']);
    expect(isSeries('The Example (Season 1)')).toBe(true);
    expect(isSeries('S02E04')).toBe(true);
    const options = extractLinks(
      page,
      '<h3>Season 1 720p</h3><a href="/s1.zip">Full ZIP</a><a href="/01.webm">Episode 1</a><a href="/02.1080p.mkv">Episode 2</a>',
      'files'
    ).map(describeFile);
    expect(options.map((o) => [o.quality, o.zip])).toEqual([
      ['720p', true],
      ['720p', false],
      ['1080p', false]
    ]);
  });

  it('prefers full listing labels over quality-only entries without losing distinct episodes', () => {
    const full = {
      title: 'Download Dune (1984) (Hindi-English) 480p [400MB] · Download Links',
      url: 'https://example.org/full',
      browserOnly: true
    };
    const choices = [
      { title: '480p', url: 'https://example.org/a', browserOnly: true },
      { title: '480p', url: 'https://example.org/b', browserOnly: true },
      full,
      { title: '720p', url: 'https://example.org/c', browserOnly: true },
      { title: 'Episode 1 480p', url: 'https://example.org/e1.mp4' },
      { title: 'Episode 2 480p', url: 'https://example.org/e2.mp4' },
      { title: '480p', url: 'https://example.org/season-480p.zip' }
    ];
    expect(preferDescriptiveOptions(choices).map(({ url }) => url)).toEqual([
      full.url,
      'https://example.org/c',
      'https://example.org/e1.mp4',
      'https://example.org/e2.mp4',
      'https://example.org/season-480p.zip'
    ]);
  });

  it('does not automatically select sequels, similar Hindi titles or another year', () => {
    expect(exactTitle('the journey', 'The Journey (2025) 720p')).toBe(true);
    expect(exactTitle('the journey 2025', 'The Journey (2025) 720p')).toBe(true);
    expect(exactTitle('The Journey 2024', 'The Journey (2025)')).toBe(false);
    expect(exactTitle('Journey', 'Journey 2 (2025)')).toBe(false);
    expect(exactTitle('काल', 'कल (2025)')).toBe(false);
  });
});
