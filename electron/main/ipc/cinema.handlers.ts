import { app, clipboard, ipcMain, shell } from 'electron';
import { setupPages } from '@shared/extension';
import { stageExtension } from '../services/extension-setup';
import { openInBrowser, openSetupPage } from '../services/catalog-browser';
import { catalogs, describeFile } from '@shared/cinema';
import { z } from 'zod';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import { allowedPage, cinemaFiles, searchCinema } from '../services/cinema.service';
import { fail, ok, validateInput } from '../utils/validation';
import type { AppContext } from './context';

const industry = z.enum(['hollywood', 'bollywood', 'archive']);
const search = z.object({ industry, query: z.string().trim().min(1).max(120) });
const page = z
  .object({
    industry,
    url: z.string().url().max(2048),
    captureZip: z.boolean().optional(),
    useExistingTab: z.boolean().optional(),
    providerRoute: z.enum(['cloud', 'telegram']).optional(),
    choiceUrl: z.string().url().max(2048).optional()
  })
  .refine(allowedPage, 'Unsupported catalog page.');

export function registerCinemaHandlers(ctx: AppContext) {
  function register<T>(channel: string, schema: z.ZodType<T>, run: (input: T) => Promise<unknown>) {
    ipcMain.handle(channel, async (event, input: unknown) => {
      if (
        event.sender !== ctx.getMainWindow()?.webContents ||
        event.senderFrame !== event.sender.mainFrame
      )
        return fail('FORBIDDEN', 'Unknown window.');
      const parsed = validateInput(schema, input);
      if (!parsed.ok) return parsed;
      try {
        return ok(await run(parsed.data));
      } catch (err) {
        return fail('CATALOG_ERROR', err instanceof Error ? err.message : 'Catalog unavailable.');
      }
    });
  }
  const browser = z.enum(['chrome', 'brave', 'firefox']);
  register(IPC_CHANNELS.EXTENSION_STATUS, browser, async (name) =>
    ctx.extensionPresence.status(name)
  );
  register(
    IPC_CHANNELS.EXTENSION_SETUP,
    z.object({ browser, action: z.enum(['start', 'address', 'path', 'folder']) }),
    async ({ browser: name, action }) => {
      if (action === 'address') {
        clipboard.writeText(setupPages[name]);
        return { path: null, launched: false };
      }
      const root = app.isPackaged ? process.resourcesPath : app.getAppPath();
      const { folder, path } = await stageExtension(root, app.getPath('documents'), name);
      if (action === 'folder') {
        const error = await shell.openPath(folder);
        if (error) throw new Error(error);
      } else clipboard.writeText(path);
      const launched = action === 'start' && (await openSetupPage(name));
      return { path, launched };
    }
  );
  register(IPC_CHANNELS.HANDOFF_STATUS, z.undefined(), async () => ctx.handoff.current);
  register(IPC_CHANNELS.HANDOFF_CLEAR, z.undefined(), async () => {
    ctx.handoff.clear();
    return true;
  });
  register(IPC_CHANNELS.CINEMA_SEARCH, search, searchCinema);
  register(IPC_CHANNELS.CINEMA_FILES, page, cinemaFiles);
  register(
    IPC_CHANNELS.CINEMA_OPEN,
    page,
    async ({ industry, url, captureZip, useExistingTab, choiceUrl, providerRoute }) => {
      let providerChoice;
      // Intermediate pages can be opened only by selecting a link already
      // validated on the active listing. Never send them to the downloader.
      if (choiceUrl) {
        const current = ctx.handoff.current;
        const choice = current?.catalog?.items.find(
          (item) => item.browserOnly && item.url === choiceUrl
        );
        if (
          !choice ||
          !current ||
          current.phase !== 'waiting' ||
          current.expiresAt <= Date.now() ||
          current.catalog?.kind !== 'files' ||
          !current.pageUrl ||
          current.pageUrl.split('#')[0] !== url.split('#')[0] ||
          useExistingTab
        )
          throw new Error('Refresh the listing in your browser to select this link again.');
        const selected = describeFile(choice);
        captureZip = selected.zip;
        if (providerRoute && ctx.extensionPresence.listening)
          providerChoice = {
            url: choiceUrl,
            quality: selected.quality,
            route: providerRoute,
            title: choice.title
          };
      }
      // Arm before launching so even an immediate download can be claimed.
      const waiting = ctx.handoff.start(
        catalogs[industry].name,
        Boolean(captureZip),
        url,
        choiceUrl ? undefined : industry,
        providerChoice
      );
      if (!useExistingTab) {
        try {
          await openInBrowser(
            ctx.handoff.providerLaunchUrl ?? new URL(choiceUrl ?? url).href,
            ctx.settingsRepo.getSettings().catalogBrowser
          );
          // Start the browser handoff without leaving CineVault in the background.
          const win = ctx.getMainWindow();
          if (win && !win.isDestroyed()) {
            if (win.isMinimized()) win.restore();
            win.show();
            win.focus();
          }
        } catch (err) {
          if (ctx.handoff.current === waiting) ctx.handoff.clear();
          throw err;
        }
      }
      return true;
    }
  );
}
