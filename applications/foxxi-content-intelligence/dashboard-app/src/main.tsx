import React from 'react';
import ReactDOM from 'react-dom/client';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const native = import.meta.env.VITE_FOXXI_NATIVE_CITATION_ORIGIN;

// A separate build entry keeps the roster, sample content and general bridge
// probes out of the private reader. A malformed stage never loads the demo.
async function start() {
  if (native) {
    if (import.meta.env.VITE_FOXXI_PROTECTED_CITATION_BRIDGE || import.meta.env.VITE_FOXXI_LINKED_CHAT === '1') {
      throw new Error('Conflicting citation configuration');
    }
    const { NativeCitation } = await import('./components/NativeCitation.js');
    root.render(<React.StrictMode><NativeCitation origin={native} /></React.StrictMode>);
    return;
  }
  const { App } = await import('./App.js');
  root.render(<React.StrictMode><App /></React.StrictMode>);
}
void start().catch(() => root.render(<main role="status">This page is unavailable.</main>));
