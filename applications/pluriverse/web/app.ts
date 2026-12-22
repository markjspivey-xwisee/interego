/** What the parts of the page share. Types and nothing else. */
import type { Landed, Pluriverse, Session } from '../src/engine.js';
import type { SplatRenderer } from '../splat/renderer.js';
import type { Channel, Peer } from '../src/fed.js';
import type { Act, Id, PlayRecord, SimEvent, UniverseId, V3 } from '../src/types.js';
import type { Host } from './host.js';
import type { Sound } from './sound.js';
import type { Ui } from './ui.js';

export type Surface = 'walk' | 'loom' | 'codex' | 'council';
export type Quality = 'low' | 'medium' | 'high';
export interface Pane {
  readonly el: HTMLElement; show(): void; hide(): void;
  /** Something in the history changed. */
  refresh(): void;
  /** Called once a frame while shown. main.ts owns the only requestAnimationFrame loop. */
  frame?(now: number): void;
}
/** How one comes into a place. `at` is where you stood; if the ground there is not open you are put at the nearest open cell. `run`: a run that was not kept, replayed first so that it goes on. `fresh`: from the beginning; otherwise from where the last run in that universe and place left everyone (Session.onward). */
export interface Arrival { readonly as?: Id; readonly at?: V3; readonly through?: Id; readonly year?: number; readonly fresh?: boolean; readonly run?: PlayRecord }
/** Built by main.ts, which delegates inspect, dispute, openRift and keep to the walk pane. */
export interface App {
  readonly plv: Pluriverse;
  readonly ui: Ui;
  readonly host: Host;
  readonly sound: Sound;
  /** One canvas and one renderer for the page. The visible pane owns its cloud; a pane sets its cloud again in show(). */
  readonly renderer: SplatRenderer;
  /** Where you are. */
  readonly u: UniverseId;
  readonly place: Id;
  readonly session: Session | null;
  readonly quality: Quality;
  readonly surface: Surface;
  go(s: Surface): void;
  /** Shows a surface's button in the bar for good: they appear as they come to mean something. */
  reveal(s: Surface): void;
  /**
   * Crosses into a universe; keeps the current run first. `at` is where you stood: the far side is drawn in the same coordinates, and if the ground there is not
   * open you are put at the nearest open cell.
   */
  enter(u: UniverseId, place?: Id, o?: { readonly as?: Id; readonly at?: V3; readonly through?: Id; readonly year?: number; readonly fresh?: boolean }): Promise<void>;
  /** Turns the page to a universe without walking in it, and opens the Codex: at an entry there, or at its first page. Keeps the current run first. Works for a universe with nowhere to stand. */
  read(u: UniverseId, id?: Id): void;
  /** Live company: one peer for each channel this page has joined. */
  readonly company: readonly { readonly name: string; readonly peer: Peer }[];
  join(name: string, channel: Channel): Peer;
  /** The sheet about your key: save it, or use one you saved. */
  openKey(): void;
  /** Opens the card for an entity: what it is, how settled, why it is here, what can be done. */
  inspect(id: Id): void;
  /** Opens the card for a paradox and the ways to settle it. */
  dispute(paradoxId: string): void;
  /** Runs one act of the engine, asking for what it expects first, and tells how it went. The one place acts are carried out. */
  act(a: Act): Promise<void>;
  /**
   * Call it with whatever say, put, add, settle, converge or their like returned: the page moves to where that landed, says so when a branch was begun for you,
   * and stands in the place again as it now is. `said` is the news when nothing was forked.
   */
  land(r: Landed, said?: string): void;
  /** Keeps what has happened in the current run. Synchronous. Returns the universe it landed in, app.u when nothing had changed; the page is already standing in it, at the same spot. */
  keep(note?: string): UniverseId;
  /** Shows a rift beside you leading to a universe. */
  openRift(to: UniverseId): void;
  onEvents(fn: (e: readonly SimEvent[]) => void): () => void;
}
