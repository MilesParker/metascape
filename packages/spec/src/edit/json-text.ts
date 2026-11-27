// SPDX-License-Identifier: EPL-2.0
//
// The text of a model file. A file read and written back unchanged gives the
// same bytes; a file that is changed keeps the layout of what did not change
// and lays out what did as Prettier lays out JSON with the repo's settings
// (`.prettierrc.json`: 100 columns, two spaces).
//
// The layout is done here, not by calling Prettier, so that it is the same in
// the browser and in Node and needs no formatter at run time: it follows
// Prettier's printer for JSON (an object is broken over lines if its text had
// a line break after `{` or it does not fit; an array if it does not fit, or
// if it holds two or more objects (or arrays) of two or more members each; an
// array of numbers fills its lines; one empty line between members is kept).
// The tests check it against Prettier itself on every mscape model in the repo.
//
// Not every file is Prettier's: models/mscape is in `.prettierignore`, and most
// of its files were written by `JSON.stringify(model, null, 2)`, which breaks
// every array. A file whose text is not the one Prettier would give keeps the
// line breaks of each array and object that was there; only what is new is
// laid out as Prettier would.

/** The repo's Prettier settings (`.prettierrc.json`), which the tests check. */
export const PRINT_WIDTH = 100;
export const TAB_WIDTH = 2;

// ───────────────────────────── Reading ─────────────────────────────

/** A value of a JSON text, with where its text is. */
type Node =
  | {
      readonly type: 'object';
      readonly start: number;
      readonly end: number;
      readonly members: Member[];
    }
  | { readonly type: 'array'; readonly start: number; readonly end: number; readonly items: Item[] }
  | { readonly type: 'scalar'; readonly start: number; readonly end: number; readonly raw: string };

interface Member {
  readonly key: string;
  readonly value: Node;
  /** An empty line follows it in the text. */
  readonly blankAfter: boolean;
}

interface Item {
  readonly value: Node;
  readonly blankAfter: boolean;
}

/** Thrown for text that is not JSON. */
export class JsonTextError extends Error {
  override readonly name = 'JsonTextError';
}

function readJson(text: string): Node {
  let at = 0;
  const fail = (what: string): never => {
    const line = text.slice(0, at).split('\n').length;
    throw new JsonTextError(`Line ${line}: ${what}`);
  };
  const space = () => {
    while (at < text.length && ' \t\n\r'.includes(text[at]!)) at++;
  };
  /** After a member or item: whether an empty line follows (Prettier's `isNextLineEmpty`). */
  const blankAfter = (end: number) =>
    /^[ \t]*,?[ \t]*\r?\n[ \t]*\r?\n/.test(text.slice(end, end + 200));
  const string = (): string => {
    const start = at;
    at++;
    while (at < text.length && text[at] !== '"') at += text[at] === '\\' ? 2 : 1;
    if (at >= text.length) fail('a string is not closed');
    at++;
    return text.slice(start, at);
  };
  const value = (): Node => {
    space();
    const start = at;
    const char = text[at];
    if (char === '{') {
      at++;
      const members: Member[] = [];
      space();
      if (text[at] === '}') {
        at++;
        return { type: 'object', start, end: at, members };
      }
      for (;;) {
        space();
        if (text[at] !== '"') fail('a key is a string');
        const key = JSON.parse(string()) as string;
        space();
        if (text[at] !== ':') fail('a key is followed by `:`');
        at++;
        const member = value();
        members.push({ key, value: member, blankAfter: blankAfter(member.end) });
        space();
        if (text[at] === ',') at++;
        else if (text[at] === '}') {
          at++;
          return { type: 'object', start, end: at, members };
        } else fail('members are separated by `,`');
      }
    }
    if (char === '[') {
      at++;
      const items: Item[] = [];
      space();
      if (text[at] === ']') {
        at++;
        return { type: 'array', start, end: at, items };
      }
      for (;;) {
        const item = value();
        items.push({ value: item, blankAfter: blankAfter(item.end) });
        space();
        if (text[at] === ',') at++;
        else if (text[at] === ']') {
          at++;
          return { type: 'array', start, end: at, items };
        } else fail('items are separated by `,`');
      }
    }
    if (char === '"') {
      string();
      return { type: 'scalar', start, end: at, raw: text.slice(start, at) };
    }
    const match = /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(at));
    if (!match) fail('not a JSON value');
    at += match![0].length;
    return { type: 'scalar', start, end: at, raw: match![0] };
  };
  const root = value();
  space();
  if (at < text.length) fail('more after the value');
  return root;
}

/** Whether a node's text runs over more than one line. */
const multiline = (text: string, node: Node) => text.slice(node.start, node.end).includes('\n');

// ───────────────────────────── Layout ─────────────────────────────

// Prettier's documents, as much of them as JSON needs.
type Doc =
  | string
  | readonly Doc[]
  | { readonly t: 'group'; readonly contents: Doc; broken: boolean }
  | { readonly t: 'indent'; readonly contents: Doc }
  | { readonly t: 'line'; readonly soft: boolean; readonly hard: boolean }
  | { readonly t: 'fill'; readonly parts: readonly Doc[] };

