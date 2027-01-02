import { CatalogBrowserActions } from '../components/download/CatalogBrowserActions';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  Clapperboard,
  Download,
  FileArchive,
  Film,
  History,
  ListVideo,
  LoaderCircle,
  Search,
  Tv,
  X
} from 'lucide-react';
import {
  catalogs,
  describeFile,
  preferDescriptiveOptions,
  directoryUrl,
  isSeries,
  qualities,
  browserSearchUrl,
  type Industry,
  type CinemaLink,
  type CinemaSearch
} from '@shared/cinema';
import type { AppResult, DashboardStats } from '@shared/types';
import { useApp } from '../app/AppContext';
import { VideoCard } from '../components/video/VideoCard';
import './cinema.css';

let recent: CinemaSearch[] = [];
function unwrap<T>(result: AppResult<T>) {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}
function nameOf(title: string) {
  return title.match(/^.+?\((?:19|20)\d{2}\)/)?.[0] ?? title.split('||')[0].trim();
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Catalog unavailable. Try opening the listing in your browser.';
}

function TitleRow({ item, choose }: { item: CinemaLink; choose: () => void }) {
  const series = isSeries(item.title);
  const Icon = series ? Tv : Film;
  const name = nameOf(item.title);
  return (
    <button type="button" className="title-row" onClick={choose}>
      <span className="type-icon">
        <Icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <strong>{name}</strong>
        <small>
          {item.title.slice(name.length).replace(/^[\s|]+/, '') || (series ? 'Series' : 'Movie')}
        </small>
      </span>
      <ArrowRight size={16} />
    </button>
  );
}

function LibraryShelf() {
  const { navigate, refreshToken } = useApp();
  const [stats, setStats] = useState<DashboardStats>();
  useEffect(() => {
    let live = true;
    void window.memberVault.dashboard.get().then((r) => {
      if (live && r.ok) setStats(r.data);
    });
    return () => {
      live = false;
    };
  }, [refreshToken]);
  if (!stats) return null;
  const resume = stats.continueLearning.length > 0;
  const items = (resume ? stats.continueLearning : stats.recentlyAdded).slice(0, 4);
  if (!items.length) return null;
  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h2>{resume ? 'Continue watching' : 'Recently added'}</h2>
        <button className="cinema-link" onClick={() => navigate('library')}>
          View library <ArrowRight size={15} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {items.map((video) => (
          <VideoCard
            key={video.id}
            video={video}
            onOpen={() => navigate('video_detail', { videoId: video.id })}
          />
        ))}
      </div>
    </section>
  );
}

