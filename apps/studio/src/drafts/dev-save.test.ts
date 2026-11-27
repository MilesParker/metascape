// SPDX-License-Identifier: EPL-2.0
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { resolveModel } from '@metascape/spec';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleSave } from '../../dev-save';

const repo = resolve(import.meta.dirname, '../../../..');
const suite = 'models/mscape/brookings/sugarscape';
/** A folder whose plain model files share an ID, as Epidemic's variants do. */
const variants = 'models/mscape/amp/epidemic';
const overlay = `${suite}/SugarscapeII2.mscape.json`;
let root: string;

beforeAll(async () => {
  // A small repo: one suite folder, copied.
  root = await mkdtemp(join(tmpdir(), 'metascape-save-'));
  await mkdir(join(root, suite), { recursive: true });
  await cp(join(repo, suite), join(root, suite), { recursive: true });
  await mkdir(join(root, variants), { recursive: true });
  await cp(join(repo, variants), join(root, variants), { recursive: true });
  await mkdir(join(root, 'models/mscape/org/loose'), { recursive: true });
  await writeFile(join(root, 'models/mscape/org/loose/Loose.mscape.json'), '{}');
  await mkdir(join(root, 'models/coded'), { recursive: true });
  await writeFile(join(root, 'models/coded/Coded.mscape.json'), '{}');
  await writeFile(join(root, 'outside.mscape.json'), '{}');
  await symlink(join(root, 'outside.mscape.json'), join(root, suite, 'Linked.mscape.json'));
});

afterAll(() => rm(root, { recursive: true, force: true }));

const same = {
  host: 'localhost:5173',
  origin: 'http://localhost:5173',
  'content-type': 'application/json',
};
const send = (body: unknown, headers: Record<string, string> = same, method = 'POST', at = root) =>
  handleSave(at, { method, headers }, () => Promise.resolve(JSON.stringify(body)), resolveModel);

const read = (path: string) => readFile(join(root, path), 'utf8');

describe('the dev save endpoint', () => {
  it('writes a file that resolves with its bases, whole, with a final newline', async () => {
    const original = JSON.parse(await read(overlay)) as Record<string, unknown>;
    const text = JSON.stringify({ ...original, label: 'Changed on save' }, null, 2);
    const answer = await send({ path: overlay, text });
    expect(answer).toEqual({ status: 200, body: { ok: true, path: overlay } });
    expect(await read(overlay)).toBe(`${text}\n`);
    // No temporary file is left.
    expect((await readdir(join(root, suite))).filter((name) => name.startsWith('.'))).toEqual([]);
  });

  it('writes a plain file among others of its ID: only an overlay has bases', async () => {
    const plain = `${variants}/Epidemic.mscape.json`;
    const text = await read(plain);
    expect(await send({ path: plain, text })).toEqual({
      status: 200,
      body: { ok: true, path: plain },
    });
  });

  it('refuses content that is not JSON', async () => {
    const before = await read(overlay);
    const answer = await send({ path: overlay, text: '{ "id": ' });
    expect(answer.status).toBe(400);
    expect(await read(overlay)).toBe(before);
  });

  it('refuses a file that does not resolve with its bases', async () => {
    const before = await read(overlay);
    const original = JSON.parse(before) as Record<string, unknown>;
    for (const broken of [
      { ...original, extends: 'noSuchModel' },
      { ...original, remove: ['agents.nobody'] },
      [],
    ]) {
      const answer = await send({ path: overlay, text: JSON.stringify(broken) });
      expect(answer.status, JSON.stringify(broken).slice(0, 60)).toBe(400);
    }
    expect(await read(overlay)).toBe(before);
  });

  it('writes only to a .mscape.json file that exists in models/mscape', async () => {
    const text = '{}';
    const paths = [
      `${suite}/New.mscape.json`,
      `${suite}/Sugarscape.suite.json`,
      `${suite}/README.md`,
      'models/coded/Coded.mscape.json',
      'outside.mscape.json',
      `../outside.mscape.json`,
      `${suite}/../../../../outside.mscape.json`,
      `/${overlay}`,
      `${suite}\\SugarscapeII2.mscape.json`,
      `${suite}/Linked.mscape.json`,
      'models/mscape/org/loose/Loose.mscape.json',
      `models/mscape/org/.hidden/X.mscape.json`,
      42,
      undefined,
    ];
    for (const path of paths) {
      const answer = await send({ path, text });
      expect(answer.status, String(path)).toBeGreaterThanOrEqual(400);
    }
    expect(await read('outside.mscape.json')).toBe('{}');
    expect(await read('models/coded/Coded.mscape.json')).toBe('{}');
    expect((await readdir(join(root, suite))).includes('New.mscape.json')).toBe(false);
  });

  it('answers only a POST of JSON from Studio itself', async () => {
    const text = await read(overlay);
    const body = { path: overlay, text };
    expect((await send(body, same, 'GET')).status).toBe(405);
    expect((await send(body, { ...same, 'content-type': 'text/plain' })).status).toBe(415);
    expect((await send(body, { ...same, origin: 'https://example.com' })).status).toBe(403);
    expect(
      (await send(body, { host: 'localhost:5173', 'content-type': 'application/json' })).status,
    ).toBe(200);
    expect((await send({ path: overlay })).status).toBe(400);
  });

  it('writes nothing outside the repo it was given', async () => {
    const answer = await send({ path: overlay, text: '{}' }, same, 'POST', join(root, 'nowhere'));
    expect(answer.status).toBe(404);
  });
});
