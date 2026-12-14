// SPDX-License-Identifier: EPL-2.0
//
// Sizes of blocks and fields. A field is as wide as its name needs, up to the
// width of a block one lane wide. Widths are estimated from the text here, not
// measured by the browser, so that a block's lines and height are known before
// it is drawn and the same rule always lays out the same way.
import { BLOCK_W } from './layout';
import type { Reading, Token } from './reading';

export const PAD_X = 8;
export const PAD_Y = 6;
export const HEADER_H = 20;
export const NOTE_H = 16;
export const LINE_H = 26;
export const FIELD_H = 22;
/** Each further line of a field whose text wraps. */
export const ROW_H = 17;
/** A field's padding, left and right together. */
const REFERENCE_PAD = 12;
/** The least width of a field, so that a short one (`0`) is still a target. */
const REFERENCE_MIN = 30;
/** The widest the label of the selection a field reads from may be. */
const OF_MAX = 130;
const GAP = 4;
/** After the label naming whose attribute a field reads: its bar and the gaps either side. */
const OF_GAP = 9;
/** Inside a block of width `w`: its borders and its padding. */
export const innerWidth = (w: number): number => w - 2 - 2 * PAD_X;
/** Inside a block one lane wide. */
export const INNER_W = innerWidth(BLOCK_W);

/**
 * Advance widths of IBM Plex Sans, semi-condensed, regular, in thousandths of
 * an em, as the browser draws them.
 */
const ADVANCES = new Map<string, number>(
  (
    [
      [
        'abcdefghijklmnopqrstuvwxyz',
        [
          509, 552, 472, 552, 522, 309, 506, 541, 239, 239, 502, 253, 830, 541, 532, 552, 552, 350,
          456, 325, 541, 469, 733, 483, 475, 443,
        ],
      ],
      [
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        [
          621, 621, 580, 639, 555, 532, 661, 672, 381, 481, 604, 477, 771, 672, 673, 577, 673, 609,
          545, 566, 645, 582, 852, 584, 564, 552,
        ],
      ],
      [
        ' .,:;()[]-_/*"\'!?%',
        [224, 260, 260, 275, 275, 319, 319, 302, 302, 380, 537, 248, 432, 401, 231, 271, 454, 882],
      ],
    ] as const
  ).flatMap(([chars, widths]) => [...chars].map((c, i) => [c, widths[i]!] as const)),
);
/** Digits, operators and anything else. */
const ADVANCE = 570;
/** Semibold is this much wider, near enough. */
const SEMIBOLD = 1.07;

/** The width of text in IBM Plex Sans, semi-condensed, regular, in ems. */
function emsOf(text: string): number {
  let ems = 0;
  for (const c of text) ems += ADVANCES.get(c) ?? ADVANCE;
  return ems / 1000;
}

/** The width of field text at 13 px, with a little to spare. */
const sansWidth = (text: string): number => Math.ceil(emsOf(text) * 13) + 2;
/** The width of a selection's label before a field: semibold at 12 px. */
const smallWidth = (text: string): number => Math.ceil(emsOf(text) * 12 * SEMIBOLD) + 2;

/** The width of the label naming whose attribute a field reads, where it shows. */
export function ofWidth(token: Extract<Token, { kind: 'field' }>): number {
  return token.of === undefined ? 0 : Math.min(OF_MAX, smallWidth(token.of));
}

export function tokenWidth(token: Token): number {
  switch (token.kind) {
    case 'field': {
      // A selection is named in semibold, a little wider than the regular measured.
      const text =
        sansWidth(token.text || (token.empty ?? '')) * (token.type === 'selection' ? 1.07 : 1);
      const of = token.of === undefined ? 0 : ofWidth(token) + OF_GAP;
      const edge = token.type === 'evaluate' ? 3 : 0;
      return Math.min(INNER_W, Math.max(REFERENCE_MIN, text + of + REFERENCE_PAD + edge));
    }
    case 'symbol':
      return token.text.length === 1 && ',()[]'.includes(token.text) ? 6 : 22;
    case 'word':
      return sansWidth(token.text) + 2;
    case 'title':
    case 'break':
      return 0;
  }
}

/** A token as a line of a block draws it, at its width, on as many rows as its text needs. */
export interface Placed {
  readonly token: Token;
  readonly width: number;
  readonly rows: number;
}

/** The rows a field's text needs at a width: a name too long for its field wraps rather than being cut. */
export function rowsOf(token: Token, width: number): number {
  if (token.kind !== 'field' || token.text === '') return 1;
  const of = token.of === undefined ? 0 : ofWidth(token) + OF_GAP;
  const edge = token.type === 'evaluate' ? 3 : 0;
  const room = width - of - REFERENCE_PAD - edge;
  const text = sansWidth(token.text) * (token.type === 'selection' ? 1.07 : 1);
  return room <= 0 ? 1 : Math.max(1, Math.ceil((text - 2) / room));
}

/** The height of a field of so many rows. */
export const fieldHeight = (rows: number): number => FIELD_H + (rows - 1) * ROW_H;

/** The height of a line of a block: that of its tallest field. */
export const lineHeight = (line: readonly Placed[]): number =>
  LINE_H + (Math.max(1, ...line.map((p) => p.rows)) - 1) * ROW_H;

/** A closing bracket, a comma, `=` and `←` stay with what they follow. */
const sticks = (token: Token): boolean =>
  token.kind === 'symbol' && [',', ')', ']', '=', '←'].includes(token.text);

const spanOf = (placed: readonly Placed[]): number =>
  placed.reduce((sum, p, i) => sum + (i > 0 ? GAP : 0) + p.width, 0);

/** The tokens of a reading, broken into lines that fit a block of width `w`. */
export function linesOf(reading: Reading, w: number = BLOCK_W): Placed[][] {
  const inner = innerWidth(w);
  const tokens = reading.tokens;
  const lines: Placed[][] = [];
  let line: Placed[] = [];
  const flush = () => {
    if (line.length > 0) lines.push(line);
    line = [];
  };
  for (let i = 0; i < tokens.length;) {
    const token = tokens[i]!;
    if (token.kind === 'break' || token.kind === 'title') {
      // A title is a line of its own, however wide the block.
      flush();
      if (token.kind === 'title') lines.push([{ token, width: inner, rows: 1 }]);
      i++;
      continue;
    }
    const group: Placed[] = [{ token, width: tokenWidth(token), rows: 1 }];
    for (i++; i < tokens.length && sticks(tokens[i]!); i++)
      group.push({ token: tokens[i]!, width: tokenWidth(tokens[i]!), rows: 1 });
    if (line.length > 0 && spanOf(line) + GAP + spanOf(group) > inner) flush();
    // A name too long for a line of its own gives up width to what sticks to it.
    const over = spanOf(group) - inner;
    if (line.length === 0 && over > 0 && token.kind === 'field')
      group[0] = { token, width: group[0]!.width - over, rows: 1 };
    line.push(...group.map((p) => ({ ...p, rows: rowsOf(p.token, p.width) })));
  }
  flush();
  return lines;
}

/** The height of a block of width `w`. */
export function blockHeight(reading: Reading, w: number = BLOCK_W): number {
  const lines = linesOf(reading, w).reduce((sum, line) => sum + lineHeight(line), 0);
  return PAD_Y * 2 + HEADER_H + (reading.note ? NOTE_H : 0) + lines;
}
