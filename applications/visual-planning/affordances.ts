/** The visual-planning vertical's shared Hydra and MCP declarations. */
import type { IRI } from '@interego/core';
import type { Affordance } from '../_shared/affordance-mcp/index.js';

export const vpOntology = 'https://markjspivey-xwisee.github.io/interego/applications/visual-planning/vp';
export const vpGraph = 'urn:graph:interego:visual-planning:v1';
export const vpAffordances: readonly Affordance[] = [
  {
    action: 'urn:iep:action:vp:run' as IRI,
    toolName: 'visual_run',
    title: 'Run visual planning',
    description: 'Plan a bounded simulated trajectory or track the target in a built-in sequence. Report measured outcomes separately from predictions. This tool cannot act on physical devices.',
    method: 'POST',
    targetTemplate: '{base}/vp/run',
    mediaType: 'application/json',
    returns: (vpOntology + '#Episode') as IRI,
    inputs: [
      { name: 'goal', type: 'string', required: true, description: 'Plain-language goal for the visual task, up to 400 characters.' },
      { name: 'kind', type: 'string', required: false, enum: ['auto', 'plan', 'track'], description: 'Choose the simulator, tracking demonstration or automatic routing.' },
      { name: 'variant', type: 'string', required: false, enum: ['base', 'shape', 'clutter', 'twin', 'mirror', 'ambiguous'], description: 'Simulated environment for the planning task.' },
      { name: 'seed', type: 'integer', required: false, minimum: 0, maximum: 2147483647, description: 'Reproducible scene seed.' },
      { name: 'horizon', type: 'integer', required: false, minimum: 1, maximum: 6, description: 'Planning horizon in moves.' },
      { name: 'probe_budget', type: 'integer', required: false, minimum: 0, maximum: 4, description: 'Maximum extra diagnostic commands.' },
    ],
    outputs: {
      description: 'Check the episode verification flag before reporting that the private record was committed.',
      properties: {
        episode: { type: 'object', description: 'Episode ID, measured outcomes and a bounded decision trace.' },
        memory: { type: 'object', description: 'Private checkpoint status and pending updates.' },
      },
    },
    annotations: { title: 'Run visual planning', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    action: 'urn:iep:action:vp:status' as IRI,
    toolName: 'visual_status',
    title: 'Check visual planner',
    description: 'Inspect the current planner status before starting or resuming an episode.',
    method: 'POST',
    targetTemplate: '{base}/vp/status',
    mediaType: 'application/json',
    inputs: [],
    outputs: {
      description: 'Runtime status and recent visual episodes.',
      properties: {
        memory: { type: 'object', description: 'Private checkpoint status and pending updates.' },
        recent: { type: 'array', items: { type: 'object' }, description: 'Recent episode summaries.' },
      },
    },
    annotations: { title: 'Check visual planner', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    action: 'urn:iep:action:vp:feedback' as IRI,
    toolName: 'visual_feedback',
    title: 'Record episode feedback',
    description: 'Record an explicit user rating for a completed visual episode. Never infer a rating from silence or a successful tool call.',
    method: 'POST',
    targetTemplate: '{base}/vp/feedback',
    mediaType: 'application/json',
    inputs: [
      { name: 'id', required: true, type: 'string', description: 'Existing episode ID returned by the planner, 32 lowercase hexadecimal characters.' },
      { name: 'rating', required: true, type: 'string', enum: ['useful', 'incorrect'], description: 'The user’s stated rating.' },
    ],
    outputs: { description: 'The result of recording feedback for the specified episode.' },
    annotations: { title: 'Record episode feedback', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
];
