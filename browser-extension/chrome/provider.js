// Background code. Store only a short-lived task id and the related tab ids.
// Never transmit the URL of a visited tab, the file name or page text.
(() => {
  const api = globalThis.browser ?? chrome;
  const root = 'http://127.0.0.1:43197/launch/';
  const key = (id) => 'provider:' + id;
  const storage = api.storage.session;

  async function report(id, action, file, page, checkpoint, progress) {
    const response = await fetch('http://127.0.0.1:43197/provider', {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action, file, page, checkpoint, progress })
    });
    return response.status === 200 ? response.json() : null;
  }
  async function lookup(tabId) {
    const name = key(tabId);
    const entry = (await storage.get(name))[name];
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return entry;
  }
  async function remember(tabId, entry) {
    await storage.set({ [key(tabId)]: entry });
  }
  async function bind(tabId, tab) {
    if (tab.incognito || !tab.url?.startsWith(root)) return;
    const id = tab.url.slice(root.length);
    if (!/^[a-f0-9-]{36}$/.test(id)) return;
    const ticket = await report(id, 'status');
    if (ticket) {
      const entry = { id, expiresAt: ticket.expiresAt, depth: 0 };
      await remember(tabId, entry);
      await storage.set({ 'provider:latest': entry });
    }
  }
  async function related(tab) {
    if (tab.incognito || !Number.isInteger(tab.id)) return null;
    let entry = await lookup(tab.id);
    if (!entry && Number.isInteger(tab.openerTabId)) {
      const parent = await lookup(tab.openerTabId);
      if (parent && parent.depth < 6) {
        entry = { ...parent, depth: parent.depth + 1 };
        await remember(tab.id, entry);
      }
    }
    // Some provider links open a tab without an opener. Reattach only the
    // known DriveSeed file page during an active cloud session. The desktop
    // still verifies the complete filename before authorizing a click.
    if (!entry && tab.active && tab.url) {
      try {
        const url = new URL(tab.url);
        const latest = await lookup('latest');
        if (
          latest &&
          url.protocol === 'https:' &&
          url.hostname === 'driveseed.org' &&
          !url.port &&
          !url.username &&
          !url.password &&
          /^\/zfile\/[a-z0-9_-]+\/?$/i.test(url.pathname)
        ) {
          const ticket = await report(latest.id, 'status');
          if (
            ticket &&
            ticket.route === 'cloud' &&
            ['resume', 'cloud', 'generating'].includes(ticket.step)
          ) {
            entry = { ...latest, expiresAt: ticket.expiresAt, depth: 0 };
            await remember(tab.id, entry);
          }
        }
      } catch {
        // Leave unrecognized or unavailable tabs untracked.
      }
    }
    return entry;
  }

  // This function runs in an isolated world on the selected tab only.
  function assist(ticket, expectedUrl) {
    if (
      location.href !== expectedUrl ||
      window !== window.top ||
      location.protocol !== 'https:' ||
      globalThis.mvAssisting === ticket.sessionId
    )
      return;
    globalThis.mvAssisting = ticket.sessionId;
    function release() {
      if (globalThis.mvAssisting === ticket.sessionId) delete globalThis.mvAssisting;
    }
    const active = () =>
      globalThis.mvAssisting === ticket.sessionId && Date.now() < ticket.expiresAt;
    const api = globalThis.browser ?? chrome;
    const documentId =
      globalThis.mvProviderDocument || (globalThis.mvProviderDocument = crypto.randomUUID());
    const clean = (text) =>
      text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const visible = (node) =>
      node.isConnected &&
      node.getClientRects().length &&
      getComputedStyle(node).opacity !== '0' &&
      !node.closest('[disabled],[hidden],[aria-disabled="true"],[aria-hidden="true"]') &&
      getComputedStyle(node).visibility === 'visible' &&
      getComputedStyle(node).pointerEvents !== 'none';
    const label = (node) => clean(node.innerText || node.value || '');
    const usable = (node) => {
      if (!visible(node)) return false;
      if (node.tagName !== 'A') return true;
      try {
        const url = new URL(node.href);
        return url.protocol === 'https:' && !url.username && !url.password && !url.port;
      } catch {
        return false;
      }
    };
    const gate = (text) =>
      /not a robot|verify (?:that )?you(?: are|'re) human|human verification|generating link in|click here to continue|generate link|go to download|just a moment/i.test(
        text
      );
    const ask = (action, file, checkpoint, progress) =>
      api.runtime.sendMessage({
        type: 'mv-provider',
        sessionId: ticket.sessionId,
        action,
        file,
        page: documentId,
        checkpoint,
        progress
      });
    let attempts = 0;
    let waitingForUser = ticket.waitingForUser;
    let reportedUnexpected = ticket.unexpectedPage;
    const clickedVerification = new WeakSet();
    let lastProgress = ticket.progress;
    async function unexpected() {
      if (!reportedUnexpected) {
        if (!(await ask('unexpected'))) return release();
        reportedUnexpected = true;
      }
      return later();
    }
    async function inspect() {
      if (!active()) return release();
      const text = document.body?.innerText || '';
      // A provider can replace the document contents without a tab navigation.
      // Wait for countdowns and click the visible continuation control once.
      if (gate(text)) {
        if (ticket.step === 'server' || ticket.step === 'retry') return unexpected();
        if (ticket.step === 'resume') return later();
        if (!waitingForUser && !(await ask('manual'))) return release();
        waitingForUser = true;
        reportedUnexpected = false;
        attempts = 0;
        const buttons = [
          ...document.querySelectorAll('a[href],button,input[type="button"],[role="button"]')
        ].filter(usable);
        // Prefer the final download control when earlier continuation buttons
        // remain in the document. Choose the last matching control because
        // providers commonly place the actual download action at the bottom.
        const available = buttons.filter((node) => !clickedVerification.has(node));
        const finalButtons = available.filter((node) => label(node) === 'go to download');
        const continueButtons = available.filter((node) =>
          /^(?:click here to continue|generate link)$/.test(label(node))
        );
        const node =
          finalButtons.at(-1) ?? (continueButtons.length === 1 ? continueButtons[0] : null);
        if (node && !/generating link in|not a robot\s*\d+/i.test(text) && active()) {
          const step =
            label(node) === 'go to download'
              ? 'go'
              : label(node) === 'generate link'
                ? 'generate'
                : 'continue';
          if (!(await ask('checkpoint', undefined, step))) return release();
          clickedVerification.add(node);
          node.scrollIntoView?.({ block: 'center', behavior: 'instant' });
          if (active() && usable(node)) node.click();
        }
        return later();
      }
      if (
        ['cloud', 'generating'].includes(ticket.step) &&
        /\b(?:in queue|queued|preparing|packing|ready)\b/i.test(text)
      ) {
        const percent = text.match(/(?:^|\n)\s*(\d{1,3})\s*%/);
        const value = percent && Number(percent[1]);
        if (value !== null && value !== undefined && value <= 100 && value !== lastProgress) {
          if (!(await ask('progress', undefined, undefined, value))) return release();
          lastProgress = value;
        }
      }
      const nodes = [
        ...document.querySelectorAll('a[href],button,input[type="button"],[role="button"]')
      ].filter(usable);
      const find = (pattern) => {
        const hits = nodes.filter((node) => pattern.test(label(node)));
        return hits.length === 1 ? hits[0] : null;
      };
      const first = find(/^fast server g drive$/);
      const second = find(/^google drive server 2$/);
      const chooser = /select a specific download link to proceed/i.test(text) || (first && second);
      const error =
        /^(?:error(?: 5\d\d)?|(?:fast )?server (?:1 )?(?:unavailable|error|failed|down)|(?:download )?link (?:expired|unavailable|not found)|file not found|(?:502 )?bad gateway|(?:503 )?service unavailable|(?:504 )?gateway timeout)[.! ]*$/im.test(
          text
        );
      async function click(node, action, file) {
        const previous = label(node);
        const destination = node.href;
        if (!active() || gate(document.body.innerText)) return later();
        const updated = await ask(action, file);
        if (!updated) return release();
        ticket.expiresAt = updated.expiresAt;
        if (
          !usable(node) ||
          node.href !== destination ||
          label(node) !== previous ||
          !active() ||
          gate(document.body.innerText)
        )
          return;
        node.click();
        ticket.step = action;
        ticket.cloudPages = updated.cloudPages;
        ticket.generationClicked = updated.generationClicked;
        waitingForUser = false;
        reportedUnexpected = false;
        if (['fast', 'backup', 'resume', 'cloud', 'generating'].includes(action)) {
          attempts = 0;
          later();
        }
      }
      if (error && ticket.step === 'backup') return ask('failed');
      if (error && ticket.step === 'fast') return ask('retry');

      // Always begin at the chooser. Only a recorded failure of Fast Server
      // permits selecting Server 2 on the re-opened chooser.
      const choosing = ticket.step === 'server' || ticket.step === 'retry';
      if (choosing && chooser) {
        if (ticket.step === 'server' && first && !error) return click(first, 'fast');
        if (ticket.step === 'retry' && second) return click(second, 'backup');
        if (attempts >= 4) return unexpected();
        return later();
      }

      // Only matching file pages can advance. Neither player URLs nor account
      // actions are inspected. The next tab must display the same file name.
      const info = /\bfile information\b/i.test(text);
      const match = text.match(
        /(?:^|\n)\s*(?:name\s*:\s*)?([^\r\n]{1,300}\.(?:mkv|mp4|mov|m4v|webm|ogv|ogg|zip))\s*(?:\[[^\n\]]{1,40}\])?\s*(?:\n|$)/i
      );
      if (match) {
        // A late-stage link or a stale tab must never start a provider route.
        if (
          choosing ||
          (!['resume', 'cloud', 'generating'].includes(ticket.step) && !waitingForUser)
        )
          return unexpected();
        // Some providers render a decorative document icon as text.
        const name = match[1]
          .trim()
          .replace(/^[^\p{L}\p{N}]+/u, '')
          .toLowerCase();
        if (ticket.zip !== name.endsWith('.zip')) return;
        const resolution = name.match(/(?:^|[^0-9])(\d{3,4}p|[48]k)\b/i)?.[1];
        const normalize = (s) => s.toLowerCase().replace('2160p', '4k').replace('4320p', '8k');
        if (
          resolution &&
          ticket.quality !== 'Unspecified' &&
          normalize(ticket.quality) !== normalize(resolution)
        )
          return;
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name));
        const file = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(
          ''
        );
        if (['resume', 'cloud', 'generating'].includes(ticket.step)) {
          const final =
            !ticket.cloudPages.includes(documentId) &&
            ticket.cloudPages.length < 3 &&
            find(/^cloud resume download$/);
          const generate = !ticket.generationClicked && find(/^generate cloud link$/);
          if (final) return click(final, 'cloud', file);
          if (generate) return click(generate, 'generating', file);
        } else if (info && waitingForUser && ['fast', 'backup'].includes(ticket.step)) {
          const telegram = ticket.route === 'telegram';
          const target = find(telegram ? /^telegram file$/ : /^resume cloud$/);
          if (target) return click(target, telegram ? 'telegram' : 'resume', file);
        }
      }
      later();
    }
    function later() {
      if (!active()) return release();
      attempts++;
      // Use the desktop session deadline for all pages, including slow renders.
      const delay = waitingForUser || attempts > 40 ? 1500 : 600;
      setTimeout(
        () => void inspect().catch(release),
        Math.min(delay, ticket.expiresAt - Date.now())
      );
    }
    void inspect().catch(release);
  }

  const previewTimers = new Map();
  async function sendPreview(tabId, sessionId) {
    try {
      if (!(await api.permissions.contains({ origins: ['<all_urls>'] }))) return false;
      const tab = await api.tabs.get(tabId);
      const entry = tab && (await lookup(tab.id));
      if (
        !tab?.active ||
        tab.incognito ||
        !entry ||
        entry.id !== sessionId ||
        !tab.url?.startsWith('https://')
      )
        return false;
      const [before] = await api.tabs.query({ active: true, windowId: tab.windowId });
      if (!before || before.id !== tabId) return false;
      const image = await api.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 35 });
      const [after] = await api.tabs.query({ active: true, windowId: tab.windowId });
      const stillTracked = await lookup(tabId);
      if (
        !after ||
        after.id !== tabId ||
        after.url !== before.url ||
        stillTracked?.id !== sessionId ||
        image.length > 900000
      )
        return false;
      const response = await fetch('http://127.0.0.1:43197/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(3500),
        body: JSON.stringify({ id: sessionId, image })
      });
      return response.status === 204;
    } catch {
      return false;
    }
  }
  function watchPreview(tabId, sessionId) {
    if (previewTimers.has(tabId)) return;
    async function tick() {
      if (!(await sendPreview(tabId, sessionId))) {
        previewTimers.delete(tabId);
        return;
      }
      previewTimers.set(
        tabId,
        setTimeout(() => void tick(), 3000)
      );
    }
    previewTimers.set(tabId, true);
    void tick();
  }

  async function run(tab) {
    if (!tab?.active || !tab.url?.startsWith('https://')) return;
    const entry = await related(tab);
    if (!entry) return;
    const ticket = await report(entry.id, 'status');
    if (!ticket || ['download', 'telegram', 'failed'].includes(ticket.step)) return;
    watchPreview(tab.id, entry.id);
    await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: assist,
      args: [{ ...ticket, sessionId: entry.id }, tab.url]
    });
  }
  // Some providers create a tab without an opener. The user may explicitly
  // attach that tab using the extension's page menu.
  const menu = api.menus ?? api.contextMenus;
  menu.onClicked.addListener((info, tab) => {
    if (
      info.menuItemId !== 'attach-provider' ||
      !tab?.active ||
      tab.incognito ||
      !tab.url?.startsWith('https://')
    )
      return;
    void (async () => {
      const task = await lookup('latest');
      if (!task || !(await report(task.id, 'status'))) return;
      await remember(tab.id, task);
      await run(tab);
    })().catch(() => {});
  });

  // Recheck after the user responds to the optional browser permission prompt.
  api.action?.onClicked.addListener((tab) => {
    if (!Number.isInteger(tab?.id)) return;
    for (const delay of [1200, 5000, 15000])
      setTimeout(
        () =>
          void api.tabs
            .get(tab.id)
            .then(run)
            .catch(() => {}),
        delay
      );
  });
  api.tabs.onCreated.addListener((tab) => {
    if (tab.openerTabId !== undefined) void related(tab).catch(() => {});
  });
  api.tabs.onRemoved.addListener((id) => void storage.remove(key(id)).catch(() => {}));
  // Download pages can keep loading while an embedded player opens a stream.
  // Inspect during loading and retry briefly in case navigation has not committed.
  const loadingTimers = new Map();
  function stopLoading(id) {
    const pending = loadingTimers.get(id);
    if (pending) clearTimeout(pending);
    loadingTimers.delete(id);
  }
  async function inspectLoading(id, remaining) {
    if (!remaining) return stopLoading(id);
    try {
      const tab = await api.tabs.get(id);
      if (!tab?.url?.startsWith('https://') || !(await related(tab))) return stopLoading(id);
      await run(tab);
      if (tab.status === 'complete') return stopLoading(id);
    } catch {
      // Navigation may be between documents. Retry while the tab is loading.
    }
    loadingTimers.set(
      id,
      setTimeout(() => void inspectLoading(id, remaining - 1), 1000)
    );
  }
  api.tabs.onUpdated.addListener((id, change, tab) => {
    if (tab.url?.startsWith(root) && change.status === 'complete') {
      stopLoading(id);
      void bind(id, tab).catch(() => {});
    } else if (change.status === 'complete') {
      stopLoading(id);
      void run(tab).catch(() => {});
    } else if ((change.status === 'loading' || change.url) && !loadingTimers.has(id)) {
      loadingTimers.set(
        id,
        setTimeout(() => void inspectLoading(id, 20), 150)
      );
    }
  });
  api.tabs.onActivated.addListener(
    ({ tabId }) =>
      void api.tabs
        .get(tabId)
        .then(run)
        .catch(() => {})
  );
  api.runtime.onMessage.addListener((message, sender, reply) => {
    if (
      message?.type !== 'mv-provider' ||
      sender.id !== api.runtime.id ||
      sender.frameId !== 0 ||
      !sender.tab?.active ||
      sender.tab.incognito ||
      !sender.url?.startsWith('https://')
    )
      return false;
    void (async () => {
      const entry = await lookup(sender.tab.id);
      if (!entry || message.sessionId !== entry.id) return false;
      const ticket = await report(
        entry.id,
        message.action,
        message.file,
        message.page,
        message.checkpoint,
        message.progress
      );
      if (ticket && message.action === 'retry')
        await api.tabs.update(sender.tab.id, { url: root + entry.id });
      if (ticket && ticket.expiresAt !== entry.expiresAt) {
        const updated = { ...entry, expiresAt: ticket.expiresAt };
        await remember(sender.tab.id, updated);
        await storage.set({ 'provider:latest': updated });
      }
      return ticket || false;
    })().then(reply, () => reply(false));
    return true;
  });
})();