function FilePicker({
  item,
  industry,
  back,
  fromBrowser
}: {
  item: CinemaLink;
  industry: Industry;
  back: () => void;
  fromBrowser: boolean;
}) {
  const { navigate, bumpRefresh, notify, handoff } = useApp();
  const [files, setFiles] = useState<CinemaLink[] | null>(null);
  const [error, setError] = useState('');
  const [queueError, setQueueError] = useState('');
  const [quality, setQuality] = useState('');
  const [providerRoute, setProviderRoute] = useState<'cloud' | 'telegram'>('cloud');
  const [format, setFormat] = useState<'zip' | 'episodes' | ''>('');
  const [busy, setBusy] = useState(false);
  const api = window.memberVault;
  useEffect(() => {
    if (fromBrowser) {
      setFiles([]);
      return;
    }
    let live = true;
    void api.cinema
      .files({ industry, url: item.url })
      .then(unwrap)
      .then((list) => {
        if (live) setFiles(list);
      })
      .catch((err) => {
        if (live) {
          setFiles([]);
          setError(message(err));
        }
      });
    return () => {
      live = false;
    };
  }, [industry, item.url, api, fromBrowser]);
  const returned =
    handoff?.phase === 'waiting' &&
    handoff.catalog?.kind === 'files' &&
    handoff.pageUrl?.split('#')[0] === item.url.split('#')[0]
      ? handoff.catalog.items
      : null;
  useEffect(() => {
    if (!returned) return;
    setFiles(returned);
    setError('');
    setQueueError('');
    const choices = Array.from(new Set(returned.map((file) => describeFile(file).quality)));
    if (choices.length === 1) setQuality(choices[0]);
  }, [returned]);
  const options = preferDescriptiveOptions(
    (files ?? []).filter((file) => !file.browserOnly || returned)
  );
  const series =
    isSeries(item.title) ||
    options.some((f) => f.zip || isSeries(f.title) || isSeries(new URL(f.url).pathname));
  const available = Array.from(new Set(options.map((f) => f.quality)));
  const levels = available.length ? available : qualities(item.title);
  const selected = options.filter((f) => !levels.length || f.quality === quality);
  const ready = (!levels.length || !!quality) && (!series || !!format);
  const matches = selected.filter((f) => f.zip === (format === 'zip'));
  const listing = new URL(item.url);
  if (quality && quality !== 'Unspecified') listing.hash = ':~:text=' + encodeURIComponent(quality);
  async function queue(file: ReturnType<typeof describeFile>) {
    setBusy(true);
    setQueueError('');
    try {
      if (file.browserOnly) {
        unwrap(
          await api.cinema.open({ industry, url: listing.href, choiceUrl: file.url, providerRoute })
        );
        navigate('activity');
        return;
      }
      const probe = unwrap(await api.downloads.probeUrl(file.url));
      if (
        !probe.downloadable ||
        !probe.fileName ||
        (file.zip ? probe.mimeType !== 'application/zip' : !probe.mimeType?.startsWith('video/'))
      )
        throw new Error(
          probe.reason ||
            'The link returned a different file type. Try the listing in your browser.'
        );
      unwrap(
        await api.downloads.enqueue({
          sourceUrl: file.url,
          title: [
            nameOf(item.title),
            quality === 'Unspecified' ? '' : quality,
            file.zip ? 'Season ZIP' : series ? file.title : ''
          ]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 300),
          channelName: catalogs[industry].name,
          tags: [catalogs[industry].label, 'Cinema', file.zip ? 'ZIP' : series ? 'Series' : 'Movie']
        })
      );
      if (returned) void api.cinema.dismiss();
      bumpRefresh();
      notify('success', 'Added to Download Center.');
      navigate('downloads');
    } catch (err) {
      setQueueError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mv-card picker p-6">
      <button className="cinema-link mb-4" disabled={busy} onClick={back}>
        <ChevronLeft size={16} />
        Back to results
      </button>
      <h2>{nameOf(item.title)}</h2>
      <p className="sub mt-1">{item.title.slice(nameOf(item.title).length)}</p>
      {!files && (
        <p role="status">
          <LoaderCircle size={16} className="inline animate-spin" /> Checking available files…
        </p>
      )}
      {files && (
        <>
          {levels.length > 0 && (
            <fieldset disabled={busy}>
              <legend>
                {available.length ? 'Choose quality' : 'Quality listed by the catalog'}
              </legend>
              {levels.map((level) => (
                <button
                  key={level}
                  aria-pressed={quality === level}
                  onClick={() => {
                    setQueueError('');
                    setQuality(level);
                    setFormat('');
                  }}
                >
                  {level === 'Unspecified' ? 'Quality unknown' : level}
                  {!available.includes(level) && <small>Check on site</small>}
                  {quality === level && <Check size={15} />}
                </button>
              ))}
            </fieldset>
          )}
          {series && (!levels.length || quality) && (
            <fieldset disabled={busy}>
              <legend>How would you like the series?</legend>
              {(['zip', 'episodes'] as const).map((mode) => {
                const supported = selected.some((f) => f.zip === (mode === 'zip'));
                return (
                  <button
                    key={mode}
                    aria-pressed={format === mode}
                    onClick={() => {
                      setQueueError('');
                      setFormat(mode);
                    }}
                  >
                    {mode === 'zip' ? <FileArchive size={16} /> : <ListVideo size={16} />}
                    {mode === 'zip' ? 'Season ZIP' : 'Episode by episode'}
                    {!supported && <small>Check on site</small>}
                  </button>
                );
              })}
            </fieldset>
          )}
          {ready && matches.some((file) => file.browserOnly) && (
            <fieldset disabled={busy}>
              <legend>Where should the file open after verification?</legend>
              {(['cloud', 'telegram'] as const).map((route) => (
                <button
                  key={route}
                  type="button"
                  aria-pressed={providerRoute === route}
                  onClick={() => setProviderRoute(route)}
                >
                  {route === 'cloud' ? 'Download Center' : 'Telegram'}
                  {providerRoute === route && <Check size={15} />}
                </button>
              ))}
            </fieldset>
          )}
          {ready && matches.length > 0 && (
            <div className="download-choices">
              {matches.length > 1 && <p className="sub">Choose the file you want to download.</p>}
              {matches.map((file) => (
                <div className="download-choice" key={file.url}>
                  <strong>{file.title}</strong>
                  <button
                    disabled={busy}
                    className="mv-btn-primary download-start"
                    data-busy={busy}
                    onClick={() => void queue(file)}
                  >
                    {busy ? (
                      <LoaderCircle size={18} className="animate-spin" />
                    ) : (
                      <Download size={18} />
                    )}
                    {busy ? 'Starting…' : 'Download'}
                  </button>
                </div>
              ))}
            </div>
          )}
          {format === 'zip' && (
            <p className="sub mt-3">
              ZIPs stay in Download Center. Extract trusted archives yourself, then import the
              episodes. Browser tracking can capture the next ZIP for up to fifteen minutes during a
              provider download.
            </p>
          )}
        </>
      )}
      {files && (
        <div className="mt-4">
          {queueError && (
            <p role="alert" className="mb-3 text-sm">
              {queueError}
            </p>
          )}
          <CatalogBrowserActions
            industry={industry}
            url={listing.href}
            disabled={busy}
            listingZip={format === 'zip'}
            error={
              error ||
              (ready && !matches.length
                ? 'No direct file found for this choice. Check the listing in your browser.'
                : '')
            }
          />
        </div>
      )}
    </section>
  );
}