const line: Doc = { t: 'line', soft: false, hard: false };
const softline: Doc = { t: 'line', soft: true, hard: false };
const hardline: Doc = { t: 'line', soft: false, hard: true };
const group = (contents: Doc, broken = false): Doc => ({ t: 'group', contents, broken });
const indent = (contents: Doc): Doc => ({ t: 'indent', contents });

/** A group that holds a hard line, or a broken group, is broken, and so is every group around it. */
function propagateBreaks(doc: Doc): boolean {
  if (typeof doc === 'string') return false;
  if (Array.isArray(doc)) {
    let broken = false;
    for (const part of doc as readonly Doc[]) broken = propagateBreaks(part) || broken;
    return broken;
  }
  const node = doc as Exclude<Doc, string | readonly Doc[]>;
  switch (node.t) {
    case 'line':
      return node.hard;
    case 'indent':
      return propagateBreaks(node.contents);
    case 'fill':
      return propagateBreaks(node.parts);
    case 'group': {
      const inner = propagateBreaks(node.contents);
      node.broken ||= inner;
      return node.broken;
    }
  }
}

/** The columns a text takes, as Prettier counts them: wide characters two, combining marks none. */
function width(text: string): number {
  let columns = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code < 0x300) columns += 1;
    else if (code <= 0x36f) columns += 0;
    else if (
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe4f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff) ||
      (code >= 0x20000 && code <= 0x3fffd)
    ) {
      columns += 2;
    } else columns += 1;
  }
  return columns;
}

type Mode = 'flat' | 'break';
interface Command {
  readonly indent: number;
  readonly mode: Mode;
  readonly doc: Doc;
}

/** Whether what is next fits in the width left, as Prettier's `fits`. */
function fits(next: Command, rest: readonly Command[], left: number, mustBeFlat: boolean): boolean {
  let restAt = rest.length;
  const commands: { mode: Mode; doc: Doc }[] = [next];
  while (left >= 0) {
    if (commands.length === 0) {
      if (restAt === 0) return true;
      commands.push(rest[--restAt]!);
      continue;
    }
    const { mode, doc } = commands.pop()!;
    if (typeof doc === 'string') {
      left -= width(doc);
    } else if (Array.isArray(doc)) {
      const parts = doc as readonly Doc[];
      for (let i = parts.length - 1; i >= 0; i--) commands.push({ mode, doc: parts[i]! });
    } else {
      const node = doc as Exclude<Doc, string | readonly Doc[]>;
      switch (node.t) {
        case 'indent':
          commands.push({ mode, doc: node.contents });
          break;
        case 'fill':
          for (let i = node.parts.length - 1; i >= 0; i--)
            commands.push({ mode, doc: node.parts[i]! });
          break;
        case 'group':
          if (mustBeFlat && node.broken) return false;
          commands.push({ mode: node.broken ? 'break' : mode, doc: node.contents });
          break;
        case 'line':
          if (mode === 'break' || node.hard) return true;
          if (!node.soft) left -= 1;
          break;
      }
    }
  }
  return false;
}

/** The text of a document, as Prettier's `printDocToString`. */
function print(doc: Doc): string {
  propagateBreaks(doc);
  let out = '';
  let column = 0;
  const commands: Command[] = [{ indent: 0, mode: 'break', doc }];
  while (commands.length > 0) {
    const { indent: at, mode, doc: current } = commands.pop()!;
    if (typeof current === 'string') {
      out += current;
      column += width(current);
      continue;
    }
    if (Array.isArray(current)) {
      const parts = current as readonly Doc[];
      for (let i = parts.length - 1; i >= 0; i--)
        commands.push({ indent: at, mode, doc: parts[i]! });
      continue;
    }
    const node = current as Exclude<Doc, string | readonly Doc[]>;
    switch (node.t) {
      case 'indent':
        commands.push({ indent: at + TAB_WIDTH, mode, doc: node.contents });
        break;
      case 'group': {
        if (mode === 'flat' && !node.broken) {
          commands.push({ indent: at, mode: 'flat', doc: node.contents });
          break;
        }
        const next: Command = { indent: at, mode: 'flat', doc: node.contents };
        if (!node.broken && fits(next, commands, PRINT_WIDTH - column, false)) commands.push(next);
        else commands.push({ indent: at, mode: 'break', doc: node.contents });
        break;
      }
      case 'fill': {
        const left = PRINT_WIDTH - column;
        const [content, whitespace, ...rest] = node.parts;
        if (content === undefined) break;
        const flat = (doc: Doc): Command => ({ indent: at, mode: 'flat', doc });
        const broken = (doc: Doc): Command => ({ indent: at, mode: 'break', doc });
        const contentFits = fits(flat(content), [], left, true);
        if (whitespace === undefined) {
          commands.push(contentFits ? flat(content) : broken(content));
          break;
        }
        if (rest.length === 0) {
          if (contentFits) commands.push(flat(whitespace), flat(content));
          else commands.push(broken(whitespace), broken(content));
          break;
        }
        const remaining: Command = { indent: at, mode, doc: { t: 'fill', parts: rest } };
        const bothFit = fits(flat([content, whitespace, rest[0]!]), [], left, true);
        if (bothFit) commands.push(remaining, flat(whitespace), flat(content));
        else if (contentFits) commands.push(remaining, broken(whitespace), flat(content));
        else commands.push(remaining, broken(whitespace), broken(content));
        break;
      }
      case 'line':
        if (mode === 'flat' && !node.hard) {
          if (!node.soft) {
            out += ' ';
            column += 1;
          }
          break;
        }
        out = out.replace(/[ \t]+$/, '');
        out += `\n${' '.repeat(at)}`;
        column = at;
        break;
    }
  }
  return out;
}

