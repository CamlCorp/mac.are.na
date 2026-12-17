// Stands in for the Electron side of the corner card (peek-preload.js), like demo-arena.js does for
// the panel. The page starts the card with frame.contentWindow.demoInit({ dataURL, name, w, h }).
(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const noop = () => {};
  const tell = (type, detail) => window.frameElement?.dispatchEvent(new CustomEvent(type, { detail }));
  const channels = [
    { slug: 'arabic-type', title: 'Arabic Type', length: 48, owner: 'You', status: 'closed' },
    { slug: 'book-covers', title: 'Book Covers', length: 230, owner: 'You', status: 'public' },
    { slug: 'perfume-labels', title: 'Perfume Labels', length: 31, owner: 'You', status: 'closed' },
    { slug: 'reference', title: 'Reference', length: 4, owner: 'You', status: 'private' },
  ];
  const on = {};
  window.demoInit = (p) => on.init?.({ file: p.name, ...p });
  window.demoDismiss = () => on.dismiss?.();
  window.peek = {
    onInit: (cb) => { on.init = cb; }, onDismiss: (cb) => { on.dismiss = cb; },
    size: (h) => tell('peek-size', h), focus: noop, drag: noop, expand: noop, open: noop,
    closed: () => tell('peek-closed'),
    copy: async () => {}, save: async () => '~/Desktop',
    authStatus: async () => ({ signedIn: true, user: 'You' }),
    listChannels: async () => { await wait(300); return channels; }, onChannels: noop,
    searchChannels: async (q) => channels.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())),
    createChannel: async (title, status) => ({ slug: title.toLowerCase().replace(/\W+/g, '-'), title, length: 0, owner: 'You', status }),
    connect: async () => { await wait(900); return { open: null }; },
  };
})();