export function CinemaPage() {
  const [industry, setIndustry] = useState<Industry>('hollywood');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CinemaLink[] | null>(null);
  const [picked, setPicked] = useState<CinemaLink | null>(null);
  const [suggestions, setSuggestions] = useState<CinemaLink[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestionsReady, setSuggestionsReady] = useState(false);
  const [index, setIndex] = useState(-1);
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [browser, setBrowser] = useState('');
  const [fromBrowser, setFromBrowser] = useState(false);
  const [history, setHistory] = useState(recent);
  const generation = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const source = catalogs[industry];
  const { notify, navigate, openImportMedia, librarySummary, handoff } = useApp();
  const clean = query.trim();
  const suggest = focus && clean.length >= 2 && !busy && !picked && results === null && !error;
  const cache = useRef(new Map<string, { items: CinemaLink[]; url: string }>());
  useEffect(() => {
    if (
      !browser ||
      handoff?.phase !== 'waiting' ||
      handoff?.pageUrl !== browser ||
      handoff.catalog?.kind !== 'results' ||
      busy ||
      picked
    )
      return;
    setFromBrowser(true);
    setResults(handoff.catalog.items);
    setError('');
    setSuggestions([]);
    setFocus(false);
  }, [browser, handoff, busy, picked]);

  async function lookup(industry: Industry, query: string) {
    const key = industry + '|' + query;
    const previous = cache.current.get(key);
    if (previous) return previous;
    const data = unwrap(await window.memberVault.cinema.search({ industry, query }));
    if (cache.current.size >= 12) cache.current.clear();
    cache.current.set(key, data);
    return data;
  }
  useEffect(() => {
    if (!suggest) {
      setSuggestLoading(false);
      setSuggestionsReady(false);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      setSuggestions([]);
      setSuggestLoading(true);
      setSuggestionsReady(false);
      void lookup(industry, clean)
        .then((data) => {
          if (live) {
            setSuggestions(data.items.slice(0, 6));
            setSuggestLoading(false);
            setSuggestionsReady(true);
            setIndex(-1);
          }
        })
        .catch(() => {
          if (live) {
            setSuggestions([]);
            setSuggestLoading(false);
            setSuggestionsReady(true);
          }
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [industry, clean, suggest]);
  function reset(value: string) {
    generation.current++;
    setFromBrowser(false);
    setQuery(value);
    setResults(null);
    setPicked(null);
    setBusy(false);
    setError('');
    setSuggestions([]);
    setSuggestLoading(false);
    setSuggestionsReady(false);
    setIndex(-1);
    setBrowser('');
  }
  function remember(value: string) {
    recent = [
      { industry, query: value },
      ...recent.filter((r) => r.industry !== industry || r.query !== value)
    ].slice(0, 6);
    setHistory(recent);
  }
  function choose(item: CinemaLink) {
    setPicked(item);
    if (fromBrowser) void open(item.url);
    setFocus(false);
    if (!results) {
      const all = cache.current.get(industry + '|' + clean);
      setResults(all?.items ?? [item]);
      setBrowser(all?.url ?? item.url);
      remember(nameOf(item.title));
    }
  }
  async function search() {
    if (!clean || busy) return;
    if (suggest && suggestions[index]) {
      choose(suggestions[index]);
      return;
    }
    const id = ++generation.current;
    setFocus(false);
    setError('');
    setPicked(null);
    setResults(null);
    setBusy(true);
    setFromBrowser(false);
    setBrowser(browserSearchUrl({ industry, query: clean }));
    remember(clean);
    try {
      const res = await lookup(industry, clean);
      if (generation.current !== id) return;
      setBrowser(res.url);
      setResults(res.items);
      if (res.items.length === 1) setPicked(res.items[0]);
    } catch (err) {
      if (generation.current === id) setError(message(err));
    } finally {
      if (generation.current === id) setBusy(false);
    }
  }
  async function open(url: string) {
    const res = await window.memberVault.cinema.open({ industry, url });
    if (!res.ok) notify('error', res.error.message);
  }
  const show = suggest && (suggestions.length > 0 || suggestLoading || suggestionsReady);
  return (
    <div className="cinema space-y-7 pb-8">
      <section className="vista">
        <div className="vista-art" aria-hidden="true" />
        <div className="relative">
          <div className="eyebrow">
            <Clapperboard size={16} />
            Discover · Catalog search
          </div>
          <h1>Find your next watch.</h1>
          <div className="catalogs" data-catalog={industry}>
            {(Object.keys(catalogs) as Industry[]).map((key) => (
              <button
                key={key}
                aria-pressed={key === industry}
                onClick={() => {
                  if (industry !== key) {
                    reset(query);
                    setIndustry(key);
                  }
                  input.current?.focus();
                  setFocus(true);
                }}
              >
                {catalogs[key].label}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
            className="cinema-search"
          >
            <Search size={20} />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={show}
              aria-controls="titles"
              aria-activedescendant={show && index >= 0 ? 'title-' + index : undefined}
              aria-label="Movie or web series title"
              autoComplete="off"
              value={query}
              maxLength={120}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
              onChange={(e) => {
                reset(e.target.value);
                setFocus(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setFocus(false);
                  setIndex(-1);
                }
                if (
                  show &&
                  suggestions.length > 0 &&
                  (e.key === 'ArrowDown' || e.key === 'ArrowUp')
                ) {
                  e.preventDefault();
                  setIndex((i) =>
                    e.key === 'ArrowDown'
                      ? (i + 1) % suggestions.length
                      : i <= 0
                        ? suggestions.length - 1
                        : i - 1
                  );
                }
              }}
              placeholder="Search movies and web series…"
            />
            {!!query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  reset('');
                  input.current?.focus();
                }}
              >
                <X size={17} />
              </button>
            )}
            <button className="mv-btn-primary" disabled={!clean || busy}>
              {busy ? <LoaderCircle size={17} className="animate-spin" /> : 'Search'}
              <ArrowRight size={15} />
            </button>
            {show && (
              <div
                id="titles"
                role="listbox"
                className="mv-card suggest"
                onMouseDown={(e) => e.preventDefault()}
              >
                {suggestions.map((item, i) => (
                  <div key={item.url} id={'title-' + i} role="option" aria-selected={index === i}>
                    <TitleRow item={item} choose={() => choose(item)} />
                  </div>
                ))}
                {suggestLoading && (
                  <p className="suggest-feedback" role="status">
                    <LoaderCircle size={17} className="animate-spin" />
                    Searching {source.name}…
                  </p>
                )}
                {suggestionsReady && !suggestions.length && (
                  <p className="suggest-feedback" role="status">
                    No matching titles found in {source.name}. Keep typing or submit to open the
                    catalog search.
                  </p>
                )}
              </div>
            )}
          </form>
          <button className="source" onClick={() => void open(directoryUrl(industry))}>
            {industry === 'archive' ? 'Public domain' : 'Modlist'} / {source.name}{' '}
            <ArrowUpRight size={13} />
          </button>
        </div>
      </section>
      {busy && <p role="status">Searching {source.name}…</p>}
      {picked ? (
        <FilePicker
          fromBrowser={fromBrowser}
          key={picked.url}
          item={picked}
          industry={industry}
          back={() => setPicked(null)}
        />
      ) : browser && !busy ? (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2>
              {results ? results.length + ' results' : source.name}
              {fromBrowser && ' from your browser'}
            </h2>
            {!error && (
              <button className="cinema-link" onClick={() => void open(browser)}>
                Search in browser <ArrowUpRight size={15} />
              </button>
            )}
          </div>
          {error && (
            <div className="mv-card p-5">
              <CatalogBrowserActions
                key={browser}
                industry={industry}
                url={browser}
                error={error}
              />
            </div>
          )}
          {results?.length === 0 && <p className="sub">Try a shorter title or switch catalogs.</p>}
          {!!results?.length && (
            <div className="mv-card divide-y divide-current/10 overflow-hidden">
              {results.map((item) => (
                <TitleRow key={item.url} item={item} choose={() => choose(item)} />
              ))}
            </div>
          )}
        </section>
      ) : null}
      {!browser && !picked && (
        <>
          {!!history.length && (
            <div className="flex flex-wrap items-center gap-2">
              <History size={16} />
              {history.map((h) => (
                <button
                  className="mv-btn-secondary max-w-full truncate px-3 py-2 text-xs"
                  key={h.industry + h.query}
                  onClick={() => {
                    reset(h.query);
                    setIndustry(h.industry);
                    input.current?.focus();
                  }}
                >
                  {h.query} · {catalogs[h.industry].label}
                </button>
              ))}
              <button
                className="cinema-link"
                onClick={() => {
                  recent = [];
                  setHistory([]);
                  cache.current.clear();
                }}
              >
                Clear
              </button>
            </div>
          )}
          <LibraryShelf />
          <div className="grid grid-cols-2 gap-4">
            <button className="quick mv-card" onClick={() => navigate('downloads')}>
              <span className="type-icon">
                <Download size={19} />
              </span>
              <span>
                Download Center<small>Track transfers and find ZIP files</small>
              </span>
              <ArrowRight size={17} />
            </button>
            <button className="quick mv-card" onClick={() => openImportMedia()}>
              <span className="type-icon">
                <Film size={19} />
              </span>
              <span>
                Import a video<small>{librarySummary.offline} available offline</small>
              </span>
              <ArrowRight size={17} />
            </button>
          </div>
        </>
      )}
      {industry === 'archive' && (
        <p className="sub">
          Results are labeled public domain or CC0 by the uploader. Check the rights on the listing
          before downloading.
        </p>
      )}
      <p className="sub">
        Suggestions use the selected catalog as you type. Only download media you have permission to
        save.
      </p>
    </div>
  );
}
