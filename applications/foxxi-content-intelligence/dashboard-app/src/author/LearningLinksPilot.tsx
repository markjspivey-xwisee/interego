import React, { useMemo, useRef, useState } from 'react';
import { learningLinkQr, learningLinkQrSvg } from './learning-link-qr.js';
import { extensionSigner, walletExtension, type SigningIdentity } from '../auth/signer.js';
import {
  isPilotOwner, pilotConfig, downloadPilotCsv, sendPilotCommand, validatedLink, validatedReport, validatedList, summarizePilotAttempts, PilotUiError,
  type PilotAttempt, type PilotCommand, type PilotConfig, type PilotLink, type PilotSelection, type PilotListEntry,
} from './learning-links-pilot.js';

export function LearningLinksPilot({ identity }: { identity: SigningIdentity }) {
  if (!import.meta.env || !import.meta.env.DEV) return null;
  const config = pilotConfig(import.meta.env);
  if (!config || !isPilotOwner(config, identity)) return null;
  return <OwnerPanel key={config.owner} config={config} address={identity.extensionAddress!} />;
}

export function PilotAttributionStatus() {
  return <aside aria-label="Launch tracking mode">
    <p><strong>Anonymous, per launch</strong></p>
    <p>The report can connect a result to its launch and course revision. It cannot tell if two launches came from the same person.</p>
    <p>Verified learner tracking is not available in this pilot. Do not use a report to confirm an individual learner's completion.</p>
  </aside>;
}

