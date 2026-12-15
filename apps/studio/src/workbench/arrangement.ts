// SPDX-License-Identifier: EPL-2.0
import type { ViewSpec } from '@metascape/engine';
import { legendOf } from '@metascape/react';
import { tileLayout, viewAspect } from './Stage';

/** Where the charts go: beside the views or below them. */
export type Arrangement = 'beside' | 'below';

/** The share of the main area the arrangements are compared at. */
const COMPARED_AT = 0.6;
/** The views' share of the main area, at least and at most. */
const LEAST = 0.4;
const MOST = 0.7;

/** The least room the charts get, in pixels across the arrangement. */
const CHARTS_LEAST = 300;

/**
 * Charts beside the views or below them, by which leaves the views more room in a main
 * area of this size (beside, unless below is clearly better), and the share of the main
 * area, in percent, the views need in the arrangement used (`chosen`, or the automatic
 * one): no more than gets them nearly their largest, leaving the charts some room.
 */
export function autoArrangement(
  views: readonly ViewSpec[],
  main: { readonly width: number; readonly height: number },
  chosen?: Arrangement,
): { arrangement: Arrangement; share: number } {
  const aspects = views.map(viewAspect);
  const keys = views.map(
    (view) => legendOf(view)?.entries.filter((entry) => entry.label !== undefined).length ?? 0,
  );
  const score = (arrangement: Arrangement, share: number): number =>
    arrangement === 'beside'
      ? tileLayout(aspects, keys, main.width * share, main.height).score
      : tileLayout(aspects, keys, main.width, main.height * share).score;
  if (views.length === 0) return { arrangement: chosen ?? 'beside', share: 60 };
  const arrangement: Arrangement =
    score('below', COMPARED_AT) > score('beside', COMPARED_AT) * 1.05 ? 'below' : 'beside';
  const used = chosen ?? arrangement;
  const extent = used === 'beside' ? main.width : main.height;
  const most = Math.max(LEAST, Math.min(MOST, 1 - CHARTS_LEAST / extent));
  const largest = score(used, most);
  let share = most;
  for (let s = LEAST; s < most; s += 0.01) {
    if (score(used, s) >= largest * 0.97) {
      share = s;
      break;
    }
  }
  return { arrangement, share: Math.round(share * 100) };
}
