/** What the parts of the page share. Types and nothing else. */
import type { Landed, Pluriverse, Session, Tried } from '../src/engine.js';
import type { SplatRenderer } from '../splat/renderer.js';
import type { Channel, Peer } from '../src/fed.js';
import type { Scans } from '../src/scans.js';
import type { Together, Walk } from '../src/together.js';
import type { Act, Hex, Id, PlayRecord, Pubkey, SimEvent, UniverseId, V3 } from '../src/types.js';
import type { Host } from './host.js';
import type { Sound } from './sound.js';
import type { Drafts, Ui } from './ui.js';

export type Surface = 'walk' | 'loom' | 'codex' | 'council';
export type Quality = 'low' | 'medium' | 'high';
export interface Pane {
  readonly el: HTMLElement; show(): void; hide(): void;
  /** Something in the history changed. */
  refresh(): void;
  /** Called once a frame while shown. main.ts owns the only requestAnimationFrame loop. */
  frame?(now: number): void;
}
/** How one comes into a place. `at` is where you stood; if the ground there is not open you are put at the nearest open cell. `run`: a run that was not kept, replayed first so that it goes on. `along`: a walk that others are in, which is taken as it stands. `fresh`: from the beginning; otherwise from where the last run in that universe and place left everyone (Session.onward). `trying`: only to see how it goes, and nothing of it is kept. `tried`: that trial as the engine began it, which app.enter fills in. `turning`: the world has turned under one's feet, and is on the screen already. */
export interface Arrival { readonly as?: Id; readonly at?: V3; readonly through?: Id; readonly year?: number; readonly fresh?: boolean; readonly trying?: boolean; readonly tried?: Tried; readonly turning?: boolean; /** One has crossed on the spot, and is told there what is not the same. */ readonly beside?: boolean; readonly run?: PlayRecord; readonly along?: Walk }
/** A channel this page has joined, with both that run over it: one that gives and is given universes, and one by which people walk together. */
export interface Road { /** Where it was joined, when that is a relay somebody named. */ readonly at?: string; readonly name: string; readonly channel: Channel; readonly peer: Peer; readonly together: Together }
/** What somebody else kept of a walk you were in, in a universe of theirs, and which where you are does not hold yet. */
export interface Part { readonly commit: Hex; readonly u: UniverseId; readonly by: Pubkey; readonly name: string }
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
  enter(u: UniverseId, place?: Id, o?: { readonly as?: Id; readonly at?: V3; readonly through?: Id; readonly year?: number; readonly fresh?: boolean; readonly trying?: boolean; readonly turning?: boolean; readonly beside?: boolean }): Promise<void>;
  /** Whether something has never been told on this device, by a name of your own choosing; asked so, it has been from then on, unless you only want to know. */
  first(what: string, onlyAsk?: boolean): boolean;
  /** Walks the world you are in again from the beginning, as it was written: at `place`, or where you are. */
  anew(place?: Id): Promise<void>;
  /** Turns the page to a universe without walking in it, and opens the Codex: at an entry there, or at its first page. Keeps the current run first. Works for a universe with nowhere to stand. */
  read(u: UniverseId, id?: Id): void;
  /** Files of splats that things are drawn from: which are here, and the asking for those that are not. */
  readonly scans: Scans;
  /** Opens a scan that is on this device and gives it to the painters, or sends for it if it is not here. onScan tells when. Safe to repeat. Settles once the painters have it, or once it is known that it is not here. */
  hang(hash: Hex): Promise<void>;
  /** Called when more is known of a scan: `hung` when the painters have just been given it, so that whatever waits for it can be painted again. */
  onScan(fn: (hash: Hex, hung: boolean) => void): () => void;
  /** Live company: one for each channel this page has joined. */
  readonly company: readonly Road[];
  join(name: string, channel: Channel, at?: string): Peer;
  /** The relay that was joined last here, by its address, or null. */
  readonly relayed: string | null;
  /** Opens the sheet with a link to send to somebody who is somewhere else, or to make one. */
  meet(r?: Road): void;
  /** Goes to a relay, or into the room of a link, and gives the road there. Where one is on it already it is that one. `off`: whether nobody waits for it any more; then it is null. */
  reach(at: string, off?: () => boolean): Promise<Road | null>;
  /** Stops listening to a channel, and closes it. */
  quit(r: Road): void;
  /** The walk you are in with others, for as long as anybody else is in step. Nothing may take you out of it without your word: ask goAlone first. */
  readonly along: Walk | null;
  /** Says you will come to whoever asks. They set out as soon as everything has come over, and the page goes there by itself. */
  come(r: Road, ask: string): Promise<void>;
  /** Asks what others are to call you, unless you have said so already; `again`: asks all the same, to change it. False when that is closed without an answer. */
  callMe(again?: boolean): Promise<boolean>;
  /** Whether you have said what you are called. */
  readonly named: boolean;
  /** Whether you may go off. True at once when nobody walks with you; otherwise you are asked, and when you say so you part from them and your part is kept. */
  goAlone(what: string): Promise<boolean>;
  /** What others kept of walks you were in, and which is not in the universe you are in yet. */
  parts(): readonly Part[];
  /** Whom you walked with in what you kept of this universe, if they cannot have it yet. Null when there is nothing to give. */
  owing(): readonly string[] | null;
  /** Gives a universe to everybody on a channel with you, once the reader has been told who that is and what in it looks like a secret, and has said yes. */
  give(u: UniverseId): Promise<void>;
  /** Hands a text over as a file and tells `said`. Where that cannot be done, or nobody can know whether it was, the text is laid open to be copied, and nothing is claimed. `what`: what it is, in a word or two. */
  file(name: string, text: string, o: { readonly what: string; readonly said: string; readonly note?: string }): Promise<void>;
  /** Copies a text and tells `said`; and lays it open where the page may not reach the clipboard. */
  copy(text: string, o: { readonly what: string; readonly said: string }): Promise<void>;
  /** What is only half made, by a name of your own choosing. It outlives the page, on this device. Take it away once it is made. */
  readonly halves: Drafts;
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
