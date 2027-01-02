# CineVault

CineVault is a desktop media library for finding titles, organizing video links, downloading authorized media, and watching local files. Its download activity view follows supported browser handoffs and can show a live view of a browser window that you choose.

CineVault was previously called MemberVault. Its application data directory, browser extension, and `membervault://` link scheme retain the MemberVault name for compatibility with existing installations and backups.

## What it does

- Search the configured movie and series catalogs with suggestions and quality choices.
- Follow supported provider pages in Chrome, Brave, or Firefox and send compatible downloads to Download Center.
- Show a download timeline, browser snapshots, provider preparation progress when available, and an optional live browser-window view.
- Save and organize video links, import local videos, resume playback, and use subtitles.
- Back up and restore your library. ZIP archives remain in Download Center until you extract and import their contents yourself.

Only download media you have permission to save. Catalog listings do not establish download rights. The app does not extract protected streams or bypass account access or DRM. A provider may require you to finish a check or sign in through your own browser.

## Install a published build

If a maintainer has published installers in this repository's **Releases**, download the installer for your operating system from that page. The source repository alone does not guarantee that Windows or macOS installers are available. Keep your existing MemberVault data directory when upgrading.

### Windows

1. Download the Windows `CineVault-<version>-setup.exe` installer from a trusted release.
2. Run the installer and follow its prompts. An unsigned build may show a Windows security warning. Verify the source and publisher before deciding whether to open it.
3. Launch CineVault, then follow the browser extension setup below.

### macOS

