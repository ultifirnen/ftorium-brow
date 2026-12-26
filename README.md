# ftorium

[Установка зависимостей, запуск и проверка бета-версии](#beta-test)

A minimalist, lightweight web browser for Linux, built with Tauri 2, Rust and WebKitGTK.

One compact top row, no visual noise, themes borrowed from the periodic table, and local files for history and pinned pages.

> **Status:** early development. Linux only. Developed and tested on Arch Linux (Hyprland, Wayland, NVIDIA). Expect rough edges and missing features, see [Known limitations](#known-limitations) and the [Roadmap](#roadmap).

## Features

**Browsing**

- Compact single-row interface: back, forward, reload, address bar, tabs, pinned pages and actions share one line.
- Tabs with open and close animations. Each tab is its own WebKitGTK webview. Middle click closes a tab.
- Smart address bar: type a URL or a search query. Local addresses such as `localhost:3000` and IPs open over `http`, domains over `https`, anything else is searched.
- Search engines: DuckDuckGo (default), Google, Brave Search, Ecosia, Startpage, or your own URL template with `%s`.
- Pinned pages: pin the current page with one click and it appears next to the address bar. Click opens it, middle click opens it in a new tab, right click unpins.
- History page with search, grouping by day, per-entry removal and a two-step "clear all". Visited pages and searches are stored in plain text files.
- The site permissions sidebar lets you ask or block camera, microphone, location and notification requests. Pop-ups are blocked.

**Privacy and security**

- WebKit filters requests using the built-in domain list and your local list in Settings → AdBlock.
- Only the main interface can invoke the custom Rust commands. Navigation is limited to HTTP, HTTPS and `about:blank`.
- The site button highlights plain HTTP connections.
- Password manager with a generator, multiple logins per site and user-triggered form filling. Open the key icon or Settings → Privacy → Manage passwords.

**Look and feel**

- 118 element themes: pick any element of the periodic table and its family and position define the accent color and the tint of the whole interface, in dark or light mode.
- 13 named themes: Gruvbox Dark and Light, Kanagawa Wave and Dragon, Catppuccin Mocha and Latte, Nord, Tokyo Night, Dracula, Rosé Pine and Rosé Pine Dawn, Everforest, One Dark.
- Custom theme editor: set every part of the interface (page background, toolbar, active tab, borders, text, accent and more) with HSL sliders or hex codes and see the result live.
- Start page with the tile of the selected element and a sliding information panel.
- First-run setup in English or Russian with live previews of named themes and element palettes, followed by a review step.
- Firefox-style settings page with search: General, Search, Appearance, Privacy and AdBlock.

## Установка ftorium-bin на Arch Linux

Готовый пакет для x86_64 можно установить через pacman. Если вы собираете его из исходников, сначала установите [зависимости для Arch Linux](#beta-test) и `desktop-file-utils`, затем выполните в корне проекта

```bash
npm ci
npm run package:arch
```

Сборка создаёт release-версию со встроенным интерфейсом и упаковывает её через `makepkg`. Запускайте сборку от обычного пользователя. Для установки используйте путь, который выведет скрипт. Для версии 0.1.0 команда выглядит так

```bash
sudo pacman -U ./packages/ftorium-bin-0.1.0-2-x86_64.pkg.tar.zst
```

После установки запустите `ftorium` в терминале или откройте `rofi -show drun` и введите `ftorium`. Пакет добавляет команду `/usr/bin/ftorium`, запись `/usr/share/applications/ftorium.desktop` и значок в тему hicolor. Vite и Node.js для запуска не нужны. Браузер по умолчанию останется прежним.

Если Rofi использует старый кэш приложений, однократно выполните `rofi -show drun -drun-reload-desktop-cache`. Чтобы удалить пакет, выполните `sudo pacman -R ftorium-bin`.

## Менеджер паролей

Нажмите на ключ рядом с историей или откройте «Настройки → Приватность → Управление паролями». Для работы нужна запущенная служба Secret Service в пользовательском сеансе Linux, например GNOME Keyring или KWallet с поддержкой Secret Service. Если служба недоступна, остальные функции браузера продолжат работать.

1. Откройте страницу входа по HTTPS. Нажмите на ключ и выберите «Добавить». Проверьте сайт, укажите логин и пароль, затем нажмите «Сохранить». Для новой учётной записи можно сгенерировать пароль из 24 символов. Сохранение записи в браузере само по себе не меняет пароль на сайте.
2. Чтобы войти, откройте форму входа и нажмите «Заполнить» у нужного логина. Проверьте адрес перед заполнением. Страница получит значения полей и сможет их прочитать. ftorium не нажимает кнопку входа.
3. Для замены пароля выберите «Изменить». Удаление требует повторного нажатия. Панель закрывается по Esc, при смене вкладки или после двух минут бездействия.

Кнопка заполнения появляется только для точного HTTPS-адреса сайта с тем же портом. Поддомены считаются разными сайтами. Поле пароля должно быть пустым и видимым. Встроенные фреймы, формы регистрации с `new-password`, отправка через GET и формы с адресом отправки на другом сайте не поддерживаются. Браузер не перехватывает ввод на сайтах и не предлагает автоматически сохранить пароль после входа.

Логины, адреса и пароли хранятся вместе в секрете `ftorium — Passwords`. В [поисковые атрибуты libsecret](https://gnome.pages.gitlab.gnome.org/libsecret/method.Item.get_attributes.html) попадает только идентификатор профиля. У сборок разработки и выпуска разные профили. Для заполнения браузер передаёт данные в отдельный [мир скриптов WebKit](https://webkitgtk.org/reference/webkit2gtk/stable/method.WebView.call_async_javascript_function.html). Очистка истории не удаляет пароли.

<a id="beta-test"></a>

## Тестирование бета-версии

Для теста нужен Linux с графическим сеансом Wayland или X11. При первой сборке npm и Cargo скачивают зависимости. Запускайте браузер от обычного пользователя.

### 1. Установите зависимости

**Arch Linux** — обновите систему и установите инструменты сборки, Node.js, Rust и библиотеки интерфейса одной командой.

```bash
sudo pacman -Syu --needed git base-devel pkgconf curl wget file openssl \
  gtk3 webkit2gtk-4.1 libsecret librsvg xdotool nodejs npm rust
```

Если вы уже используете rustup, уберите пакет `rust` из команды и выполните `rustup update stable`. Для проверки воспроизведения видео и звука дополнительно установите плагины GStreamer.

```bash
sudo pacman -S --needed gst-plugins-base gst-plugins-good gst-plugins-bad gst-libav
```

**Ubuntu 24.04 / Debian 13** — установите системные библиотеки и инструменты сборки.

```bash
sudo apt update
sudo apt install git build-essential pkg-config curl wget file libssl-dev \
  libgtk-3-dev libwebkit2gtk-4.1-dev libsecret-1-dev libayatana-appindicator3-dev \
  librsvg2-dev libxdo-dev
```

Установите [Node.js LTS с npm](https://nodejs.org/en/download) и [Rust stable через rustup](https://rustup.rs/), если их ещё нет или версии из репозитория дистрибутива устарели. После установки откройте новый терминал. Для других дистрибутивов см. [системные зависимости Tauri для Linux](https://v2.tauri.app/start/prerequisites/#linux).

Проверьте версии. Для этой сборки используйте Rust 1.92 или новее и Node.js 22.12 или новее. Последняя команда должна вывести две версии библиотек. Число 4.1 в имени пакета WebKitGTK обозначает версию API, поэтому вывод вида `2.54.4` нормален.

```bash
node --version
npm --version
rustc --version
cargo --version
pkg-config --modversion gtk+-3.0 webkit2gtk-4.1
```

### 2. Скачайте проект и запустите браузер

```bash
git clone https://github.com/ultifirnen/ftorium-brow.git
cd ftorium-brow
npm ci
npm run tauri dev
```

Если репозиторий уже скачан, начните с `npm ci` в его корне. Локальный Tauri CLI устанавливается вместе с зависимостями. Первая сборка Rust может занять несколько минут. Дождитесь отдельного окна ftorium. Команда `npm run dev` запускает только интерфейс Vite без нативных вкладок и истории.

Для остановки нажмите `Ctrl+C` в терминале. При следующем запуске из той же папки достаточно `npm run tauri dev`.

### 3. Проверьте основные функции

| Действие | Ожидаемый результат |
| --- | --- |
| Выберите язык, тему и поисковик. Завершите настройку и перезапустите браузер. | Выбор сохранён. Чтобы повторить настройку, откройте «Настройки → Основные → Пройти заново». |
| Откройте несколько вкладок, быстро переключайтесь между ними и закройте одну средней кнопкой мыши. | Активная вкладка соответствует странице. При загрузке иконки крестик остаётся на месте. |
| На открытом сайте нажмите кнопку слева в адресной строке. | Панель разрешений видна целиком, сайт сдвигается вправо. |
| Включите сохранение истории, откройте `https://example.org`, закрепите страницу и выполните поиск из адресной строки. | После перезапуска в истории есть страница и запрос, закреплённая страница осталась на панели. |
| Добавьте `example.org` в «Настройки → AdBlock», сохраните список и откройте адрес в новой вкладке. Затем удалите строку и снова сохраните. | С правилом сайт блокируется. После удаления правила и обновления страница снова открывается. |

Файлы создаются по мере использования функций. Проверить их наличие можно без вывода самой истории.

```bash
ls -l "${XDG_DATA_HOME:-$HOME/.local/share}/ftorium"
```

### 4. Проверьте сборку и тесты

В корне проекта проверьте сборку, заполнение форм и код Rust. Тест хранилища запускает libsecret в отдельном процессе с временным тестовым файлом.

```bash
npm run build
node tests/fill-login.test.mjs
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

Для отдельного исполняемого файла без установочного пакета выполните следующие команды.

```bash
npm run tauri build -- --no-bundle
./src-tauri/target/release/ftorium
```

Если окно пустое, см. [Troubleshooting](#troubleshooting). Если ошибка повторяется, [создайте issue](https://github.com/ultifirnen/ftorium-brow/issues/new). Укажите дистрибутив, Wayland или X11, вывод `git rev-parse --short HEAD`, шаги, ожидаемый и фактический результат. Приложите только относящиеся к ошибке строки терминала, убрав личные адреса, токены и поисковые запросы.

## Build and run

Install the [Linux prerequisites for Tauri](https://v2.tauri.app/start/prerequisites/#linux), libsecret development headers, Git, Rust stable (1.92+), Node.js (22.12+) and npm. The setup guide above includes Arch Linux, Ubuntu and Debian commands.

```bash
git clone https://github.com/ultifirnen/ftorium-brow.git
cd ftorium-brow
npm ci
npm run tauri dev
```

## Keyboard shortcuts

Ctrl shortcuts are handled in both the browser interface and page views. Esc applies to the browser interface.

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
| Local block list | `~/.local/share/ftorium/blocked-domains.txt` |
| Settings, custom themes and site blocks | WebView local storage |
| Saved logins | Linux Secret Service via libsecret |

History can be disabled in Settings, Privacy, and cleared from the history page.

## Project structure

```text
ftorium-brow/
├── index.html
├── src/
│   ├── main.ts
│   ├── settings.ts
│   ├── history.ts
│   ├── passwords.ts
│   ├── pinned.ts
│   ├── elements.ts
│   ├── themes.ts
│   ├── themeui.ts
│   ├── periodic.ts
│   ├── startpage.ts
│   ├── welcome.ts
│   ├── i18n.ts
│   └── style.css
└── src-tauri/
    ├── src/
    │   ├── main.rs
    │   ├── lib.rs
    │   ├── store.rs
    │   ├── passwords.rs
    │   ├── keyring.c
    │   ├── fill-login.js
    │   ├── blocker.rs
    │   ├── permissions.rs
    │   └── favicon.rs
    ├── capabilities/default.json
    ├── build.rs
    ├── Cargo.toml
    └── tauri.conf.json
```

- `src/` is a vanilla TypeScript interface served by Vite. It owns tabs, the address bar, settings, themes and history views.
- `src-tauri/` is the Rust side: one webview per tab, navigation events, history and pinned storage, the ad blocker and WebKit hardening.

## Known limitations

- Ad blocking uses WebKit content filters, so there are no scriptlets or anti-adblock countermeasures. Some ads (for example video ads on YouTube) are not blocked, and open pages may need a reload after a rule change.
- Settings live in WebView storage, which differs between development and release builds.
- No downloads manager, bookmarks beyond pinned pages or extensions yet.
- Mouse wheel scrolling feels uneven with some high-resolution wheels. This is down to the wheel and compositor events, and a smooth scrolling toggle is planned.
- Only Linux with WebKitGTK is supported.

## Roadmap

- Downloads and a smooth scrolling toggle.
- Move settings to files (or SQLite) and add import and export.
- A WebExtensions-compatible layer: userscripts first, then content scripts and background pages.
- Chrome theme import.
- Content security policy for the interface and a separate engine module, which keeps a future engine switch cheap.
- Descriptions for every element on the start page.
- Packaging: AUR packages (`ftorium`, `ftorium-bin`) and a project pacman repository.

## Troubleshooting

- **Blank or gray window.** Some NVIDIA and Wayland setups need WebKitGTK environment flags. Try `WEBKIT_DISABLE_DMABUF_RENDERER=1 npm run tauri dev`, and also try without it, because on some systems it causes a gray window instead.
- **No sound or video.** Install the GStreamer plugins listed above.
- **Ad blocking does nothing.** Save a test domain in Settings → AdBlock and reload the page. Check the local block list in the data directory above.

## Credits

- [Tauri](https://tauri.app), [WebKitGTK](https://webkitgtk.org) and [Vite](https://vite.dev).
- Color palettes of Gruvbox, Kanagawa, Catppuccin, Nord, Tokyo Night, Dracula, Rosé Pine, Everforest and One Dark belong to their respective authors.
