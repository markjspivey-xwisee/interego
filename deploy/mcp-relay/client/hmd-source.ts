/**
 * The Markdown and the HMD source of a document that came with neither.
 *
 * An app may answer an act with a page alone: prose, grids and controls. Its source is left out on
 * purpose, since the answer is also read by the model, turn after turn, and the source nearly
 * doubles it. The viewer holds everything the source says, so it writes it here, with the
 * substrate's own renderer. What it is given is untrusted: every label and address that is set
 * down raw is put on one line first, so that none can open a control block of its own.
 */
import { renderHypermediaMarkdown, type HypermediaControl } from '../../../packages/core/src/kernel/hypermedia-markdown.js';
import type { ShapeField } from '../../../packages/core/src/kernel/types.js';

interface Control {
  readonly id?: unknown; readonly action?: unknown; readonly method?: unknown; readonly label?: unknown;
  readonly whenToUse?: unknown; readonly requires?: unknown; readonly fields?: unknown; readonly payload?: unknown;
}
/** A grid as the viewer's own `gridRepresentations` returns it: bounded, with its controls resolved. */
interface Grid {
  readonly label: string; readonly columns: number;
  readonly cells: readonly { readonly label: string; readonly emphasis?: boolean; readonly control?: { readonly id: string } | null }[];
}
interface Page {
  readonly descriptorUrl: string; readonly title?: unknown; readonly body?: unknown; readonly markdownBody?: unknown;
  readonly controls?: unknown; readonly links?: unknown;
}

const SEE_ALSO = 'http://www.w3.org/2000/01/rdf-schema#seeAlso';
const words = (v: unknown): string => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim();
const text = (v: unknown): string => words(v).replace(/[\\`*_{}[\]<>|]/g, '\\$&');
const isIri = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9+.-]*:[^\s"()<>]+$/i.test(v);
const list = <T>(v: unknown): readonly T[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') as T[] : []);

function table(grid: Grid): string {
  const row = (cells: readonly string[]): string => '| ' + cells.join(' | ') + ' |';
  const across = Array.from({ length: grid.columns }, (_, i) => i), rows = [row(across.map(() => '')), row(across.map(() => '---'))];
  for (let at = 0; at < grid.cells.length; at += grid.columns) {
    rows.push(row(across.map(i => {
      const cell = grid.cells[at + i], label = text(cell?.label);
      return label && cell?.emphasis ? `**${label}**` : label;
    })));
  }
  return rows.join('\n');
}

/** The Markdown the app wrote itself, which is never added to. */
const own = (page: Page): string => (typeof page.markdownBody === 'string' ? page.markdownBody : '');

/** What the page shows above its other controls: each grid as a table, then the prose. */
function shown(page: Page, grids: readonly Grid[]): string {
  if (own(page)) return own(page);
  return [...grids.flatMap(g => [`**${text(g.label)}**`, table(g)]), typeof page.body === 'string' ? page.body.trim() : ''].filter(Boolean).join('\n\n');
}

/** The whole page as Markdown, in the order the page shows it. Empty when there is nothing on it. */
export function markdown(page: Page, grids: readonly Grid[]): string {
  if (own(page)) return own(page);
  const inGrid = new Set(grids.flatMap(g => g.cells.flatMap(c => (c.control ? [c.control.id] : []))));
  const others = list<Control>(page.controls).filter(c => !(typeof c.id === 'string' && inGrid.has(c.id)))
    .map(c => [text(c.label) || text(c.action), text(c.whenToUse)].filter(Boolean).join(': ')).filter(Boolean).map(l => '- ' + l);
  return [shown(page, grids), others.join('\n')].filter(Boolean).join('\n\n');
}

/** A control with a fixed payload always sends the same values, so they are its fields' defaults. */
function fieldsOf(c: Control): readonly ShapeField[] {
  if (!c.payload || typeof c.payload !== 'object' || Array.isArray(c.payload)) return list<ShapeField>(c.fields);
  return Object.entries(c.payload).map(([key, value]) => ({
    path: key, name: key, minCount: 1, maxCount: 1,
    defaultValue: typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : JSON.stringify(value),
  }));
}

/** The page as a HyperMarkdown document. Throws where the renderer refuses what the page holds. */
export function source(page: Page, grids: readonly Grid[]): string {
  const controls = list<Control>(page.controls).filter(c => isIri(c.action)).map((c): HypermediaControl => ({
    action: c.action as string,
    ...(typeof c.id === 'string' && /^[\w.-]{1,256}$/.test(c.id) ? { id: c.id } : {}),
    ...(typeof c.method === 'string' ? { method: c.method } : {}),
    whenToUse: [words(c.label), words(c.whenToUse)].filter(Boolean).join('. '),
    requires: Array.isArray(c.requires) ? c.requires.filter(isIri) : [],
    fields: fieldsOf(c),
  }));
  const links = list<{ label?: unknown; href?: unknown; rel?: unknown }>(page.links).filter(l => isIri(l.href))
    .map(l => ({ label: text(l.label) || String(l.href), href: l.href as string, rel: isIri(l.rel) ? l.rel : SEE_ALSO }));
  return renderHypermediaMarkdown({
    id: page.descriptorUrl.split('#')[0]!, descriptorUrl: page.descriptorUrl, type: 'urn:interego:application-view:Projection',
    ...(words(page.title) ? { title: words(page.title) } : {}), body: shown(page, grids), controls, links,
  });
}
