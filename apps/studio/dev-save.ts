// SPDX-License-Identifier: EPL-2.0
//
// Saving from `npm run dev`: a Vite plugin (serve only, so a built Studio has
// none of it) that writes the files of a suite Studio sends into the repo. It
// writes only to a file of a suite that is already there, below
// `models/mscape` (a model file, mview, run spec, run test or suite file), and
// only content that parses as a JSON object; a model file must also resolve,
// with the other model files of its suite's folder (as they are sent, or as
// they are) as its bases. The files sent together are all checked before any
// is written.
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
import type { CodeRename } from '@metascape/spec';
import type { Plugin, ViteDevServer } from 'vite';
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
const SUITE_FILE = new RegExp(
  `^models/mscape/(?:${SEGMENT}/)+${SEGMENT}\\.(?:mscape|mview|run|test|suite)\\.json$`,
);
const MAX_FILES = 256;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_BODY = 32 * 1024 * 1024;

/** A resolver of `@metascape/spec`: a file, and the files of its folder it may build on. */
export type Resolve = (source: unknown, options: { bases: readonly unknown[] }) => unknown;

/**
 * What a saved file is checked with, from `@metascape/spec`, given so that
 * this file loads before the workspace does.
 */
export interface SaveChecks {
  readonly resolveModel: Resolve;
  readonly resolveMView: Resolve;
  readonly parseRunSpec: (source: unknown) => unknown;
  readonly parseRunTest: (source: unknown) => unknown;
  readonly parseSuite: (source: unknown) => unknown;
}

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

/** A file to save, checked: where it goes and what it holds. */
interface Checked {
  readonly path: string;
  readonly target: string;
  readonly real: string;
  readonly text: string;
  readonly json: Record<string, unknown>;
}

/** Checks where a file to save goes and that it is a JSON object, or throws {@link SaveRefused}. */
async function checkFile(root: string, path: unknown, text: unknown): Promise<Checked> {
  if (typeof path !== 'string' || !SUITE_FILE.test(path))
    throw new SaveRefused(
      400,
      'Only a model file, mview, run spec, run test or suite file of models/mscape is saved',
    );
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
    throw new SaveRefused(400, `${path} is not a JSON object`);
  return { path, target, real, text, json: json as Record<string, unknown> };
}

/**
 * Checks files to save together and gives where to write each, or throws
 * {@link SaveRefused}. A model file must resolve with the folder's other
 * model files as its bases, those sent with it as they are sent. Nothing is
 * written.
 */
export async function checkSaves(
  root: string,
  files: readonly { path?: unknown; text?: unknown }[],
  checks: SaveChecks,
): Promise<Checked[]> {
  if (files.length === 0 || files.length > MAX_FILES)
    throw new SaveRefused(400, 'Send from 1 to 256 files');
  const checked: Checked[] = [];
  for (const file of files) checked.push(await checkFile(root, file.path, file.text));
  const sent = new Map(checked.map((file) => [file.real, file.json]));
  const mscape = await realpath(resolve(root, 'models/mscape'));
  for (const file of checked) {
    const folder = await suiteFolder(mscape, file.real);
    if (!folder) throw new SaveRefused(400, `${file.path} is in no suite`);
    const kind = /\.(mscape|mview|run|test|suite)\.json$/.exec(file.path)![1]!;
    const parse = {
      run: ['a run spec', checks.parseRunSpec],
      test: ['a run test', checks.parseRunTest],
      suite: ['a suite', checks.parseSuite],
    } as const;
    if (kind === 'run' || kind === 'test' || kind === 'suite') {
      const [what, check] = parse[kind];
      try {
        check(file.json);
      } catch (error) {
        throw new SaveRefused(400, `${file.path} is not ${what}: ${(error as Error).message}`);
      }
      continue;
    }
    const ending = `.${kind}.json`;
    const resolveFile = kind === 'mscape' ? checks.resolveModel : checks.resolveMView;
    // An overlay finds its bases among the folder's other files of its kind; a plain file has
    // none, as the catalogue loads it (the plain model files of a folder may share an ID).
    const bases: unknown[] = [];
    for (const other of 'extends' in file.json ? await walk(folder, ending) : []) {
      if (other === file.real) continue;
      if (sent.has(other)) {
        bases.push(sent.get(other));
        continue;
      }
      try {
        bases.push(JSON.parse(await readFile(other, 'utf8')));
      } catch {
        // A file that is not JSON is no base of anything.
      }
    }
    try {
      resolveFile(file.json, { bases });
    } catch (error) {
      throw new SaveRefused(
        400,
        `${file.path} does not resolve as ${kind === 'mscape' ? 'a model' : 'an mview'}: ${(error as Error).message}`,
      );
    }
  }
  return checked;
}

