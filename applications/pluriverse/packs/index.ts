/** The worlds that ship with the engine, the opening one first. The only file that knows their names. */
import type { Pack } from '../src/types.js';
import vouchsafe from './vouchsafe.json' with { type: 'json' };
import latterlight from './latterlight.json' with { type: 'json' };
import ashenmere from './ashenmere.json' with { type: 'json' };

export interface PackEntry { readonly id: string; readonly title: string; load(): Promise<Pack> | Pack }
/** A JSON import is typed by its contents, too widely for a union of ops; checkPack is what says that it is a Pack. */
const entry = (json: { readonly id: string; readonly title: string }): PackEntry => ({ id: json.id, title: json.title, load: () => json as unknown as Pack });

export const PACKS: readonly PackEntry[] = [entry(vouchsafe), entry(latterlight), entry(ashenmere)];
