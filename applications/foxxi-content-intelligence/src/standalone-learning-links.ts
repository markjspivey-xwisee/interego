import { randomUUID } from 'node:crypto';

export type Outcome = { completed: boolean; passed: boolean; score: number };
type Revision = { courseId: string; version: number };
type Link = { id: string; tenant: string; owner: string; active: Revision; revoked: boolean };
type Attempt = { id: string; linkId: string; revision: Revision; outcome?: Outcome };
export type LearningLinkSnapshot = { links: Record<string, Link>; attempts: Record<string, Attempt>; authorNonces?: Record<string, number> };
/** The production adapter must commit atomically and retry conflicts with a fresh snapshot. */
export interface LearningLinkStore {
  transact<T>(update: (draft: LearningLinkSnapshot) => T): Promise<T>;
}
type Scope = { tenant: string; owner: string };
export class LinkUnavailable extends Error {}
export class StandaloneLearningLinks {
  constructor(private readonly store: LearningLinkStore,
    private readonly mayPublish: (scope: Scope, courseId: string) => Promise<boolean>) {}
  async create(scope: Scope, courseId: string) {
    if (!await this.mayPublish(scope, courseId)) throw new LinkUnavailable();
    return this.store.transact(state => {
      const id = randomUUID();
      state.links[id] = { ...scope, id, revoked: false, active: { courseId, version: 1 } };
      return id;
    });
  }
  async replace(scope: Scope, id: string, courseId: string, expectedVersion: number) {
    if (!await this.mayPublish(scope, courseId)) throw new LinkUnavailable();
    return this.store.transact(state => {
      const link = this.owned(state, scope, id);
      if (link.revoked || link.active.version !== expectedVersion) throw new LinkUnavailable();
      link.active = { courseId, version: expectedVersion + 1 };
      return { ...link.active };
    });
  }
  revoke(scope: Scope, id: string) {
    return this.store.transact(state => { this.owned(state, scope, id).revoked = true; });
  }
  /** Only call on explicit launch, not HTTP GET, preview, or scanner traffic. */
  launch(id: string) {
    return this.store.transact(state => {
      const link = Object.hasOwn(state.links, id) ? state.links[id] : undefined;
      if (!link || link.revoked) throw new LinkUnavailable();
      const attempt: Attempt = { id: randomUUID(), linkId: id, revision: { ...link.active } };
      state.attempts[attempt.id] = attempt;
      return { registration: attempt.id, ...attempt.revision };
    });
  }
  /** Internal engine callback only. Do not expose a client-writable score endpoint. */
  async recordEngineOutcome(registration: string, outcome: Outcome, expectedRevision?: Revision) {
    if (typeof outcome.completed !== 'boolean' || typeof outcome.passed !== 'boolean' ||
        !Number.isFinite(outcome.score) || outcome.score < 0 || outcome.score > 1) {
      throw new TypeError('Invalid engine outcome');
    }
    return this.store.transact(state => {
      const attempt = Object.hasOwn(state.attempts, registration) ? state.attempts[registration] : undefined;
      if (!attempt || (expectedRevision && (attempt.revision.courseId !== expectedRevision.courseId || attempt.revision.version !== expectedRevision.version))) throw new LinkUnavailable();
      if (attempt.outcome) return false;
      attempt.outcome = { completed: outcome.completed, passed: outcome.passed, score: outcome.score };
      return true;
    });
  }
  list(scope: Scope, after?: string) {
    return this.store.transact(state => {
      const mine = Object.values(state.links).filter(link =>
        link.tenant === scope.tenant && link.owner === scope.owner && (!after || link.id > after));
      mine.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      const page = mine.slice(0, 25);
      return {
        links: page.map(link => ({ linkId: link.id, version: link.active.version, revoked: link.revoked })),
        next: mine.length > page.length ? page.at(-1)!.id : null,
      };
    });
  }
  report(scope: Scope, id: string) {
    return this.store.transact(state => {
      this.owned(state, scope, id);
      return Object.values(state.attempts).filter(a => a.linkId === id)
        .map(a => ({ registration: a.id, ...a.revision, outcome: a.outcome ? { ...a.outcome } : null }));
    });
  }
  private owned(state: LearningLinkSnapshot, scope: Scope, id: string): Link {
    const link = Object.hasOwn(state.links, id) ? state.links[id] : undefined;
    if (!link || link.owner !== scope.owner || link.tenant !== scope.tenant) throw new LinkUnavailable();
    return link;
  }
}
