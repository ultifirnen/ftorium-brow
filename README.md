# ftorium

A minimalist, lightweight web browser for Linux, built with Tauri 2, Rust and WebKitGTK.

One compact top row, no visual noise, themes borrowed from the periodic table, and everything it remembers about you lives in plain text files you can read yourself.

> **Status:** early development. Linux only. Developed and tested on Arch Linux (Hyprland, Wayland, NVIDIA). Expect rough edges and missing features, see [Known limitations](#known-limitations) and the [Roadmap](#roadmap).

## Features

**Browsing**

- Compact single-row interface: back, forward, reload, address bar, tabs, pinned pages and actions share one line.
- Tabs with open and close animations. Each tab is its own WebKitGTK webview, so tabs are isolated from each other. Middle click closes a tab.
- Smart address bar: type a URL or a search query. Local addresses such as `localhost:3000` and IPs open over `http`, domains over `https`, anything else is searched.
- Search engines: DuckDuckGo (default), Google, Bing, Brave Search, Ecosia, Startpage, Yandex, or your own URL template with `%s`.
- Pinned pages: pin the current page with one click and it appears next to the address bar. Click opens it, middle click opens it in a new tab, right click unpins.
- History page with search, grouping by day, per-entry removal and a two-step "clear all". Visited pages and searches are stored in plain text files.
- Site permissions panel (Camera, Microphone, Location, Notifications, Pop-ups) that opens above the page, with the choice remembered per site. See [Known limitations](#known-limitations).

**Privacy and security**

- Ad and tracker blocking (experimental): EasyList and EasyPrivacy are converted to WebKit content filters.
- Third-party cookie blocking (switchable) and WebKit Intelligent Tracking Prevention.
- Web pages get no access to the application. Only the interface webviews can call backend commands, and every command is listed explicitly in the capability file.
- Tabs can navigate only to `http`, `https`, `about`, `blob` and `data` URLs. Local file access from web content is disabled.
- A connection indicator on the site button: accent color for HTTPS, yellow for plain HTTP.
- No telemetry. The only background request is the weekly download of the filter lists.

**Look and feel**

- 118 element themes: pick any element of the periodic table and its family and position define the accent color and the tint of the whole interface, in dark or light mode.
- 13 named themes: Gruvbox Dark and Light, Kanagawa Wave and Dragon, Catppuccin Mocha and Latte, Nord, Tokyo Night, Dracula, Rosé Pine and Rosé Pine Dawn, Everforest, One Dark.
- Custom theme editor: set every part of the interface (page background, toolbar, active tab, borders, text, accent and more) with HSL sliders or hex codes and see the result live.
- Start page with the tile of the selected element and a sliding information panel.
- Animated first-run setup with a test tube that fills up as you go.
- Firefox-style settings page with search: General, Search, Appearance, Privacy.

## Requirements

- Linux with WebKitGTK 4.1 (`webkit2gtk-4.1`). Developed against WebKitGTK 2.54.
- Rust (stable) and Node.js (20.19+ or 22.12+) with npm.
- Tauri 2.13 or newer: child webviews on Linux need the `unstable` feature, and positioning them correctly requires 2.13+.

On Arch Linux:

```bash
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool nodejs npm rust
```

For video and audio on web pages install the GStreamer plugins as well, otherwise WebKit logs `autoaudiosink not found`:

```bash
sudo pacman -S --needed gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav
```

On other distributions follow the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for Linux.

## Build and run

```bash
git clone https://github.com/ultifirnen/ftorium.git
cd ftorium
npm install
npm run tauri dev
```

The first build compiles all Rust dependencies and takes several minutes.

A release binary can be built with:

```bash
npm run tauri build -- --no-bundle
```

The result is `src-tauri/target/release/ftorium`. See [Known limitations](#known-limitations) before relying on release builds.

## Keyboard shortcuts

These work while the focus is in the browser interface (not inside a web page yet).

| Shortcut | Action |
| --- | --- |
| `Ctrl+L` | Focus the address bar |
| `Ctrl+T` | New tab |
| `Ctrl+W` | Close tab |
| `Ctrl+H` | Open history |
| `Ctrl+,` | Open settings |
| `Esc` | Close panels and the address bar focus |

## Your data

| What | Where |
| --- | --- |
| Visited pages | `~/.local/share/ftorium/history.log` (`unix ms`, URL, title, tab separated) |
| Searches | `~/.local/share/ftorium/searches.log` (`unix ms`, query, tab separated) |
| Pinned pages | `~/.local/share/ftorium/pinned.json` |
| Ad blocking rules | `~/.local/share/ftorium/adblock/` |
| Settings and custom themes | WebView local storage (will move to files) |

History can be disabled in Settings, Privacy, and cleared from the history page.

## Project structure

```text
ftorium/
├── index.html
├── overlay.html
├── src/
│   ├── main.ts
│   ├── settings.ts
│   ├── history.ts
│   ├── pinned.ts
│   ├── elements.ts
│   ├── themes.ts
│   ├── themeui.ts
│   ├── periodic.ts
│   ├── startpage.ts
│   ├── welcome.ts
│   ├── overlay.ts
│   └── style.css
└── src-tauri/
    ├── src/
    │   ├── main.rs
    │   ├── lib.rs
    │   ├── store.rs
    │   ├── blocker.rs
    │   ├── hardening.rs
    │   └── overlay.rs
    ├── capabilities/default.json
    ├── build.rs
    ├── Cargo.toml
    └── tauri.conf.json
```

- `src/` is a vanilla TypeScript interface served by Vite. It owns tabs, the address bar, settings, themes and history views.
- `src-tauri/` is the Rust side: one webview per tab, navigation events, history and pinned storage, the ad blocker and WebKit hardening.
- `overlay.html` is the small page shown in the overlay webview that floats above the site.

## Known limitations

- The site permissions panel is interface only: choices are saved but not yet enforced on web pages.
- Ad blocking uses WebKit content filters, so there are no scriptlets or anti-adblock countermeasures. Some ads (for example video ads on YouTube) are not blocked, and rules apply to pages opened after the lists have loaded.
- The overlay page (`overlay.html`) is not part of the production bundle yet, so the permissions panel works in development builds only.
- Keyboard shortcuts do not work while the focus is inside a web page.
- Settings live in WebView storage, which differs between development and release builds.
- No downloads manager, bookmarks beyond pinned pages, extensions or password manager yet.
- Mouse wheel scrolling feels uneven with some high-resolution wheels. This is down to the wheel and compositor events, and a smooth scrolling toggle is planned.
- Only Linux with WebKitGTK is supported.

## Roadmap

- Downloads, global keyboard shortcuts and a smooth scrolling toggle.
- Enforce site permissions through WebKit.
- Move settings to files (or SQLite) and add import and export.
- A WebExtensions-compatible layer: userscripts first, then content scripts and background pages.
- Chrome theme import.
- Content security policy for the interface and a separate engine module, which keeps a future engine switch cheap.
- Descriptions for every element on the start page.
- Packaging: AUR packages (`ftorium`, `ftorium-bin`) and a project pacman repository.

## Troubleshooting

- **Blank or gray window.** Some NVIDIA and Wayland setups need WebKitGTK environment flags. Try `WEBKIT_DISABLE_DMABUF_RENDERER=1 npm run tauri dev`, and also try without it, because on some systems it causes a gray window instead.
- **No sound or video.** Install the GStreamer plugins listed above.
- **Ad blocking does nothing.** Check that `~/.local/share/ftorium/adblock/rules.json` exists. Errors are printed to the terminal with the `adblock:` prefix.

## Credits

- [Tauri](https://tauri.app), [WebKitGTK](https://webkitgtk.org) and [Vite](https://vite.dev).
- [adblock-rust](https://github.com/brave/adblock-rust) by Brave for filter parsing and conversion.
- [EasyList and EasyPrivacy](https://easylist.to) filter lists, downloaded at runtime and not bundled.
- Color palettes of Gruvbox, Kanagawa, Catppuccin, Nord, Tokyo Night, Dracula, Rosé Pine, Everforest and One Dark belong to their respective authors.
