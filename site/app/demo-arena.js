// Stands in for the Electron app (preload.js's window.arena) so the real panel (index.html, copied
// here by site/make-panel.js) runs on the website: signed in, a few sample channels, captures that
// return a sample image, and a Connect that pretends to upload. Nothing leaves the page.
(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // open on the empty drop-zone view (the panel remembers its view in localStorage)
  try { localStorage.setItem('view', 'media'); } catch {}
  const noop = () => {};
  const on = {};   // the panel's callbacks the app would call
  window.reopenPanel = () => on.opened?.({ fresh: true });
  const channels = [
    { slug: 'arabic-type', title: 'Arabic Type', length: 48, owner: 'You', status: 'closed' },
    { slug: 'book-covers', title: 'Book Covers', length: 230, owner: 'You', status: 'public' },
    { slug: 'perfume-labels', title: 'Perfume Labels', length: 31, owner: 'You', status: 'closed' },
    { slug: 'reference', title: 'Reference', length: 4, owner: 'You', status: 'private' },
    { slug: 'field-guides', title: 'Field Guides', length: 9, owner: 'You', status: 'public' },
    { slug: 'inbox', title: 'Inbox', length: 21, owner: 'You', status: 'private' },
  ];
  // the sample capture, as a data URL (the panel expects one)
  let sample = null;
  const sampleShot = async () => {
    if (sample) return sample;
    const blob = await (await fetch('../art.jpg')).blob();
    sample = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
    return sample;
  };

  window.arena = {
    authStatus: async () => ({ signedIn: true, user: { name: 'You', slug: 'you' }, oauth: true }),
    signInWithToken: noop, signInWithOAuth: noop, signOut: noop,
    openURL: (u) => { if (/^https:\/\/(www\.)?are\.na\//.test(u)) window.open(u, '_blank', 'noopener'); },
    clipboardText: async () => '',
    onAuthChanged: noop,
    listChannels: async () => { await wait(350); return channels; },
    searchChannels: async (q) => channels.filter((c) => c.title.toLowerCase().includes(String(q).toLowerCase())),
    onChannels: noop,
    createChannel: async (title, status = 'closed') => {
      await wait(300);
      const ch = { slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title, length: 0, owner: 'You', status };
      channels.unshift(ch);
      return ch;
    },
    save: async () => { await wait(900); return { open: null }; },
    screenshot: async () => { await wait(250); return sampleShot(); },
    record: async () => null,
    onRecordSaving: noop,
    peekClipboard: async () => null,
    frontTab: async () => ({ url: 'https://www.are.na/editorial', title: 'Are.na Editorial' }),
    preview: async () => null,
    pathFor: (file) => file?.name || '',
    menu: noop, drag: noop,
    // "hiding" (Close, Esc, after Done): put the frame back to full size and open fresh, as the app would next time
    hide: () => {
      const f = window.frameElement;
      if (f?.dataset.full) { f.style.height = f.dataset.full; delete f.dataset.full; }
      on.closed?.();
      f?.classList.add('off');   // gone until the menu bar icon is clicked (the page calls reopen)
    },
    // the app grows/shrinks its window; here the page's frame does it (same origin)
    resizeBy: (dy) => {
      const f = window.frameElement; if (!f || !Number.isFinite(dy)) return;
      f.style.height = Math.max(380, Math.round(f.getBoundingClientRect().height + dy)) + 'px';
      // the app's window reports its new size back; a frame may not, so ask the panel to measure again
      setTimeout(() => window.snapToRows?.(), 60);
    },
    compact: (h) => {
      const f = window.frameElement; if (!f || !Number.isFinite(h)) return;
      if (!f.dataset.full) f.dataset.full = f.style.height || '526px';
      f.style.height = Math.round(h) + 'px';
    },
    done: async () => 'panel',
    onOpened: (cb) => { on.opened = cb; }, onSource: noop, onClosed: (cb) => { on.closed = cb; }, onCollapse: noop, onAct: noop, onSetView: noop, onDetached: noop,
  };
})();
