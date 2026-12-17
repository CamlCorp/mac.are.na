// Stands in for region-preload.js: the area picker and the Stop bar report to the page around them.
window.region = {
  done: (rect) => window.frameElement?.dispatchEvent(new CustomEvent('region-done', { detail: rect })),
  cancel: () => window.frameElement?.dispatchEvent(new CustomEvent('region-cancel')),
  stop: () => window.frameElement?.dispatchEvent(new CustomEvent('region-stop')),
};
