/**
 * Every workflow job that checks the repository out holds `contents: read`, and so does every job
 * that calls a workflow that does.
 *
 * The repository became private in December 2026. `permissions: {}` had been enough for a checkout
 * while it was public; after, GitHub answered "repository not found", and all thirteen Railway
 * deploy jobs failed on every merge with production left on an older build. A called workflow
 * cannot hold more than its caller grants, so the caller is read too.
 *
 * No YAML dependency, for the reason tests/workflow-header-matches-triggers.test.ts gives: this
 * reads top-level keys, two-space job names and four-space job keys, and nothing cleverer.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOW_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), '.github', 'workflows');
const files = readdirSync(WORKFLOW_DIR).filter((f) => /\.ya?ml$/.test(f)).sort();
const linesOf = (file: string): string[] => readFileSync(join(WORKFLOW_DIR, file), 'utf8').split(/\r?\n/);

/** The lines under a key at this indent, the key's own line first; undefined when it is absent. */
function block(lines: readonly string[], indent: number, key: string): string[] | undefined {
  const pad = ' '.repeat(indent);
  const start = lines.findIndex((l) => l.startsWith(`${pad}${key}:`));
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.trim() !== '' && !l.trim().startsWith('#') && l.search(/\S/) <= indent);
  return [lines[start] ?? '', ...(end < 0 ? rest : rest.slice(0, end))];
}

/** Whether a permissions block lets the token read contents. Absent: the default, which does. */
function readsContents(permissions: readonly string[] | undefined): boolean {
  if (!permissions) return true;
  const own = permissions.map((l) => l.replace(/#.*$/, '')).join('\n');
  return /permissions:\s*(read|write)-all/.test(own) || /\bcontents:\s*(read|write)\b/.test(own);
}

/** Jobs that check out, or call a local workflow with a job that does, and cannot read contents. */
function unreadable(lines: readonly string[], checksOut: (file: string) => boolean): string[] {
  const jobs = block(lines, 0, 'jobs') ?? [];
  const names = jobs.flatMap((l) => /^ {2}([\w-]+):/.exec(l)?.[1] ?? []);
  return names.filter((name) => {
    const job = block(jobs, 2, name) ?? [];
    const called = job.flatMap((l) => /^ {4}uses:\s*\.\/\.github\/workflows\/([\w.-]+)/.exec(l)?.[1] ?? [])[0];
    const needs = called ? checksOut(called) : job.some((l) => /uses:\s*actions\/checkout@/.test(l));
    return needs && !readsContents(block(job, 4, 'permissions') ?? block(lines, 0, 'permissions'));
  });
}
const checksOut = (file: string): boolean => linesOf(file).some((l) => /uses:\s*actions\/checkout@/.test(l));

describe('a workflow job that checks the repository out can read it', () => {
  it('sees the deploy path it was written for', () => {
    expect(checksOut('deploy-railway.yml')).toBe(true);
    expect(files.filter((f) => linesOf(f).some((l) => l.includes('uses: ./.github/workflows/deploy-railway.yml')))).toContain('auto-deploy.yml');
  });

  it('reports a job, and a caller, whose token reads nothing', () => {
    const steps = ['    steps:', '      - uses: actions/checkout@v6'];
    expect(unreadable(['permissions: {}', 'jobs:', '  a:', ...steps], checksOut)).toEqual(['a']);
    expect(unreadable(['permissions:', '  contents: read', 'jobs:', '  a:', '    permissions: {} # contents: read', ...steps], checksOut)).toEqual(['a']);
    expect(unreadable(['jobs:', '  a:', '    permissions: {}', '    uses: ./.github/workflows/deploy-railway.yml'], checksOut)).toEqual(['a']);
    expect(unreadable(['permissions: {}', 'jobs:', '  a:', '    permissions:', '      contents: read', ...steps], checksOut)).toEqual([]);
  });

  it.each(files)('%s', (file) => {
    expect(unreadable(linesOf(file), checksOut)).toEqual([]);
  });
});