// ───────────────────────────── Writing ─────────────────────────────

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** How the layout of what was in the text is kept. */
interface Layout {
  readonly text: string;
  /** Keep the line breaks of every array and object that was there (a file not laid out by Prettier). */
  readonly keepBreaks: boolean;
}

const isNumber = (value: unknown) => typeof value === 'number';

/** Prettier's `isConciselyPrintedArray`: two or more numbers fill their lines. */
const concise = (items: readonly unknown[]) => items.length > 1 && items.every(isNumber);

/** Prettier breaks an array of two or more objects (or arrays) of two or more members each. */
function breaksArray(items: readonly unknown[]): boolean {
  if (items.length < 2) return false;
  const first = items[0];
  const many = (item: unknown) =>
    Array.isArray(item) ? item.length > 1 : isPlain(item) && Object.keys(item).length > 1;
  return items.every(
    (item) =>
      (Array.isArray(item) ? Array.isArray(first) : isPlain(item) && isPlain(first)) && many(item),
  );
}

function docOf(value: unknown, was: Node | undefined, layout: Layout | undefined): Doc {
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const before = was?.type === 'array' ? was : undefined;
    const items = value.map((item, i) => docOf(item, before?.items[i]?.value, layout));
    const keep =
      layout?.keepBreaks === true && before !== undefined && multiline(layout.text, before);
    const broken = keep || breaksArray(value);
    // Numbers written one to a line (as JSON.stringify writes them) stay so.
    const oneToALine =
      keep &&
      before.items.every(
        (item, i) =>
          i === 0 ||
          layout.text.slice(before.items[i - 1]!.value.end, item.value.start).includes('\n'),
      );
    if (concise(value) && !oneToALine) {
      const parts: Doc[] = [];
      items.forEach((item, i) => {
        const last = i === items.length - 1;
        parts.push([item, last ? '' : ',']);
        if (!last) parts.push(before?.items[i]?.blankAfter ? [hardline, hardline] : line);
      });
      return group(['[', indent([softline, { t: 'fill', parts }]), softline, ']'], broken);
    }
    const joined: Doc[] = [];
    items.forEach((item, i) => {
      if (i > 0) joined.push(',', line, ...(before?.items[i - 1]?.blankAfter ? [softline] : []));
      joined.push(item);
    });
    return group(['[', indent([softline, joined]), softline, ']'], broken);
  }
  if (isPlain(value)) {
    const entries = Object.entries(value).filter(([, member]) => member !== undefined);
    if (entries.length === 0) return '{}';
    const before = was?.type === 'object' ? was : undefined;
    const found = new Map(before?.members.map((member) => [member.key, member]));
    // Prettier keeps an object broken if its text had a line break after `{`. A new object is
    // written broken, as the files have them.
    let broken = true;
    if (before && layout) {
      const first = before.members[0];
      broken = first
        ? layout.text.slice(before.start, first.value.start).includes('\n')
        : multiline(layout.text, before);
    }
    const members: Doc[] = [];
    entries.forEach(([key, member], i) => {
      const was = found.get(key);
      if (i > 0) {
        const previous = found.get(entries[i - 1]![0]);
        members.push(',', line, ...(previous?.blankAfter ? [hardline] : []));
      }
      members.push(group([JSON.stringify(key), ': ', docOf(member, was?.value, layout)]));
    });
    return group(['{', indent([line, members]), line, '}'], broken);
  }
  if (was?.type === 'scalar' && layout && sameScalar(was.raw, value)) return was.raw;
  return JSON.stringify(value) ?? 'null';
}

/** Whether a scalar's text is the value, so the text is kept as written. */
function sameScalar(raw: string, value: unknown): boolean {
  try {
    return JSON.parse(raw) === value;
  } catch {
    return false;
  }
}

/**
 * The text of a JSON file holding `value`. Given the file's text as it was,
 * what did not change keeps its layout, and the file ends as it did; with no
 * text, or for what is new, the layout is Prettier's.
 */
export function printJson(value: unknown, was?: string): string {
  if (was === undefined) return print([docOf(value, undefined, undefined), hardline]);
  const node = readJson(was);
  const prettier: Layout = { text: was, keepBreaks: false };
  const before = JSON.parse(was) as unknown;
  const asPrettier = print([docOf(before, node, prettier), hardline]);
  const layout: Layout = asPrettier === was ? prettier : { text: was, keepBreaks: true };
  // The file ends as it did (a few end with no line break).
  return print(docOf(value, node, layout)) + /\s*$/.exec(was)![0];
}
