# mac.are.na

A menu bar app for Mac that captures anything on screen straight into your Are.na channels, plus its marketing site.

**Site preview:** https://camlcorp.github.io/mac.are.na/site/

## Download

[Apple Silicon](https://github.com/CamlCorp/mac.are.na/releases/latest/download/mac.are.na-arm64.zip) · [Intel](https://github.com/CamlCorp/mac.are.na/releases/latest/download/mac.are.na-x64.zip) · [all releases](https://github.com/CamlCorp/mac.are.na/releases)

Unzip and drag mac.are.na into Applications. It isn't notarized yet, so the first time, right-click it and choose Open.

## Shortcuts

Hold ⇧⌘ and press a letter: A captures a region, R records the screen as a GIF, E captures a window.

## Run it

```sh
npm install
npm start          # the Electron app
npm run finder     # build the Finder extension
```

## Layout

- `main.js`, `api.js`, `*-preload.js`, `*.html`: the Electron app
- `finder/`: Finder Sync extension and quick action
- `site/`: the website (`site/index.html`); `site/app/` holds the app screens the site plays
- `design/`: lab page and scripts that record the site's demo videos
