// Only the top document on the configured catalog hosts runs this script.
// It never clicks controls, navigates, reads cookies, or inspects frames.
(() => {
  const api = globalThis.browser ?? chrome;
  let timer;
  let running = false;
  let retry = false;
  function collect(kind) {
    const results = kind === 'results';
    const links = new Map();
    let context = '';
    const scope = document.querySelector('main, [role="main"], #content') ?? document.body;
    if (!scope) return [];
    for (const node of scope.querySelectorAll('h1,h2,h3,h4,h5,h6,p,strong,a[href]')) {
      if (
        node.closest('nav,footer,aside,[hidden],[aria-hidden="true"]') ||
        !node.getClientRects().length ||
        getComputedStyle(node).visibility !== 'visible'
      )
        continue;
      const title = (
        node.innerText?.trim() ||
        node.querySelector?.('img[alt]')?.alt ||
        node.title ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
      if (node.tagName !== 'A') {
        const qualities = title.match(/\b(?:\d{3,4}p|[48]k)\b/gi);
        if (qualities?.length === 1 && title.length <= 300) context = title.slice(0, 120);
        else if (/^h[1-6]$/i.test(node.tagName)) context = '';
        continue;
      }
      let link;
      try {
        link = new URL(node.href);
      } catch {
        continue;
      }
      if (
        link.protocol !== 'https:' ||
        link.port ||
        link.username ||
        link.password ||
        link.href.length > 2048
      )
        continue;
      link.hash = '';
      if (results) {
        if (
          link.origin !== location.origin ||
          !/^\/(?:download-|(?:movies?|series|tv|web-series)\/)[^/]+\/?$/i.test(link.pathname) ||
          !title
        )
          continue;
        links.set(link.href, { url: link.href, title });
      } else if (/\.(?:mp4|m4v|webm|mov|mkv|ogv|ogg|zip)$/i.test(link.pathname)) {
        links.set(link.href, { url: link.href, title, context });
      } else if (
        /\b(?:zip|episode[s]?|\d{3,4}p|[48]k)\b/i.test(context + ' ' + title) &&
        /\b(?:zip|episode[s]?|download|\d{3,4}p|[48]k)\b/i.test(title) &&
        link.href !== location.href
      ) {
        links.set(link.href, { url: link.href, title, context });
      }
      if (links.size === 60) break;
    }
    return [...links.values()];
  }

  async function check() {
    clearTimeout(timer);
    if (document.visibilityState !== 'visible') return;
    if (running) {
      retry = true;
      return;
    }
    running = true;
    try {
      const ticket = await api.runtime.sendMessage({ type: 'mv-catalog' });
      if (!ticket || document.visibilityState !== 'visible') return;
      const page = new URL(location.href);
      page.hash = '';
      if (ticket.kind === 'results') {
        const slug = page.pathname.match(/^\/search\/([^/]+)\/?$/i)?.[1];
        const query = slug
          ? decodeURIComponent(slug.replace(/\+/g, ' '))
          : ['s', 'q', 'query', 'search'].map((key) => page.searchParams.get(key)).find(Boolean);
        if (!query || /^\/(?:download-|(?:movies?|series|tv|web-series)\/)/i.test(page.pathname))
          return;
        page.pathname = '/';
        page.search = '';
        page.searchParams.set('s', query.trim().toLowerCase().replace(/\s+/g, ' '));
      }
      page.pathname = page.pathname.replace(/\/$/, '');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(page.href));
      const key = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
        ''
      );
      if (key !== ticket.digest) return;
      // A matching URL alone is insufficient. Wait for real visible choices.
      const links = collect(ticket.kind);
      if (links.length) {
        const sent = await api.runtime.sendMessage({
          type: 'mv-catalog',
          requestId: ticket.requestId,
          links
        });
        if (sent) return;
      }
      timer = setTimeout(check, 2000);
    } catch {
      // An extension reload or a closed app ends this attempt.
    } finally {
      running = false;
      if (retry) {
        retry = false;
        void check();
      }
    }
  }
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  void check();
})();