/** Checks one file to save and gives where to write it, or throws {@link SaveRefused}. */
export async function checkSave(
  root: string,
  path: unknown,
  text: unknown,
  checks: SaveChecks,
): Promise<string> {
  const [checked] = await checkSaves(root, [{ path, text }], checks);
  return checked!.target;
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

/**
 * Writes files all or none: each is first written beside its target, and only
 * when every one is, each takes its target's place. If one cannot, those already
 * in place are put back as they were.
 */
async function writeAll(files: readonly { target: string; text: string }[]): Promise<void> {
  const originals = await Promise.all(
    files.map((file) => readFile(file.target, 'utf8').catch(() => undefined)),
  );
  const staging = await Promise.all(
    files.map((file) => mkdtemp(join(dirname(file.target), '.save-'))),
  );
  const placed: number[] = [];
  try {
    for (const [i, file] of files.entries()) {
      const text = file.text.endsWith('\n') ? file.text : `${file.text}\n`;
      await writeFile(join(staging[i]!, 'file'), text, 'utf8');
    }
    for (const [i, file] of files.entries()) {
      await rename(join(staging[i]!, 'file'), file.target);
      placed.push(i);
    }
  } catch (error) {
    for (const i of placed.reverse()) {
      const before = originals[i];
      if (before === undefined) await rm(files[i]!.target, { force: true });
      else await writeWhole(files[i]!.target, before);
    }
    throw error;
  } finally {
    await Promise.all(staging.map((folder) => rm(folder, { recursive: true, force: true })));
  }
}

/** Method code a save writes with the model files: what {@link handleSave} is given to work it out. */
export type PlanMethodFiles = (
  saved: { path: string; text: string }[],
  codeRenames: CodeRename[],
) => Promise<{ path: string; text: string }[]>;

const isCodeRename = (value: unknown): value is CodeRename => {
  if (typeof value !== 'object' || value === null) return false;
  const rename = value as Record<string, unknown>;
  return (
    ['attribute', 'type', 'method'].includes(String(rename['kind'])) &&
    typeof rename['from'] === 'string' &&
    typeof rename['to'] === 'string' &&
    (rename['kind'] !== 'attribute' || typeof rename['agent'] === 'string')
  );
};

/**
 * Saves the files `body` holds (`{ files: [{ path, text }] }`, or one file as
 * `{ path, text }`), answering as `{ ok }` or `{ error }`.
 */
export async function handleSave(
  root: string,
  request: { method?: string | undefined; headers: IncomingMessage['headers'] },
  body: () => Promise<string>,
  checks: SaveChecks,
  plan?: PlanMethodFiles,
): Promise<{
  status: number;
  body: { ok: true; paths: string[] } | { error: string };
}> {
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
    let parsed: { path?: unknown; text?: unknown; files?: unknown; codeRenames?: unknown };
    try {
      parsed = JSON.parse(await body()) as typeof parsed;
    } catch (error) {
      if (error instanceof SaveRefused) throw error;
      throw new SaveRefused(400, 'The request is not JSON');
    }
    const files = Array.isArray(parsed.files)
      ? (parsed.files as { path?: unknown; text?: unknown }[]).filter(
          (file) => typeof file === 'object' && file !== null,
        )
      : [{ path: parsed.path, text: parsed.text }];
    if (Array.isArray(parsed.files) && files.length !== parsed.files.length)
      throw new SaveRefused(400, 'Each file is sent as { path, text }');
    const checked = await checkSaves(root, files, checks);
    const codeRenames = parsed.codeRenames ?? [];
    if (!Array.isArray(codeRenames) || !codeRenames.every(isCodeRename))
      throw new SaveRefused(400, 'The renames of method code are sent as { kind, from, to }');
    // The code of a suite's methods follows its models: the types they are written against, and
    // the renames made in the editor. All of it is worked out before anything is written.
    let code: { path: string; text: string }[] = [];
    try {
      code =
        (await plan?.(
          checked.map(({ path, text }) => ({ path, text })),
          codeRenames,
        )) ?? [];
    } catch (error) {
      if (error instanceof Error && error.name === 'MethodSaveRefused')
        throw new SaveRefused(400, error.message);
      throw error;
    }
    const methods = code.map((file) => ({ target: resolve(root, file.path), text: file.text }));
    await writeAll([...checked.map(({ target, text }) => ({ target, text })), ...methods]);
    const paths = [...checked.map((file) => file.path), ...code.map((file) => file.path)];
    return { status: 200, body: { ok: true, paths } };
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
      if (size > MAX_BODY) {
        fail(new SaveRefused(413, 'The file is too large'));
        request.destroy();
      } else chunks.push(chunk);
    });
    request.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    request.on('error', fail);
  });
}

/** Works out the method code a save writes, in the script that makes it (packages/spec/scripts/method-code.ts). */
function planner(server: ViteDevServer, root: string): PlanMethodFiles {
  return async (saved, codeRenames) => {
    const script = (await server.ssrLoadModule(
      join(root, 'packages/spec/scripts/method-code.ts'),
    )) as {
      planMethodFiles: (
        root: string,
        saved: { path: string; text: string }[],
        codeRenames: CodeRename[],
      ) => { path: string; text: string }[];
    };
    return script.planMethodFiles(root, saved, codeRenames);
  };
}

/** The dev server's endpoint that writes the suite files Studio saves. Dev only. */
export function devSave(root: string): Plugin {
  return {
    name: 'metascape-dev-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(SAVE_ENDPOINT, (request, response: ServerResponse) => {
        void (async () => {
          const spec = (await server.ssrLoadModule('@metascape/spec')) as unknown as SaveChecks;
          const result = await handleSave(
            root,
            request,
            () => readBody(request),
            spec,
            planner(server, root),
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
