// Agentation (agentation.com): click anything on a page, leave a note, and copy structured
// feedback (selectors, positions, text) to paste to a coding agent.
//
// Our pages are plain HTML, so this file bundles Agentation + React into one script
// (vendor/agentation.js, built by `npm run agentation`) that mounts itself when loaded:
//   <script src="vendor/agentation.js" data-app="Panel"></script>
// Optional: data-endpoint="http://localhost:4747" to sync with an agentation-mcp server.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Agentation } from 'agentation';

const script = document.currentScript;
const opts = {
  appName: script?.dataset.app || document.title || 'mac.are.na',
  endpoint: script?.dataset.endpoint || undefined,
};

function mount() {
  if (document.getElementById('agentation-root')) return;   // loaded twice
  const host = document.createElement('div');
  host.id = 'agentation-root';
  document.body.appendChild(host);
  createRoot(host).render(<Agentation appName={opts.appName} endpoint={opts.endpoint} useHashLocation />);
}

if (document.body) mount();
else document.addEventListener('DOMContentLoaded', mount);
