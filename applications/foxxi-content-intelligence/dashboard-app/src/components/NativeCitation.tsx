import React, { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { extensionAccount, extensionSigner, walletExtension } from '../auth/signer.js';
import { mintSessionTokenWithSigner } from '../auth/session-token.js';
import { nativeCitationTarget, readNativeCitation } from '../native-citation.js';

const sessionMs = 5 * 60_000;
type View = 'ready' | 'signing' | 'loading' | 'unavailable' | { excerpt: string };
type WalletEvents = {
  on(event: string, callback: () => void): void;
  removeListener(event: string, callback: () => void): void;
};

/** Each opening requires a fresh ordinary wallet signature. No roster, saved
 * token, imported course, transcript, or ambient cookie participates. */
export function NativeCitation({ origin }: { origin: string }) {
  const [view, setView] = useState<View>('ready');
  const active = useRef<AbortController | null>(null);
  const href = window.location.href;
  const allowed = window.top === window.self && !!nativeCitationTarget(origin, href);

  function clear(next: View = 'ready') {
    active.current?.abort();
    active.current = null;
    setView(next);
  }

  useLayoutEffect(() => {
    const forget = () => flushSync(() => clear());
    const hidden = () => { if (document.hidden) forget(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) forget(); };
    for (const event of ['pagehide', 'storage', 'popstate', 'hashchange']) window.addEventListener(event, forget);
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      active.current?.abort();
      for (const event of ['pagehide', 'storage', 'popstate', 'hashchange']) window.removeEventListener(event, forget);
      window.removeEventListener('pageshow', restored);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);

  async function open() {
    if (active.current || !allowed || document.hidden || window.location.href !== href) return;
    const request = new AbortController();
    active.current = request;
    const expire = () => { if (!request.signal.aborted) flushSync(() => clear('unavailable')); };
    const expires = Date.now() + sessionMs;
    const expiry = window.setTimeout(expire, sessionMs);
    request.signal.addEventListener('abort', () => window.clearTimeout(expiry), { once: true });
    const current = () => !request.signal.aborted && Date.now() < expires &&
      !document.hidden && window.location.href === href;
    setView('signing');
    try {
      const provider = walletExtension() as (NonNullable<ReturnType<typeof walletExtension>> & WalletEvents) | undefined;
      if (!provider || typeof provider.on !== 'function' || typeof provider.removeListener !== 'function') return expire();
      for (const event of ['accountsChanged', 'disconnect', 'chainChanged']) {
        provider.on(event, expire);
        request.signal.addEventListener('abort', () => {
          try { provider.removeListener(event, expire); } catch { /* Already closed. */ }
        }, { once: true });
      }
      const address = await extensionAccount(provider);
      if (!current()) return expire();
      const bearer = await mintSessionTokenWithSigner(
        extensionSigner(address, provider), 'did:ethr:' + address, sessionMs, href,
      );
      if (!current()) return expire();
      setView('loading');
      const deadline = window.setTimeout(expire, 8000);
      try {
        const excerpt = await readNativeCitation(origin, href, bearer, request.signal);
        if (!current() || !excerpt) return expire();
        setView({ excerpt });
      } finally { window.clearTimeout(deadline); }
    } catch { expire(); }
  }

  const busy = view === 'signing' || view === 'loading';
  const message = !allowed || view === 'unavailable' ? 'This passage is unavailable.' :
    view === 'signing' ? 'Confirm sign-in in your wallet.' :
    view === 'loading' ? 'Opening passage…' : 'Sign in with the wallet linked to your learner account.';
  return <main aria-labelledby="passage-title" style={{ margin: '8vh auto', maxWidth: 680, padding: 24 }}>
    <div className="label">Foxxi</div>
    <h1 id="passage-title">Cited passage</h1>
    {allowed && typeof view === 'object'
      ? <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 20 }}><mark>{view.excerpt}</mark></p>
      : <p role="status">{message}</p>}
    {allowed && (typeof view === 'object' || busy
      ? <button onClick={() => clear()}>{busy ? 'Cancel' : 'Close passage'}</button>
      : <button onClick={() => void open()}>Sign in with wallet</button>)}
  </main>;
}
