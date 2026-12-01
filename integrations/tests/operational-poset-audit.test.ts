import { describe, expect, it } from 'vitest';

type CountCheck = { expected: number; actual: number; passed: boolean };
type AuditResult = {
  schema: string; n: number; d: number; root: number[]; candidateRelations: number;
  nodes: number; cutIdeals: number; cutIdealHistogram: Record<string, number>;
  checks: { nodes: CountCheck; cutIdeals?: CountCheck };
  passed: boolean; limitations: string[];
};
// The dependency-free Node module is loaded using the same URL import pattern
// as other .mjs tool tests; this test's consumer contract stays explicit.
const { auditPartition } = await import(new URL(
  '../../examples/operational-ownership/poset-audit.mjs', import.meta.url).href) as {
  auditPartition(input: { root: number[]; expectedNodes: number; expectedCutIdeals?: number }): AuditResult;
};

describe('independent bounded poset partition audit', () => {
  it('counts every transitive extension and cut ideal of the 030 root', () => {
    const result = auditPartition({ root: [0, 0, 0, 7], expectedNodes: 1465,
      expectedCutIdeals: 20500 });
    expect(result.passed).toBe(true);
    expect(result.candidateRelations).toBe(16384);
    expect(result.nodes).toBe(1465);
    expect(result.cutIdeals).toBe(20500);
    expect(result.cutIdealHistogram).toEqual({ 6: 1, 7: 6, 8: 28, 9: 70,
      10: 96, 11: 165, 12: 178, 13: 144, 14: 256, 15: 101, 16: 98,
      17: 32, 18: 162, 20: 96, 24: 32 });
    expect(Object.values(result.cutIdealHistogram).reduce((a, b) => a + b, 0)).toBe(1465);
    expect(Object.entries(result.cutIdealHistogram)
      .reduce((sum, [cuts, count]) => sum + Number(cuts) * count, 0)).toBe(20500);
  });

  it('handles the distinct four-vertex chain root', () => {
    const result = auditPartition({ root: [0, 1, 3, 7], expectedNodes: 438,
      expectedCutIdeals: 6165 });
    expect(result.passed).toBe(true);
    // There is one full seven-vertex chain; its eligible ideals have sizes 2..7.
    expect(result.cutIdealHistogram[6]).toBe(1);
    expect(result.root).toEqual([0, 1, 3, 7]);
  });

  it('keeps an antichain root distinct and requires the distant edge 0<6', () => {
    const result = auditPartition({ root: [0, 0, 0, 0], expectedNodes: 5491,
      expectedCutIdeals: 80413 });
    expect(result.passed).toBe(true);
    expect(result.n).toBe(7);
    expect(result.d).toBe(5);
  });

  it('reports a mismatch while retaining actual independent counts', () => {
    const result = auditPartition({ root: [0, 0, 0, 7], expectedNodes: 1466,
      expectedCutIdeals: 20500 });
    expect(result.passed).toBe(false);
    expect(result.checks.nodes).toEqual({ expected: 1466, actual: 1465, passed: false });
    expect(result.checks.cutIdeals?.passed).toBe(true);
    const wrongCuts = auditPartition({ root: [0, 0, 0, 7], expectedNodes: 1465,
      expectedCutIdeals: 1 });
    expect(wrongCuts.passed).toBe(false);
    expect(wrongCuts.cutIdeals).toBe(20500);
  });

  it('allows an omitted cut count without treating inequalities as cut evidence', () => {
    const root = [0, 0, 0, 7];
    const before = [...root];
    const result = auditPartition({ root, expectedNodes: 1465 });
    expect(result.passed).toBe(true);
    expect(result.checks.cutIdeals).toBeUndefined();
    expect(root).toEqual(before);
    expect(result.limitations.join(' ')).toContain('No certificate inequalities');
  });

  it.each([
    [], [0, 0, 0], [0, 0, 0, 0, 0], [1, 0, 0, 0], [0, 2, 0, 0],
    [0, -1, 0, 0], [0, 0.5, 0, 0], [0, NaN, 0, 0],
    [0, 1, 2, 0], // 0<1 and 1<2 require 0<2.
  ].map(root => ({ root })))('rejects malformed or nontransitive masks: $root', ({ root }) => {
    expect(() => auditPartition({ root, expectedNodes: 0 })).toThrow();
  });

  it.each([-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid expected counts: %s', expectedNodes => {
      expect(() => auditPartition({ root: [0, 0, 0, 7], expectedNodes })).toThrow();
      expect(() => auditPartition({ root: [0, 0, 0, 7], expectedNodes: 1465,
        expectedCutIdeals: expectedNodes })).toThrow();
    });
});
