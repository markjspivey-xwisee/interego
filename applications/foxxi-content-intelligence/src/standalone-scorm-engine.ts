import { randomBytes } from 'node:crypto';
import type { Outcome } from './standalone-learning-links.js';

type Launch = { registration: string; courseId: string; version: number };
type Step<View> = { ok: false; status: number; error: string } |
  { ok: true; done: false; sco: View } | ({ ok: true; done: true } & Outcome);
type Attempt<Play> = {
  readonly launch: Launch;
  readonly play: Play;
  readonly expires: number;
  busy: boolean;
  ended?: Outcome;
  persisted?: boolean;
};

/** Use the bridge's real dispatchEngine contract. No HTTP endpoint is mounted here. */
export function standaloneScormEngine<Play, Course, View>(deps: {
  openPinned(id: string): Promise<Course | null>;
  engine: {
    start(course: Course, attempt: string): { ok: true; play: Play } | { ok: false };
    current?(play: Play): { sco: View; questions: readonly unknown[] } | null;
    advance(play: Play, answers: unknown): Promise<Step<View>>;
  };
  recordBoundOutcome(launch: Launch, outcome: Outcome): Promise<unknown>;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const active = new Map<string, Attempt<Play>>();
  const ttl = 60 * 60_000;
  const limit = 1000;
  return {
    async startEngine(launch: Launch) {
      const course = await deps.openPinned(launch.courseId);
      if (!course) throw new Error('Pinned course unavailable');
      for (const [id, play] of active) if (play.expires <= now() && !play.busy) active.delete(id);
      if (active.size >= limit) throw new Error('Engine capacity reached');
      const id = randomBytes(24).toString('base64url');
      const started = deps.engine.start(course, 'learning-link:' + launch.registration);
      if (!started.ok) throw new Error('SCORM start refused');
      active.set(id, { launch: Object.freeze({ ...launch }), play: started.play, busy: false, expires: now() + ttl });
      return { playPath: '/learning-play/' + id };
    },
    current(opaquePlayId: string) {
      const attempt = active.get(opaquePlayId);
      return attempt && !attempt.ended && attempt.expires > now() ? deps.engine.current?.(attempt.play) ?? null : null;
    },
    async submit(opaquePlayId: string, answers: unknown): Promise<Step<View>> {
      const attempt = active.get(opaquePlayId);
      if (!attempt || attempt.expires <= now()) return { ok: false, status: 404, error: 'Attempt unavailable' };
      if (attempt.busy) return { ok: false, status: 409, error: 'Attempt busy' };
      attempt.busy = true;
      try {
        if (!attempt.ended) {
          const step = await deps.engine.advance(attempt.play, answers);
          if (!step.ok || !step.done) return step;
          attempt.ended = { completed: step.completed, passed: step.passed, score: step.score };
        }
        if (!attempt.persisted) {
          // Retry a failed write without grading twice or accepting a client-supplied outcome.
          await deps.recordBoundOutcome(attempt.launch, attempt.ended);
          attempt.persisted = true;
        }
        return { ok: true, done: true, ...attempt.ended };
      } finally { attempt.busy = false; }
    },
  };
}
