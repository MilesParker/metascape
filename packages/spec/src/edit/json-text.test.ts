// SPDX-License-Identifier: EPL-2.0
/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';
import { describe, expect, it } from 'vitest';
import { PRINT_WIDTH, printJson, TAB_WIDTH } from './json-text';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));

function modelFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return modelFiles(path);
    return name.endsWith('.mscape.json') ? [path] : [];
  });
}
const files = modelFiles(join(repo, 'models', 'mscape')).map((path) => ({
  name: path.slice(repo.length),
  text: readFileSync(path, 'utf8'),
}));

const prettier = (text: string) =>
  format(text, { parser: 'json', printWidth: PRINT_WIDTH, tabWidth: TAB_WIDTH });

describe('the text of a model file', () => {
  it('uses the settings of the repo', () => {
    const settings = JSON.parse(readFileSync(join(repo, '.prettierrc.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(settings['printWidth']).toBe(PRINT_WIDTH);
    expect(settings['tabWidth'] ?? 2).toBe(TAB_WIDTH);
    expect(settings['useTabs'] ?? false).toBe(false);
  });

  it('finds the models', () => {
    expect(files.length).toBeGreaterThan(90);
  });

  describe.each(files)('$name', ({ text }) => {
    it('is the same text back when unchanged', () => {
      expect(printJson(JSON.parse(text), text)).toBe(text);
    });

    it('is laid out as Prettier lays it out', async () => {
      const formatted = await prettier(text);
      expect(printJson(JSON.parse(formatted), formatted)).toBe(formatted);
      const fresh = printJson(JSON.parse(text));
      expect(await prettier(fresh)).toBe(fresh);
    });
  });

  it('lays out what is new as Prettier does', async () => {
    const value = {
      numbers: Array.from({ length: 60 }, (_, i) => i * 7),
      words: ['one', 'two'],
      long: Array.from({ length: 12 }, (_, i) => `element${i}`),
      pairs: [
        { a: 1, b: 2 },
        { a: 3, b: 4 },
      ],
      singles: [{ a: 1 }, { b: 2 }],
      nested: [[1, 2], [3]],
      empty: { list: [], object: {} },
      text: 'x'.repeat(120),
      wide: '漢字'.repeat(30),
    };
    const text = printJson(value);
    expect(await prettier(text)).toBe(text);
  });
});
