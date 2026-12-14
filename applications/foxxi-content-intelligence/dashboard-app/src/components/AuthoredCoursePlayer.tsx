import React, { useRef, useState } from 'react';
import type { FoxxiSession } from '../auth/session.js';
import { signerFor } from '../auth/signer.js';
import { postSigned } from '../auth/signed-request.js';
import { draftFor, problemWith, repliesFor, type Draft, type LearnerQuestion } from '../learn/answers.js';
import { QuestionField } from './QuestionField.js';

type Sco = { id: string; title: string; body: string; assessment?: LearnerQuestion[] };
type Launch = { sessionId: string; launchedBy: string; course: { id: string }; sco: Sco };
type Outcome = { done: true; completed: boolean; passed: boolean; score: number; recorded: boolean };
type Step = Outcome | { done: false; sco: Sco; stepNotKept?: string };

/** Keep the dashboard signer in this tab; send only signed envelopes to the bridge. */
export function AuthoredCoursePlayer({ base, courseId, authorDid, title, session }: {
  base: string; courseId: string; authorDid: string; title: string; session: FoxxiSession;
}) {
  const [attempt, setAttempt] = useState<string>();
  const [sco, setSco] = useState<Sco>();
  const [answers, setAnswers] = useState<Draft[]>([]);
  const [outcome, setOutcome] = useState<Outcome>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const pending = useRef(false);

  function show(s: Sco) {
    setSco(s);
    setAnswers((s.assessment ?? []).map(draftFor));
  }

  async function act(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not reach Foxxi.'); }
    finally { pending.current = false; setBusy(false); }
  }

  function begin() {
    void act(async () => {
      const signer = signerFor(session);
      const did = ('did:ethr:' + signer.address).toLowerCase();
      if (session.webId.toLowerCase() !== did) throw new Error('Sign in again to play under your current learner identity.');
      const started = await postSigned<Launch>(base + '/agent/scorm/launch', signer, {
        course_id: courseId, author_did: authorDid,
      });
      if (started.launchedBy?.toLowerCase() !== did || started.course?.id !== courseId ||
          !started.sessionId || !started.sco?.id) throw new Error('Foxxi could not confirm this attempt belongs to your current sign-in.');
      setAttempt(started.sessionId);
      show(started.sco);
    });
  }

  function submit() {
    if (!attempt || !sco) return;
    const questions = sco.assessment ?? [];
    const problems = questions.map((q, i) => problemWith(q, answers[i] ?? draftFor(q)));
    if (problems.some(Boolean)) { setError('Complete each required answer before submitting.'); return; }
    const replies = repliesFor(questions, answers);
    void act(async () => {
      const result = await postSigned<Step>(base + '/agent/scorm/submit', signerFor(session), {
        session_id: attempt, ...(replies.length ? { answers: replies } : {}),
      });
      if (result.done) {
        setWarning('');
        setOutcome(result);
      } else if (result.sco?.id) {
        setWarning(result.stepNotKept ?? '');
        show(result.sco);
      } else {
        throw new Error('The bridge did not confirm the next lesson. Check your record before retrying.');
      }
    });
  }

  return <section aria-label={title + ' player'} style={{ display: 'grid', gap: 8, marginTop: 12 }}>
    <div>Playing as {session.name}. This is the same learner used by course chat.</div>
    {error && <div role="alert">{error}</div>}
    {warning && <div role="status">{warning}</div>}
    {!attempt && <div><button type="button" disabled={busy} onClick={begin}>{busy ? 'Starting…' : 'Start course'}</button></div>}
    {!outcome && sco && <form key={sco.id} onSubmit={e => { e.preventDefault(); submit(); }} style={{ display: 'grid', gap: 8 }}>
      <h3 style={{ margin: 0 }}>{sco.title}</h3>
      <div style={{ whiteSpace: 'pre-wrap' }}>{sco.body}</div>
      {(sco.assessment ?? []).map((q, i) => <QuestionField key={q.index}
        name={courseId + ':' + sco.id + ':' + q.index} q={q} draft={answers[i] ?? draftFor(q)} disabled={busy}
        onChange={draft => setAnswers(prev => prev.map((a, j) => i === j ? draft : a))}
        problem={error ? problemWith(q, answers[i] ?? draftFor(q)) : null}
      />)}
      <div><button type="submit" disabled={busy}>{busy ? 'Checking…' : answers.length ? 'Submit answers' : 'Continue'}</button></div>
    </form>}
    {outcome && <div role="status">
      {outcome.completed ? 'Course complete.' : 'Course not complete.'}{' '}
      {outcome.recorded && Number.isFinite(outcome.score) ? 'Recorded course score: ' + Math.round(outcome.score * 1000) / 10 + '%.' :
        'No course score was confirmed in your record.'}
    </div>}
  </section>;
}
