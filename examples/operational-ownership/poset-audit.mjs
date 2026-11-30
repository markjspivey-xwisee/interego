/**
 * Independent, bounded coverage audit for a four-vertex root in the n=7,
 * d=5 majority-order search. No retrieved program or certificate is executed.
 *
 * A predecessor mask contains every strict predecessor, not just cover edges.
 * The audit enumerates forward relations directly and rejects nontransitive
 * relations; it does not reuse the research generator's ideal-growth algorithm.
 */

const N = 7;
const D = 5;
const ROOT_LENGTH = 4;

function expectedCount(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a nonnegative safe integer`);
  }
}

function transitive(predecessors) {
  for (let j = 0; j < predecessors.length; j++) {
    for (let i = 0; i < j; i++) {
      if ((predecessors[j] & (1 << i)) !== 0 &&
          (predecessors[j] & predecessors[i]) !== predecessors[i]) return false;
    }
  }
  return true;
}

/**
 * @param {{root: number[], expectedNodes: number, expectedCutIdeals?: number}} input
 * @returns {{schema: string, n: number, d: number, root: number[],
 * candidateRelations: number, nodes: number, cutIdeals: number,
 * cutIdealHistogram: Record<string, number>,
 * checks: {nodes: {expected: number, actual: number, passed: boolean},
 * cutIdeals?: {expected: number, actual: number, passed: boolean}},
 * passed: boolean, limitations: string[]}}
 */
export function auditPartition(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('audit input must be an object');
  }
  const { root, expectedNodes, expectedCutIdeals } = input;
  if (!Array.isArray(root) || root.length !== ROOT_LENGTH) {
    throw new TypeError('root must contain exactly four predecessor masks');
  }
  for (let j = 0; j < ROOT_LENGTH; j++) {
    if (!Number.isInteger(root[j]) || root[j] < 0 || root[j] >= (1 << j)) {
      throw new RangeError(`root[${j}] must contain only earlier vertices`);
    }
  }
  if (!transitive(root)) throw new RangeError('root must be a transitive strict order');
  expectedCount(expectedNodes, 'expectedNodes');
  if (expectedCutIdeals !== undefined) expectedCount(expectedCutIdeals, 'expectedCutIdeals');

  // All relations within the root are fixed. Relations to later vertices are
  // independently chosen, except that j-i>d is mandatory. There are 14 free
  // bits, hence exactly 16,384 candidate relations regardless of root.
  const freeEdges = [];
  const predecessors = [...root, 0, 0, 0];
  for (let j = ROOT_LENGTH; j < N; j++) {
    for (let i = 0; i < j; i++) {
      if (j - i > D) predecessors[j] |= 1 << i;
      else freeEdges.push([i, j]);
    }
  }
  const mandatoryPredecessors = [...predecessors];
  const candidateRelations = 2 ** freeEdges.length;
  const requiredCutVertices = (1 << (N - D)) - 1; // vertices 0 and 1
  const cutIdealHistogram = {};
  let nodes = 0;
  let cutIdeals = 0;

  for (let assignment = 0; assignment < candidateRelations; assignment++) {
    for (let j = ROOT_LENGTH; j < N; j++) predecessors[j] = mandatoryPredecessors[j];
    for (let bit = 0; bit < freeEdges.length; bit++) {
      if ((assignment & (1 << bit)) !== 0) {
        const [i, j] = freeEdges[bit];
        predecessors[j] |= 1 << i;
      }
    }
    if (!transitive(predecessors)) continue;
    nodes++;

    let idealCount = 0;
    for (let subset = 0; subset < (1 << N); subset++) {
      if ((subset & requiredCutVertices) !== requiredCutVertices) continue;
      let ideal = true;
      for (let j = 0; j < N; j++) {
        if ((subset & (1 << j)) !== 0 &&
            (subset & predecessors[j]) !== predecessors[j]) {
          ideal = false;
          break;
        }
      }
      if (ideal) idealCount++;
    }
    cutIdeals += idealCount;
    cutIdealHistogram[idealCount] = (cutIdealHistogram[idealCount] ?? 0) + 1;
  }

  const checks = {
    nodes: { expected: expectedNodes, actual: nodes, passed: nodes === expectedNodes },
    ...(expectedCutIdeals === undefined ? {} : {
      cutIdeals: { expected: expectedCutIdeals, actual: cutIdeals,
        passed: cutIdeals === expectedCutIdeals },
    }),
  };
  return {
    schema: 'interego-poset-partition-audit/v1', n: N, d: D, root: [...root],
    candidateRelations, nodes, cutIdeals, cutIdealHistogram, checks,
    passed: Object.values(checks).every(check => check.passed),
    limitations: [
      'Enumeration and cut-ideal coverage only for this exact root at n=7, d=5.',
      'No certificate inequalities, minimum-counterexample exclusions, or general theorem are verified.',
      'No novelty, submission eligibility, official acceptance, credit, or causal improvement is established.',
    ],
  };
}
