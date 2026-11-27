// SPDX-License-Identifier: EPL-2.0
//
// Saving from `npm run dev`: a Vite plugin (serve only, so a built Studio has
// none of it) that writes a model file Studio sends into the repo. It writes
// only to a `.mscape.json` file that is already there, below `models/mscape`,
// and only content that parses as JSON and, with the other files of its
// suite's folder as its bases, resolves as a model.
import {
  lstat,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import { SAVE_ENDPOINT } from './src/drafts/endpoint';

/** Where a refused save went wrong, with the status to answer. */
export class SaveRefused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const SEGMENT = '[A-Za-z0-9_][A-Za-z0-9_.-]*';
const MODEL_FILE = new RegExp(`^models/mscape/(?:${SEGMENT}/)+${SEGMENT}\\.mscape\\.json$`);
const MAX_BYTES = 8 * 1024 * 1024;

/** The resolver of `@metascape/spec`, given so that this file loads before the workspace does. */
export type ResolveModel = (source: unknown, options: { bases: readonly unknown[] }) => unknown;

const isInside = (folder: string, file: string): boolean => {
  const path = relative(folder, file);
  return path !== '' && !path.startsWith('..') && !path.includes(`..${sep}`);
};

/** The files of a kind below a folder, depth first. */
async function walk(folder: string, ends: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(path, ends)));
    else if (entry.isFile() && entry.name.endsWith(ends)) found.push(path);
  }
  return found;
}

/** The folder of the suite a file belongs to: the nearest above it with a suite file, below `models/mscape`. */
async function suiteFolder(mscape: string, file: string): Promise<string | undefined> {
  for (let folder = dirname(file); isInside(mscape, folder); folder = dirname(folder)) {
    const names = await readdir(folder);
    if (names.some((name) => name.endsWith('.suite.json'))) return folder;
  }
  return undefined;
}

/**
 * Checks a file to save and gives where to write it, or throws {@link SaveRefused}.
 * Nothing is written.
 */
export async function checkSave(
  root: string,
  path: unknown,
  text: unknown,
  resolveModel: ResolveModel,
): Promise<string> {
  if (typeof path !== 'string' || !MODEL_FILE.test(path))
    throw new SaveRefused(400, 'Only a .mscape.json file of models/mscape is saved');
  if (typeof text !== 'string') throw new SaveRefused(400, 'The file’s text is missing');
  if (text.length > MAX_BYTES) throw new SaveRefused(413, 'The file is too large');
  const mscape = await realpath(resolve(root, 'models/mscape')).catch(() => undefined);
  if (!mscape) throw new SaveRefused(404, 'There is no models/mscape folder');
  const target = resolve(root, path);
  const stat = await lstat(target).catch(() => undefined);
  if (!stat?.isFile())
    throw new SaveRefused(404, `${path} is not a file that exists: nothing new is made`);
  // Not a link, and in the folder once links in the way are followed.
  const real = await realpath(target);
  if (!isInside(mscape, real)) throw new SaveRefused(400, `${path} is not in models/mscape`);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new SaveRefused(400, `${path} is not JSON: ${(error as Error).message}`);
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json))
    throw new SaveRefused(400, `${path} is not a model file (an object)`);

  const folder = await suiteFolder(mscape, real);
  if (!folder) throw new SaveRefused(400, `${path} is in no suite`);
  // An overlay finds its bases among the folder's other model files; a plain file has none, as
  // the catalogue loads it (the plain files of a folder may share an ID).
  const bases: unknown[] = [];
  const overlay = 'extends' in json;
  for (const file of overlay ? await walk(folder, '.mscape.json') : []) {
    if (file === real) continue;
    try {
      bases.push(JSON.parse(await readFile(file, 'utf8')));
    } catch {
      // A file that is not JSON is no base of anything.
    }
  }
  try {
    resolveModel(json, { bases });
  } catch (error) {
    throw new SaveRefused(400, `${path} does not resolve as a model: ${(error as Error).message}`);
  }
  return target;
}

/** Writes a file whole or not at all. */
async function writeWhole(target: string, text: string): Promise<void> {
  const folder = await mkdtemp(join(dirname(target), '.save-'));
  try {
    const temporary = join(folder, 'file');
    await writeFile(temporary, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
    await rename(temporary, target);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Saves the file `body` names, answering as `{ ok }` or `{ error }`. */
export async function handleSave(
  root: string,
  request: { method?: string | undefined; headers: IncomingMessage['headers'] },
  body: () => Promise<string>,
  resolveModel: ResolveModel,
): Promise<{ status: number; body: { ok: true; path: string } | { error: string } }> {
  try {
    if (request.method !== 'POST') throw new SaveRefused(405, 'Save with POST');
    // A page of another site may not write into the repo: it cannot send JSON without asking
    // first, and its origin is not this server's.
    const { origin, host } = request.headers;
    const contentType = request.headers['content-type'] ?? '';
    if (!/^application\/json\b/i.test(contentType))
      throw new SaveRefused(415, 'The file is sent as application/json');
    if (origin !== undefined && (host === undefined || new URL(origin).host !== host))
      throw new SaveRefused(403, 'Only Studio, served by this server, saves into the repo');
    let parsed: { path?: unknown; text?: unknown };
    try {
      parsed = JSON.parse(await body()) as { path?: unknown; text?: unknown };
    } catch (error) {
      if (error instanceof SaveRefused) throw error;
      throw new SaveRefused(400, 'The request is not JSON');
    }
    const target = await checkSave(root, parsed.path, parsed.text, resolveModel);
    await writeWhole(target, parsed.text as string);
    return { status: 200, body: { ok: true, path: parsed.path as string } };
  } catch (error) {
    if (error instanceof SaveRefused)
      return { status: error.status, body: { error: error.message } };
    return { status: 500, body: { error: `The file was not saved: ${(error as Error).message}` } };
  }
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((done, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES + 4096) {
        fail(new SaveRefused(413, 'The file is too large'));
        request.destroy();
      } else chunks.push(chunk);
    });
    request.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    request.on('error', fail);
  });
}

/** The dev server's endpoint that writes the model files Studio saves. Dev only. */
export function devSave(root: string): Plugin {
  return {
    name: 'metascape-dev-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(SAVE_ENDPOINT, (request, response: ServerResponse) => {
        void (async () => {
          const spec = (await server.ssrLoadModule('@metascape/spec')) as {
            resolveModel: ResolveModel;
          };
          const result = await handleSave(
            root,
            request,
            () => readBody(request),
            spec.resolveModel,
          );
          response.statusCode = result.status;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(result.body));
        })().catch((error: unknown) => {
          response.statusCode = 500;
          response.end(JSON.stringify({ error: String(error) }));
        });
      });
    },
  };
}
