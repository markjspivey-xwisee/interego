import React, { useState } from 'react';
import { safeMeridianPassageHref } from '../../../src/course-passage-links.js';
import { signsOnly, type FoxxiSession } from '../auth/session.js';
import { signerFor } from '../auth/signer.js';
import { postSigned } from '../auth/signed-request.js';

interface Evidence {
  title: string;
  completion: { statementId: string } | null;
  score: { statementId: string; scaled?: number; raw?: number; max?: number } | null;
}
interface Citation { id: string; title: string; href?: string; snippet?: string; passageLinks?: { meridian?: string } }
interface Turn { question: string; answer: string; citations?: Citation[] }
export const asksProgress = /\b(my progress|my score|did i (?:finish|complete|pass)|have i (?:finished|completed|passed)|(?:what|which) (?:was |is )?(?:my |recorded )?(?:score|grade))\b/i;
const summarize = (e: Evidence) => {
  const s = e.score;
  const score = !s ? 'No score is recorded here.'
    : s.raw !== undefined && s.max !== undefined ? 'Recorded score: ' + s.raw + '/' + s.max + '.'
    : s.scaled !== undefined ? 'Recorded score: ' + (s.scaled * 100) + '%.'
    : 'Recorded raw score: ' + s.raw + '.';
  return e.title + ': ' + (e.completion ? 'Completion recorded. ' : 'No completion is recorded here. ') + score;
};
const safeCitation = (href: string | undefined, base: string) => {
  if (!href) return undefined;
  try {
    const u = new URL(href, base), expected = new URL(base);
    return u.origin === expected.origin && u.pathname.startsWith('/agent/scorm/course/') ? u.href : undefined;
  } catch { return undefined; }
};

export async function readProgressAnswer(base: string, bearer: string, kind: 'authored' | 'assigned', courseId: string, sectionId?: string): Promise<string> {
  const r = await fetch(base + '/content/own-course-progress', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + bearer },
    body: JSON.stringify({ course_id: courseId, catalog_kind: kind, ...(sectionId ? { section_id: sectionId } : {}) }),
  });
  if (r.status === 401) return 'Sign in again to view your learner record.';
  if (r.status === 404) return 'I couldn’t verify a learner record for this course.';
  if (!r.ok) return 'I couldn’t verify the learner record right now.';
  return summarizeProgress(await r.json() as ProgressResponse);
}

interface ProgressResponse { complete: boolean; course: Evidence; lesson: Evidence | null }
function summarizeProgress(data: ProgressResponse): string {
  const summary = data.lesson ? 'Lesson: ' + summarize(data.lesson) + '\nCourse rollup: ' + summarize(data.course) : 'Course: ' + summarize(data.course);
  const refs = [data.lesson, data.course].flatMap(e => [e?.completion?.statementId, e?.score?.statementId]).filter(Boolean);
  return summary + (data.complete ? '' : '\nSome records were unavailable; missing results are not proof you did not finish.') +
    (refs.length ? '\nRecord IDs: ' + [...new Set(refs)].join(', ') : '');
}


export function AuthoredCourseChat({ base, courseId, session }: { base: string; courseId: string; session: FoxxiSession }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [focus, setFocus] = useState<Citation | null>(null);
  const [ambiguous, setAmbiguous] = useState(false);
  const [busy, setBusy] = useState(false);

  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setQuestion('');
    const append = (answer: string, citations?: Citation[]) => setTurns(t => [...t, { question: q, answer, citations }]);
    try {
      if (asksProgress.test(q)) {

        if (!focus && ambiguous && !/\b(?:this|the) course\b/i.test(q)) {
          append('Which lesson did you mean? Open one of the cited sections above to select it.'); return;
        }
        if (!focus && !/\b(?:this|the) course\b/i.test(q) && /\b(?:that one|that lesson|it)\b/i.test(q)) {
          append('Ask about a lesson first, or open a section citation to select it.'); return;
        }
        const courseOnly = /\b(?:this|the) course\b/i.test(q);
        const sectionId = !courseOnly ? focus?.id : undefined;
        if (signsOnly(session)) {
          const data = await postSigned<ProgressResponse>(base + '/agent/scorm/own-progress', signerFor(session), {
            purpose: 'foxxi.scorm.own-progress', course_id: courseId, ...(sectionId ? { section_id: sectionId } : {}),
          });
          append(summarizeProgress(data));
        } else {
          append(await readProgressAnswer(base, session.bearerToken, 'authored', courseId, sectionId));
        }
      } else {
        const r = await fetch(base + '/agent/scorm/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ course_id: courseId, question: q, ...(focus ? { section_id: focus.id } : {}) }) });
        if (!r.ok) { append('I couldn’t read the course right now.'); return; }
        const data = await r.json() as { answer: string; sections?: Citation[] };
        const citations = (data.sections ?? []).filter(c => c.id && c.title);
        setFocus(citations.length === 1 ? citations[0]! : null);
        setAmbiguous(citations.length > 1);
        append(data.answer, citations);
      }
    } catch { append('I couldn’t reach Foxxi right now.'); }
    finally { setBusy(false); }
  }

  return <section aria-label="Course and progress chat" style={{ display: 'grid', gap: 8, marginTop: 12 }}>
    <strong>Ask about this course or your progress</strong>
    {focus && <small>Selected lesson: {focus.title}</small>}
    <div aria-live="polite">{turns.map((t, i) => <div key={i} style={{ marginBottom: 8 }}>
      <b>{t.question}</b>
      <p style={{ whiteSpace: 'pre-wrap' }}>{t.answer}</p>
      {t.citations?.map(c => {
        const href = safeCitation(c.href, base);
        const source = safeMeridianPassageHref(c.passageLinks?.meridian);
        return <React.Fragment key={c.id}>{href ? <a href={href} target="_blank" rel="noreferrer" onClick={() => { setFocus(c); setAmbiguous(false); }} style={{ marginRight: 8 }}>{c.title} ↗</a>
          : <button key={c.id} type="button" onClick={() => { setFocus(c); setAmbiguous(false); }}>{c.title}</button>}
          {source && <a href={source} target="_blank" rel="noreferrer" onClick={() => { setFocus(c); setAmbiguous(false); }} style={{ marginRight: 8 }}>Open matching Meridian passage</a>}
        </React.Fragment>;
      })}
    </div>)}</div>
    <form onSubmit={e => { e.preventDefault(); void ask(); }} style={{ display: 'flex', gap: 8 }}>
      <input aria-label="Ask a question" value={question} maxLength={1000} onChange={e => setQuestion(e.target.value)} style={{ flex: 1 }} />
      <button type="submit" disabled={busy || !question.trim()}>{busy ? 'Checking…' : 'Ask'}</button>
    </form>
  </section>;
}
