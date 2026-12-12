// SPDX-License-Identifier: EPL-2.0
import type { Color, LegendEntry, ViewSpec } from '@metascape/engine';
import { latticeOf, occupantsOf } from './grid-view';

/** One entry of a legend as shown: a declared entry, one of the model's key, or a colour found in the picture. */
export interface ShownLegendEntry {
  readonly color: Color;
  /** Undefined for a colour found in the picture that the model does not name. */
  readonly label: string | undefined;
  readonly mark: 'cell' | 'agent' | 'link';
  /** How many cells or agents have the colour now, when counted. */
  readonly count?: number;
}

/**
 * A view's legend: what the model declares, or the colours present when it declares none,
 * named from the key the model's styles make where they can be.
 */
export interface Legend {
  readonly entries: readonly ShownLegendEntry[];
  /** Whether the entries are the legend the model declares rather than found in the picture. */
  readonly declared: boolean;
  /** Set when the picture has too many colours no key names to list, as with a colour gradient. */
  readonly continuous: boolean;
}

/** Colours beyond this many are treated as a continuous scale and not listed. */
const MAX_FOUND = 10;

type Found = Map<string, { color: Color; mark: ShownLegendEntry['mark']; count: number }>;

const keyOf = (mark: ShownLegendEntry['mark'], color: Color) => `${mark}:${color}`;

function tally(found: Found, color: Color | undefined, mark: ShownLegendEntry['mark']): void {
  if (color === undefined) return;
  const key = keyOf(mark, color);
  const entry = found.get(key);
  if (entry) entry.count++;
  else found.set(key, { color, mark, count: 1 });
}

/**
 * The legend of a spatial view. A declared legend is returned as is. Otherwise
 * the colours of cells and agents are counted: every entry of the view's key
 * (made from the model's styles) is listed with its count, where no other
 * entry shares its colour, and then the colours found that the key does not
 * name, most common first, unless there are too many to list, when the legend
 * is marked `continuous`. Charts have no legend here (they label their series).
 */
export function legendOf(spec: ViewSpec): Legend | undefined {
  if (spec.type !== 'grid' && spec.type !== 'continuous' && spec.type !== 'network') {
    return undefined;
  }
  const defaultMark = spec.type === 'grid' ? 'cell' : 'agent';
  if (spec.legend && spec.legend.length > 0) {
    return {
      declared: true,
      continuous: false,
      entries: spec.legend.map((entry: LegendEntry) => ({
        color: entry.color,
        label: entry.label,
        mark: entry.mark ?? defaultMark,
      })),
    };
  }
  const found: Found = new Map();
  if (spec.type === 'grid') {
    for (const cell of latticeOf(spec).members) {
      if (spec.cellColor) tally(found, spec.cellColor(cell), 'cell');
      if (spec.occupantColor) {
        for (const occupant of occupantsOf(cell))
          tally(found, spec.occupantColor(occupant), 'agent');
      }
    }
  } else if (spec.type === 'continuous') {
    for (const agent of spec.scape.members) tally(found, spec.color?.(agent), 'agent');
  } else {
    for (const agent of spec.nodes.members) tally(found, spec.color?.(agent), 'agent');
  }
  const key = (spec.key ?? []).map((entry) => ({ ...entry, mark: entry.mark ?? defaultMark }));
  const named = new Set(key.map((entry) => keyOf(entry.mark, entry.color)));
  const keyed = key.map((entry): ShownLegendEntry => {
    const shared = key.filter(
      (other) => keyOf(other.mark, other.color) === keyOf(entry.mark, entry.color),
    );
    return {
      color: entry.color,
      label: entry.label,
      mark: entry.mark,
      ...(shared.length === 1 && { count: found.get(keyOf(entry.mark, entry.color))?.count ?? 0 }),
    };
  });
  const byMark = (mark: ShownLegendEntry['mark']) =>
    [...found.entries()]
      .filter(([at, entry]) => entry.mark === mark && !named.has(at))
      .map(([, entry]) => entry);
  const cells = byMark('cell');
  const agents = byMark('agent');
  const continuous = cells.length > MAX_FOUND || agents.length > MAX_FOUND;
  const list = (entries: typeof cells) =>
    entries.length > MAX_FOUND
      ? []
      : entries.sort((a, b) => b.count - a.count).map((entry) => ({ ...entry, label: undefined }));
  return { declared: false, continuous, entries: [...keyed, ...list(agents), ...list(cells)] };
}
