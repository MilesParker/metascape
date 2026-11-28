// SPDX-License-Identifier: EPL-2.0
//
// Sizes of blocks and fields. A field is as wide as its name needs, up to the
// block's width. Widths are estimated from the text here, not measured by the
// browser, so that a block's lines and height are known before it is drawn
// and the same rule always lays out the same way.
import { BLOCK_W } from './layout';
import type { Reading, Token } from './reading';

export const PAD_X = 8;
export const PAD_Y = 6;
export const HEADER_H = 20;
export const NOTE_H = 16;
export const LINE_H = 26;
export const FIELD_H = 22;
/** A field's padding, left and right together. */
const FIELD_PAD = 12;
/** The least width of a field, so that a short name is still a target. */
const FIELD_MIN = 30;
/** The widest the label of the selection a field reads from may be. */
const OF_MAX = 96;
const GAP = 4;
/** Inside a block: its padding and the edge that marks its selection. */
export const INNER_W = BLOCK_W - 2 * PAD_X - 4;

/** Advance widths of IBM Plex Sans in ems, by kind of character (near enough). */
function emsOf(text: string): number {
  let ems = 0;
  for (const c of text) {
    if ('ijlI.,:;!|\'"'.includes(c)) ems += 0.26;
    else if ('frt()[]-'.includes(c)) ems += 0.36;
    else if (c === ' ') ems += 0.27;
    else if ('mwMW'.includes(c)) ems += 0.86;
    else if (c >= 'A' && c <= 'Z') ems += 0.66;
    else if (c >= '0' && c <= '9') ems += 0.6;
    else ems += 0.56;
  }
  return ems;
}

/** The width of field text: sans, semi-condensed, medium, at 12 px. */
const sansWidth = (text: string): number => Math.ceil(emsOf(text) * 12 * 0.945) + 4;
/** The width of a selection's label before a field: sans, semi-condensed, at 10 px. */
const smallWidth = (text: string): number => Math.ceil(emsOf(text) * 10 * 0.95) + 4;
/** IBM Plex Mono at 11.5 px. */
const monoWidth = (text: string): number => Math.ceil(text.length * 11.5 * 0.6);

/** The width of the label naming whose attribute a field reads, where it shows. */
export function ofWidth(token: Extract<Token, { kind: 'field' }>): number {
  return token.of === undefined ? 0 : Math.min(OF_MAX, smallWidth(token.of));
}

export function tokenWidth(token: Token): number {
  switch (token.kind) {
    case 'field': {
      const text =
        token.type === 'literal' || token.type === 'constant'
          ? monoWidth(token.text)
          : sansWidth(token.text);
      const of = token.of === undefined ? 0 : ofWidth(token) + 5;
      const pill = token.type === 'agent' || token.type === 'space' || token.type === 'selection';
      const edge = token.type === 'evaluate' ? 3 : 0;
      return Math.min(
        INNER_W,
        Math.max(FIELD_MIN, text + of + FIELD_PAD + (pill ? 6 : 0) + edge + 2),
      );
    }
    case 'symbol':
      return token.text.length === 1 && ',()[]'.includes(token.text) ? 6 : 22;
    case 'word':
      return sansWidth(token.text) + 2;
    case 'title':
      return INNER_W;
    case 'break':
      return 0;
  }
}

/** The tokens of a reading, broken into lines that fit a block one lane wide. */
export function linesOf(reading: Reading): Token[][] {
  const lines: Token[][] = [];
  let line: Token[] = [];
  let width = 0;
  for (const token of reading.tokens) {
    if (token.kind === 'break') {
      if (line.length > 0) lines.push(line);
      line = [];
      width = 0;
      continue;
    }
    const w = tokenWidth(token);
    // A closing bracket or comma stays with what it follows.
    const sticky = token.kind === 'symbol' && ',)]'.includes(token.text);
    if (line.length > 0 && width + GAP + w > INNER_W && !sticky) {
      lines.push(line);
      line = [];
      width = 0;
    }
    width += (line.length > 0 ? GAP : 0) + w;
    line.push(token);
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

export function blockHeight(reading: Reading): number {
  return PAD_Y * 2 + HEADER_H + (reading.note ? NOTE_H : 0) + linesOf(reading).length * LINE_H;
}
