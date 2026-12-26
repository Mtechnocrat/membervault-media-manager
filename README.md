# MemberVault

MemberVault is a local-first Windows desktop app for organizing video links, notes, playlists, and authorized offline media.

MemberVault does not extract video streams or bypass authentication, DRM, or membership restrictions. YouTube links stay online and open on YouTube. Offline downloads are for direct media URLs that you are authorized to save, and local media files that you own or have permission to use.

## Features

- Save and organize YouTube links, including public and Members-only links.
- Search and filter a video library; group items into playlists.
- Add notes and timestamped bookmarks.
- Download creator-authorized direct video file links.
- Import local video files by copying them into MemberVault or referencing their current location.
- Play available offline media with subtitles, playback controls, and saved position.
- Back up, export, and restore the local library.

## Windows setup from source

### Requirements

- Windows 10 or Windows 11, 64-bit.
- Node.js LTS and npm.
- Git, if cloning the source repository.

### Run MemberVault

Open PowerShell in the project folder and run:

```powershell
npm install
npm run dev
```

Keep MemberVault running while using browser capture. On first start, MemberVault registers its `membervault://` link handler with Windows.

### Build a Windows installer

```powershell
npm install
npm run build:win
```

The installer is written to `release/`. Install and launch MemberVault once before using the browser extension.

## Browser direct-link capture

The browser extension detects normal browser downloads that appear to be supported direct video files. While MemberVault is running, the extension sends the URL to the app. Once the app accepts it, the browser's download is canceled and the transfer appears in MemberVault's Download Center. If MemberVault cannot accept the URL, the browser download resumes.

To install the Chrome extension:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the project's `browser-extension/chrome` folder.
4. Allow the extension's requested permissions.

You can also right-click a direct video file link and choose **Send direct media link to MemberVault**.

This captures direct file downloads. It does not discover or extract media from embedded players or protected streams. Supported media formats are MP4, M4V, WebM, OGG, MOV, and MKV.

## Development checks

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

## Project documentation

See [ARCHITECTURE.md](ARCHITECTURE.md) for the project structure and main data flow.

## Disclaimer

MemberVault is an independent third-party app and is not affiliated with YouTube or Google.