function OwnerPanel({ config, address }: { config: PilotConfig; address: string }) {
  const [selection, setSelection] = useState<PilotSelection>('v1');
  const [link, setLink] = useState<PilotLink | null>(null);
  const [saved, setSaved] = useState<{ links: PilotListEntry[]; next: string | null } | null>(null);
  const [attempts, setAttempts] = useState<PilotAttempt[] | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const qr = useMemo(() => {
    if (!link || revoked) return null;
    try { return learningLinkQr(config, link); } catch { return null; }
  }, [config, link, revoked]);
  function downloadQr() {
    if (!qr || revoked) return;
    const url = URL.createObjectURL(new Blob([learningLinkQrSvg(qr)], { type: 'image/svg+xml' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = 'foxxi-learning-link-qr.svg';
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setState('QR download requested.');
  }
  async function act(command: PilotCommand) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true); setError(''); setState('Approve this action in your wallet.');
    try {
      const provider = walletExtension();
      if (!provider) throw new PilotUiError('The wallet extension is not available.');
      const signer = extensionSigner(address, provider);
      if (command.action === 'export') {
        const blob = await downloadPilotCsv(config, signer, command.linkId);
        const location = URL.createObjectURL(blob);
        const download = document.createElement('a');
        download.href = location;
        download.download = 'foxxi-learning-link-outcomes.csv';
        document.body.append(download);
        download.click();
        download.remove();
        setTimeout(() => URL.revokeObjectURL(location), 1000);
        setState('CSV download requested.');
        return;
      }
      const data = await sendPilotCommand(config, signer, command);
      switch (command.action) {
        case 'list':
          setSaved(validatedList(config, data)); setState('Links loaded.'); break;
        case 'create':
        case 'replace': {
          const next = validatedLink(config, data, command.action === 'replace' ? command.linkId : undefined);
          setLink(next); setAttempts(null); setSaved(null); setRevoked(false);
          setState(command.action === 'create' ? 'Link created.' : 'Course replaced. The URL did not change.');
          break;
        }
        case 'report':
          setAttempts(validatedReport(data)); setState('Report loaded.'); break;
        case 'revoke':
          if (data.revoked !== true) throw new PilotUiError('The bridge did not confirm revocation.');
          setRevoked(true); setSaved(null); setState('Revoked. New launches are blocked.'); break;
      }
    } catch (err) {
      setState('');
      // Wallet or network errors sometimes contain request internals; don't render them.
      setError(err instanceof PilotUiError ? err.message :
        'Action not completed. Check the selected wallet and try again.');
    } finally { setPending(false); inFlight.current = false; }
  }
  async function copy() {
    if (!link || revoked) return;
    setError('');
    try { await navigator.clipboard.writeText(link.href); setState('Learning link copied.'); }
    catch { setError('Clipboard unavailable. Select and copy the URL below.'); }
  }

  return <section aria-labelledby="foxxi-link-pilot-heading" style={{ margin: '16px 0', padding: 16, border: '1px solid currentColor' }}>
    <h2 id="foxxi-link-pilot-heading">Fictional Learning Link pilot</h2>
    <p>Local only. This panel manages fictional links for this publisher. Each change requires wallet approval.</p>
    <label>Test course <select value={selection} disabled={pending}
      onChange={event => setSelection(event.target.value === 'v2' ? 'v2' : 'v1')}>
      <option value="v1">Test course v1</option><option value="v2">Test course v2</option>
    </select></label>
    <button type="button" disabled={pending} onClick={() => void act({ action: 'list' })}>Load my links</button>
    {saved && <div aria-label="Publisher learning links">
      {saved.links.length === 0 ? <p>No links on this page.</p> : <ul>
        {saved.links.map(entry => <li key={entry.linkId}>
          <button type="button" disabled={pending} onClick={() => {
            setLink(entry); setRevoked(entry.revoked); setAttempts(null);
            setError(''); setState('Link selected.');
          }}>Select {entry.linkId.slice(0, 8)} (revision {entry.version}{entry.revoked ? ', revoked' : ''})</button>
        </li>)}
      </ul>}
      {saved.next && <button type="button" disabled={pending}
        onClick={() => void act({ action: 'list', after: saved.next! })}>Next links</button>}
    </div>}
    {!link ? <button type="button" disabled={pending} onClick={() => void act({ action: 'create', course: selection })}>Create learning link</button> : <>
      <label>Stable learning URL <input readOnly value={link.href} onFocus={event => event.currentTarget.select()} /></label>
      {qr && <figure>
        <svg viewBox={'0 0 ' + qr.size + ' ' + qr.size} width="180" height="180"
          role="img" aria-label="QR code for the stable learning URL" shapeRendering="crispEdges">
          <rect width={qr.size} height={qr.size} fill="white" />
          <path d={qr.path} fill="black" />
        </svg>
        <figcaption>The QR code stays the same when the course is replaced.</figcaption>
        <button type="button" onClick={downloadQr}>Download QR (SVG)</button>
      </figure>}
      <p>Revision {link.version}{revoked ? ' (revoked)' : ''}. Launch tracking: anonymous, per launch.</p>
      <button type="button" disabled={pending || revoked} onClick={() => void copy()}>Copy learning link</button>
      <button type="button" disabled={pending || revoked}
        onClick={() => void act({ action: 'replace', course: selection, linkId: link.linkId, expectedVersion: link.version })}>Replace course</button>
      <button type="button" disabled={pending} onClick={() => void act({ action: 'report', linkId: link.linkId })}>Load report</button>
      <button type="button" disabled={pending} onClick={() => void act({ action: 'export', linkId: link.linkId })}>Download CSV</button>
      <button type="button" disabled={pending || revoked} onClick={() => void act({ action: 'revoke', linkId: link.linkId })}>Revoke link</button>
    </>}
    {attempts && <div aria-label="Test attempt report">
      <PilotAttributionStatus />
      <p>{attempts.length} launches in this report</p>
      {attempts.length === 0 ? <p>No launches yet.</p> : <>
        <table>
          <caption>Launches by course revision</caption>
          <thead><tr><th scope="col">Revision</th><th scope="col">Launches</th>
            <th scope="col">No result yet</th><th scope="col">Completed</th><th scope="col">Passed</th></tr></thead>
          <tbody>{summarizePilotAttempts(attempts).map(row => <tr key={row.version}>
            <th scope="row">{row.version}</th><td>{row.launches}</td>
            <td>{row.noResult}</td><td>{row.completed}</td><td>{row.passed}</td>
          </tr>)}</tbody>
        </table>
        <p>Completed and passed can overlap. A launch with no result is not a failed attempt.</p>
        <details><summary>Individual launch results</summary><ul>
          {attempts.map((attempt, idx) => <li key={idx}>Revision {attempt.version}: {attempt.outcome
            ? (attempt.outcome.completed ? 'Completed' : 'Not completed') + ', ' +
              (attempt.outcome.passed ? 'passed' : 'did not pass') + ', ' + Math.round(attempt.outcome.score * 100) + '%'
            : 'No recorded result'}</li>)}
        </ul></details>
      </>}
    </div>}
    <p role="status">{state}</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
