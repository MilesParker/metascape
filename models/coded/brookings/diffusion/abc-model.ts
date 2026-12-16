// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.diffusion.ABCModel and ABCCell (both in ABCModel.java).
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode, int, real } from '@metascape/engine';
import { actionSettings, buildActionModel, matrixABCParameters } from './action-model';
import { ACTION_COLORS } from './action-cell';

/**
 * The ABC diffusion model: three actions, with inherent payoffs that depend on
 * a cell's characteristic (high, medium or low) plus a bonus for how many of
 * the eight neighbors take the action.
 */
export const abcDiffusion = defineModelCode({
  parameters: {
    span: int(10, {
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
    gamma: real(1, {
      min: 0,
      max: 100,
      label: 'Gamma',
      description: 'Weight of the share of neighbors who have taken the action.',
    }),
    ...matrixABCParameters,
  },

  build(root) {
    const { span, beta, gamma } = root.parameters;
    buildActionModel(root, {
      span,
      settings: actionSettings(3, beta, gamma, root.parameters),
      palette: ACTION_COLORS,
      labels: ['A', 'B', 'C'],
      chartColors: ACTION_COLORS,
    });
  },
});
