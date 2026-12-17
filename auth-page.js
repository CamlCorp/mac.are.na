// The page the browser lands on after Are.na's OAuth "Authorize" screen.
// Styled after that screen. Two designs (Paper): style 'detailed' = "A · Mirrors Authorize",
// style 'quiet' = "B · Quiet". Picked in the ⋯ menu › Sign-in Page.

const { PATH } = require('./logo');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CHECK = '<circle cx="8" cy="8" r="6.8"/><path d="M5.2 8.3l1.9 1.9 3.8-4"/>';
const ALERT = '<circle cx="8" cy="8" r="6.8"/><path d="M8 4.6v4.3"/><path d="M8 11.2v.1"/>';
const STYLES = ['detailed', 'quiet'];

// { user } on success, or { error } on failure.
function authPage({ user, error, style = 'detailed' }) {
  const ok = !error;
  const back = `<button class="primary" id="back">${ok ? 'Return to mac.are.na' : 'Open mac.are.na'}</button>`;
  const why = `${esc(error)}. Open mac.are.na and try signing in again.`;

  if (style === 'quiet') {
    const body = ok
      ? `mac.are.na is now connected to your Are.na account${user ? `, <b>${esc(user)}</b>` : ''}. You can close this tab.`
      : why;
    // Success shows a looping demo of a capture (design/lab.html · B · Wide, white desktop), served at /demo.mp4.
    const demo = ok ? `
  <div class="demo"><video src="/demo.mp4" autoplay loop muted playsinline aria-label="Demo: take a screenshot with ⌘⇧A, search for a channel and connect it"></video></div>` : '';
    return frame({ ok, wide: ok, main: `
  <h1 class="tight">${ok ? 'mac.are.na is connected' : 'Sign-in didn’t finish'}</h1>
  <p class="body" role="status">${body}</p>${demo}
  <div class="actions tight">${back}</div>` });
  }

  const rows = ok ? `
  <dl>
    ${user ? `<div><dt>Account</dt><dd>${esc(user)}</dd></div>` : ''}
    <div><dt>Access</dt><dd>Read and write access to your account</dd></div>
  </dl>` : '';
  return frame({ ok, main: `
  <h1>${ok ? 'mac.are.na is connected to Are.na' : 'Sign-in didn’t finish'}</h1>
  <div class="notice${ok ? '' : ' err'}" role="status"><svg viewBox="0 0 16 16" aria-hidden="true">${ok ? CHECK : ALERT}</svg><span>${ok ? 'You’re signed in. Head back to mac.are.na to start connecting blocks.' : why}</span></div>
  ${rows}
  <div class="actions">
    ${back}
    <button class="secondary" id="close">Close tab</button>
  </div>` });
}

function frame({ ok, main, wide = false }) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${ok ? 'Connected' : 'Sign-in failed'} · mac.are.na</title>
<style>
  * { box-sizing: border-box; margin: 0; }
  /* follows the system: dark by default, light when macOS is in light mode */
  :root { color-scheme: dark light; --bg: #000; --fg: #e6e6e6; --meta: #a6a6a6; --faint: #6b6b6b; --mark: #ccc; --rule: #262626;
          --notice: #333; --notice-line: #555; --notice-fg: #fff; --edge: rgba(255,255,255,.12);
          --btn: #1a1a1a; --btn-fg: #e5e5e5; --btn-line: #4f4f4f; --btn-fg-hover: #fff; --secondary: #1c1c1c; --secondary-hover: #262626; }
  @media (prefers-color-scheme: light) {
    :root { --bg: #fff; --fg: #1a1a1a; --meta: #6b6b6b; --faint: #8c8c8c; --mark: #333; --rule: #e6e6e6;
            --notice: #f4f4f4; --notice-line: #ddd; --notice-fg: #000; --edge: rgba(0,0,0,.12);
            --btn: #f7f7f7; --btn-fg: #333; --btn-line: #dedede; --btn-fg-hover: #000; --secondary: #f0f0f0; --secondary-hover: #e6e6e6; }
  }
  html { background: var(--bg); }
  body { font: 15px/21px Arial, sans-serif; color: var(--fg); padding: 20vh 24px 48px; }
  main { width: 100%; max-width: 346px; margin: 0 auto; display: flex; flex-direction: column; }
  /* wide: the text column stays 346px; the demo runs 640px, centred under it */
  body.wide { padding-top: 14vh; }
  .demo { width: min(640px, calc(100vw - 48px)) !important; aspect-ratio: 16 / 10; margin: 36px 0 0 calc(50% - min(320px, 50vw - 24px));
          border-radius: 6px; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px var(--edge); }
  .demo video { display: block; width: 100%; height: 100%; object-fit: cover; }
  .demo + .actions { padding-top: 28px; }
  .mark { width: 19px; height: 11px; fill: var(--mark); }
  h1 { font-weight: 400; font-size: 28px; line-height: 32px; letter-spacing: -0.005em; padding: 20px 0 34px; }
  h1.tight { padding-bottom: 10px; }
  .body { color: var(--meta); }
  .body b { font-weight: 400; color: var(--fg); }
  .notice { display: flex; gap: 11px; align-items: flex-start; padding: 14px 16px; background: var(--notice); border: 1px solid var(--notice-line); border-radius: 2px; color: var(--notice-fg); }
  .notice svg { flex: none; width: 15px; height: 15px; margin-top: 3px; fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
  .notice.err svg { color: #e0645d; }
  dl { padding-top: 34px; font-size: 12px; line-height: 16px; color: var(--meta); }
  dl div { display: flex; justify-content: space-between; gap: 16px; padding: 3px 0 4px; border-bottom: 1px solid var(--rule); }
  dd { text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .actions { display: flex; flex-direction: column; gap: 9px; padding-top: 32px; }
  .actions.tight { padding-top: 28px; }
  button { align-self: center; padding: 8px 16px; line-height: 16px; border: 0; border-radius: 2px; font: 700 13px Arial, sans-serif; letter-spacing: 0.01em; cursor: pointer; }
  /* colours of Are.na's own Connect button */
  .primary { background: var(--btn); color: var(--btn-fg); }
  /* hover: same fill, a 1px outline drawn inside (the size doesn't change) and the label goes full black/white */
  .primary:hover { box-shadow: inset 0 0 0 1px var(--btn-line); color: var(--btn-fg-hover); }
  .secondary { background: var(--secondary); color: var(--fg); }
  .secondary:hover { background: var(--secondary-hover); }
  button:focus-visible { outline: 1px solid var(--meta); outline-offset: 2px; }
  .hint { padding-top: 12px; font-size: 12px; color: var(--faint); text-align: center; min-height: 28px; }
</style>
<body${wide ? ' class="wide"' : ''}>
<main>
  <svg class="mark" viewBox="0 0 150.4 89" aria-label="Are.na"><path fill-rule="evenodd" d="${PATH}"/></svg>${main}
  <p class="hint" id="hint"></p>
</main>
<script>
  const hint = (t) => { document.getElementById('hint').textContent = t; };
  function closeTab() {
    window.close();
    // Browsers only let a page close tabs it opened itself.
    setTimeout(() => hint('You can close this tab (⌘W).'), 150);
  }
  document.getElementById('back').onclick = () =>
    fetch('/return', { method: 'POST' }).then((r) => { if (!r.ok) throw 0; closeTab(); })
      .catch(() => { location.href = 'mac-are-na://open'; hint('mac.are.na is in your menu bar.'); });
  const close = document.getElementById('close');
  if (close) close.onclick = closeTab;
</script>
</html>`;
}

module.exports = { authPage, STYLES };