1. Download the macOS `.dmg` from a trusted release and open it.
2. Drag CineVault into **Applications**, then launch it.
3. macOS may warn about an unsigned or unnotarized build. Review [Apple's guidance for opening downloaded apps](https://support.apple.com/en-us/102445) and verify the app's source before proceeding.
4. Follow the browser extension setup below. To use live window preview, grant screen-recording permission when macOS asks.

Published releases are not created by the instructions above. Building an installer from source is described below.

## Run and build from source

### Prerequisites

- Node.js LTS and npm. Use an architecture that matches your computer.
- Git, if cloning the repository.
- On macOS, Xcode Command Line Tools. Install them with `xcode-select --install` if they are not already installed.
- If a native dependency needs to compile, a supported Python installation and the platform's C++ build tools. On Windows, install the **Desktop development with C++** workload in Visual Studio Build Tools. See the [node-gyp setup guide](https://github.com/nodejs/node-gyp#installation).

The project contains a native SQLite dependency. Build on the intended operating system and architecture so native modules match the packaged Electron app.

### Windows from source

Open PowerShell and run:

```powershell
git clone https://github.com/Mtechnocrat/membervault-media-manager.git
Set-Location membervault-media-manager
npm ci
npm run dev
```

To create the configured Windows x64 installer on Windows, run:

```powershell
npm run build:win
```

The installer is written to `release/`. Close the development app before running the installer.

### macOS from source

Open Terminal and run:

```bash
git clone https://github.com/Mtechnocrat/membervault-media-manager.git
cd membervault-media-manager
npm ci
npm run dev
```

To create a DMG on macOS, run:

```bash
npm run build:mac
```

The DMG is written to `release/`. Use a Mac matching the intended architecture or configure an appropriate build target. Code signing and notarization require the maintainer's Apple developer credentials. A local build without those credentials may be unsigned and may trigger macOS security warnings.

### Linux from source

```bash
git clone https://github.com/Mtechnocrat/membervault-media-manager.git
cd membervault-media-manager
npm ci
npm run dev
```

Run `npm run build:linux` to build the configured AppImage. Platform capture behavior can depend on the desktop environment and screen-sharing portal.

## Connect Chrome, Brave, or Firefox

Keep CineVault running. Choose **Browser setup** in the top bar or **Settings → Browser capture** and select Chrome, Brave, or Firefox. The app remembers that browser for catalog links.

1. Remove an older copy of the MemberVault extension if one is installed. This avoids duplicate download capture.
2. Click **Copy path & open**. The app creates a versioned extension folder in `Documents/MemberVault/Extensions`, copies the correct path, and requests the browser's extension page.
3. In Chrome, open `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked**, and select the copied folder. See [Chrome's extension installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world).
4. In Brave, open `brave://extensions/`, enable **Developer mode**, choose **Load unpacked**, and select the Brave folder copied by CineVault. Use the Brave setup option even if the Chrome extension is already installed, so CineVault recognizes Brave separately.
5. In Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select the copied `manifest.json`. Firefox removes temporary add-ons when it restarts, so repeat this step after restarting Firefox. See [Mozilla's temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).
6. Allow local access when prompted. Click the extension toolbar icon to check its connection and choose whether to grant optional access to sites. **OK** means CineVault replied. Refresh catalog tabs that were open before installing the extension.

The extension can capture supported video downloads while CineVault runs. The optional all-sites permission lets it follow changing provider pages and send snapshots of the active tracked tab to the app on the same computer. If permission is declined, basic direct-link capture remains available, while provider automation and snapshots may be unavailable. Review the browser's permission prompt before granting access.

If the extension reports that it cannot connect, confirm that CineVault is running and that no other instance is using `127.0.0.1:43197`. Use **Browser setup** to check the selected browser. When updating the app, remove the older extension and load the new versioned folder.

## Search and download

1. Open **Discover**, choose a catalog, and search for a title. Check the title and year before selecting a result.
2. Choose an available quality. For a series, choose a season ZIP or individual episodes when offered.
3. Select the destination and click **Download**. The app opens the provider and the **Download Activity** view. Provider pages and availability can change, so some options may need attention in the browser.
4. Check **Download Center** for transfers. For a browser-owned download, open your browser's download list. Import a completed local file into CineVault if you want to watch it there.

The extension detects supported direct video downloads and sends their URLs to the local app. If CineVault can accept the link, it queues the transfer. If the link requires browser-only access or the app rejects it, the browser download resumes. The extension does not send browser cookies or local file paths.

Provider tracking starts with a 15-minute window and can be extended during cloud preparation. For ZIPs, the next browser ZIP may be captured while tracking is armed, including an unrelated ZIP. Start only the intended archive and dismiss the tracking banner to disarm it. Ordinary catalog handoffs use a three-minute window.

## Live download activity

The activity view shows reported browser steps and a preparation percentage when the provider exposes one. Extension snapshots update periodically when available.

To see continuous video, click **Start live view** and choose your Chrome, Brave, or Firefox window in the window picker. Screen sharing is optional and requires your action. The stream stays on your computer, contains video without audio, and stops when you select **Stop live view**, leave the activity view, or the download handoff ends. Use the browser to click or type. If the provider opens a different browser window, stop the view and select the new window.

On macOS, allow screen recording for CineVault in **System Settings → Privacy & Security → Screen & System Audio Recording** if prompted. On Linux, choose the browser window in the desktop screen-sharing picker and click **Share**. If only screens are listed, choose **Entire screen** and keep the browser visible. If the picker is cancelled, start live view again. If a window is minimized, covered, unavailable to the operating system, or closed, the preview can pause or end. You can still follow the activity timeline.

## Data, backups, and privacy

The local database remains under the existing MemberVault user-data directory. On Windows, the default is `%APPDATA%\MemberVault`. On macOS, it is `~/Library/Application Support/MemberVault`. Use the app's backup tools before replacing or restoring a library.

Live window video is held locally for the duration of the sharing session. Extension snapshots are sent over the local capture bridge and kept in memory while the handoff is active. The app does not upload those previews. Screen sharing can display anything visible in the window you select. Close sensitive tabs or stop sharing when you no longer need it.

## Development checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

The download-manager tests open local loopback sockets. Run them in an environment that permits local network connections. See [ARCHITECTURE.md](ARCHITECTURE.md) for the project structure.

CineVault is an independent project and is not affiliated with YouTube, Google, Chrome, Mozilla, or the listed catalogs.

## Publish a release

GitHub Actions builds releases when a version tag matching `vMAJOR.MINOR.PATCH` is pushed. It checks types, lint, and unit tests, then builds Windows, macOS, and Linux installers on standard GitHub-hosted runners and publishes them as GitHub Release assets. Ordinary pushes and pull requests do not package installers. Workflow artifacts are retained for seven days; published release assets stay on the release page.

To publish a release, update the `version` in `package.json`, commit and push that change to `main`, then create and push a matching tag:

```bash
git switch main
git pull --ff-only
# Edit package.json version, then commit and push it.
git add package.json
git commit -m "Prepare release v1.1.0"
git push origin main
git tag v1.1.0
git push origin v1.1.0
```

Replace `1.1.0` with the version set in `package.json`. Watch the **Actions** tab until all three builds and the publish job succeed, then share the GitHub Release page. In repository **Settings → Actions → General**, allow Actions to create releases; the workflow uses its temporary `GITHUB_TOKEN` and needs no personal access token or signing secret. Keep the repository public and use standard runners to avoid Actions compute charges. Windows and macOS installers are unsigned until signing credentials are configured, so those systems may show security prompts.
