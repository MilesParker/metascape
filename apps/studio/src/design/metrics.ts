// SPDX-License-Identifier: EPL-2.0
//
// Fixed sizes of blocks and fields. Lines of fields are broken here rather
// than by the browser, so that a block's height is known before it is drawn.
import { BLOCK_W } from './layout';
import type { Reading, Token } from './reading';

export const PAD_X = 8;
export const PAD_Y = 6;
export const HEADER_H = 18;
export const NOTE_H = 16;
export const LINE_H = 26;
export const FIELD_H = 22;
export const FIELD_W = 100;
/** Literals and constants, which are short. */
export const VALUE_W = 56;
const GAP = 4;
const INNER_W = BLOCK_W - 2 * PAD_X;

export function tokenWidth(token: Token): number {
  switch (token.kind) {
    case 'field':
      return token.type === 'literal' || token.type === 'constant' ? VALUE_W : FIELD_W;
    case 'symbol':
      return token.text.length === 1 && ',()[]'.includes(token.text) ? 6 : 22;
    case 'word':
      return Math.ceil(token.text.length * 6.2) + 4;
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
