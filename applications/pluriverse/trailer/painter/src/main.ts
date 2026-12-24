import { LoomStage } from './loom.js';
import { Stage } from './stage.js';
import type { Options, Rig, Shot } from './stage.js';
/** Opens a shot, ready to be asked for frames. */
export const film = (shot: Shot, o: Options): Promise<Rig> => (shot.loom ? LoomStage.open(shot, o) : Stage.open(shot, o));
export { Stage, LoomStage };
