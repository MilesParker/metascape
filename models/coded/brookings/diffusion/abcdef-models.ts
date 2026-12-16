// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.diffusion.ABCDEFModel, ABCDEFCell, BigABCDEFModel and BigABCDEFModelBW.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import {
  colors,
  type Color,
  defineModelCode,
  int,
  type ModelCode,
  real,
  rgb,
} from '@metascape/engine';
import {
  actionSettings,
  buildActionModel,
  matrixABCParameters,
  matrixDEFParameters,
} from './action-model';
import { ACTION_COLORS, ACTION_GREYS } from './action-cell';

/** The legacy statistics name the six actions by payoff scale, in the order A to F. */
const LABELS = ['.6', '.5', '.4', '.9', '.8', '.7'];

/** Chart colours of the legacy ABCDEF charts: blue, green, red, orange, cyan, magenta per series. */
const CHART_COLORS: readonly Color[] = [
  colors.red,
  colors.green,
  colors.blue,
  rgb(255, 0, 255),
  rgb(0, 255, 255),
  colors.orange,
];

function parametersFor(span: number) {
  return {
    span: int(span, {
      min: 3,
      max: 200,
      label: 'Span',
      description: 'Width and height of the lattice.',
    }),
    beta: real(0.1, {
      min: 0,
      max: 5,
      label: 'Beta',
      description: 'Rationality: how strongly the choice follows the payoff.',
    }),
    gamma: real(40, {
      min: 0,
      max: 100,
      label: 'Gamma',
      description: 'Weight of the share of neighbors who have taken the action.',
    }),
    ...matrixABCParameters,
    ...matrixDEFParameters,
  } as const;
}

function define(span: number, palette: readonly Color[]) {
  return defineModelCode({
    parameters: parametersFor(span),
    build(root) {
      const { span: size, beta, gamma } = root.parameters;
      buildActionModel(root, {
        span: size,
        settings: actionSettings(6, beta, gamma, root.parameters),
        palette,
        labels: LABELS,
        chartColors: CHART_COLORS,
      });
    },
  });
}

/** The ABCDEF diffusion model: six actions on a 10 by 10 lattice. */
export const abcdefDiffusion: ModelCode = define(10, ACTION_COLORS);

/** `BigABCDEFModel`: the ABCDEF model on a 20 by 20 lattice. */
export const bigAbcdefDiffusion: ModelCode = define(20, ACTION_COLORS);

/**
 * `BigABCDEFModelBW`: the 20 by 20 model drawn in black and white. In the
 * legacy class the black and white draw feature is selected only by commented
 * out code, so the legacy class behaves exactly like `BigABCDEFModel`.
 */
export const bigAbcdefDiffusionBW: ModelCode = define(20, ACTION_GREYS);
