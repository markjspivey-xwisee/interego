/** Process boundary for the visual planner. Only typed tool arguments enter stdin. */
import { execFile } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Affordance } from '../../_shared/affordance-mcp/index.js';
import type { AffordanceHandler } from '../../_shared/vertical-bridge/index.js';

const nested = fileURLToPath(new URL('../src/main.py', import.meta.url));
const flat = fileURLToPath(new URL('../main.py', import.meta.url));
const entry = existsSync(nested) ? nested : flat;
const dataLimit = 16384;
const own = (x: object, k: string) => Object.prototype.hasOwnProperty.call(x, k);

export function authorized(expected: string, received?: string): boolean {
  if (!/^[A-Za-z0-9._~-]{32,256}$/.test(expected) || !received) return false;
  const a = Buffer.from('Bearer ' + expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requestFor(a: Affordance, args: Record<string, unknown>): string {
  if (!args || Array.isArray(args) || typeof args !== 'object') throw new Error('Expected an argument object');
  const allowed = new Set(a.inputs.map(i => i.name));
  if (Object.keys(args).some(k => !allowed.has(k))) throw new Error('Unknown argument');
  const values: Record<string, unknown> = {};
  for (const field of a.inputs) {
    const key = field.name;
    if (!own(args, key)) {
      if (field.required) throw new Error('Missing ' + key);
      continue;
    }
    const value = args[key];
    if (field.type === 'integer') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) ||
          value < (field.minimum ?? -Infinity) || value > (field.maximum ?? Infinity)) {
        throw new Error('Invalid integer for ' + key);
      }
    } else if (field.type !== 'string' || typeof value !== 'string' || value.length > dataLimit ||
               !value.trim() || (field.enum && !field.enum.includes(value))) {
      throw new Error('Invalid value for ' + key);
    } else if (key === 'id' && !/^[0-9a-f]{32}$/.test(value)) {
      throw new Error('Invalid episode ID');
    } else if (key === 'goal' && [...value.trim()].length > 400) {
      throw new Error('Goal exceeds 400 characters');
    }
    values[key] = value;
  }
  const raw = JSON.stringify({ tool: a.toolName, arguments: values }) + '\n';
  if (Buffer.byteLength(raw) > dataLimit) throw new Error('Visual request exceeds 16 KiB');
  return raw;
}

export function unpack(raw: string): unknown {
  let response: unknown;
  try { response = JSON.parse(raw); } catch { throw new Error('Malformed planner response'); }
  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    throw new Error('Malformed planner response');
  }
  if (own(response, 'error')) throw new Error('Visual planner declined the request');
  if (!own(response, 'result')) throw new Error('Missing planner result');
  return (response as { result: unknown }).result;
}

/** Pass only Python runtime settings and this profile's explicit relay option. */
export function workerEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const names = [
    'PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'WINDIR',
    'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'LD_LIBRARY_PATH', 'DYLD_LIBRARY_PATH',
    'VIRTUAL_ENV', 'VISUAL_STATE_DIR',
  ];
  if (source.VISUAL_RELAY_MODE === 'direct') {
    names.push('VISUAL_RELAY_MODE', 'INTEREGO_BEARER', 'SSL_CERT_FILE', 'SSL_CERT_DIR');
  }
  const env: NodeJS.ProcessEnv = {};
  for (const name of names) {
    const value = source[name];
    if (value !== undefined) env[name] = value;
  }
  return env;
}

function runPython(raw: string): Promise<unknown> {
  const python = process.env.VISUAL_PYTHON || 'python';
  const env = workerEnvironment(process.env);
  return new Promise((resolve, reject) => {
    // Neither command names nor flags are built from any received text.
    const child = execFile(python, ['-B', '-X', 'utf8', entry, 'invoke'], {
      cwd: dirname(entry), env, shell: false, windowsHide: true,
      encoding: 'utf8', timeout: 120_000, maxBuffer: 8 * 1024 * 1024,
    }, (error, stdout) => {
      // Avoid returning private stderr, local paths or raw process details.
      if (error) {
        reject(new Error(error.killed ? 'Visual worker exceeded a limit' : 'Visual worker failed'));
        return;
      }
      try { resolve(unpack(stdout)); } catch (e) { reject(e); }
    });
    // The completion callback owns error reporting, including an early exit.
    child.stdin?.on('error', () => {});
    child.stdin?.end(raw, 'utf8');
  });
}

export function plannerHandlers(
  declarations: readonly Affordance[],
  worker: (raw: string) => Promise<unknown> = runPython,
): Record<string, AffordanceHandler> {
  let busy = false;
  const handlers: Record<string, AffordanceHandler> = Object.create(null);
  for (const a of declarations) {
    handlers[a.toolName] = async args => {
      const raw = requestFor(a, args);
      if (busy) throw new Error('Visual worker busy. Retry after the current request.');
      busy = true;
      try { return await worker(raw); } finally { busy = false; }
    };
  }
  return handlers;
}
