// SPDX-License-Identifier: EPL-2.0
import { colors, type Color } from '@metascape/engine';

/** Colours given to series in order when a spec does not choose its own. */
export const DEFAULT_PALETTE: readonly Color[] = [
  colors.blue,
  colors.orange,
  colors.green,
  colors.red,
  colors.purple,
  colors.teal,
  colors.pink,
  colors.brown,
  colors.yellow,
  colors.gray,
];

/**
 * The colour of each series of a chart: the one the spec chooses, else the
 * palette's for its position, from the palette colours no series of the chart
 * is given.
 */
export function seriesPalette(
  series: readonly string[],
  chosen: Readonly<Record<string, Color>> | undefined,
): Color[] {
  const taken = new Set(series.flatMap((id) => chosen?.[id] ?? []));
  const free = DEFAULT_PALETTE.filter((color) => !taken.has(color));
  const palette = free.length > 0 ? free : DEFAULT_PALETTE;
  return series.map((id, i) => chosen?.[id] ?? palette[i % palette.length]!);
}
