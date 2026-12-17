# mac.are.na

A menu bar app for Mac that captures anything on screen straight into your Are.na channels, plus its marketing site.

**Site preview:** https://claude.ai/artifact/CaeCBQQR3U4dBR1kCviy4w (a claude.ai page, private to its owner until shared; GitHub Pages is not available for private repos on the free plan)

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
