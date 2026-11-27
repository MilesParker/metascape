// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// The value methods of the Emergence of Firms suite (models/mscape/brookings/firms), ported by hand
// from Ascape 5.6.1: edu.brook.firms.UtilityFunction and the golden-section search it inherits,
// org.ascape.util.Function.maximize, by way of the coded port in models/coded/brookings/firms
// (R21, docs/methods.md).
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
//
// The model's acts choose the firms an employee weighs and read what the search needs from them;
// these functions only compute. Both are pure.
import { defineValueMethod } from '@metascape/spec';

/** Tau "magic" number, about 1.61803 (legacy `Function.tau`). */
const TAU = (1 + Math.sqrt(5)) / 2;
/** Large end of the golden section, about 0.61803 (legacy `sectLarge`). */
const SECT_LARGE = TAU - 1;
/** Small end of the golden section, about 0.38197 (legacy `sectSmall`). */
const SECT_SMALL = 1 - SECT_LARGE;
/** Desired resolution of the maximization (legacy `resolution`). */
const RESOLUTION = 0.01;

/** The inputs that say whose utility, in what firm. */
interface Firm {
  /** The employee's preference for income (inversely, for leisure). */
  readonly theta: number;
  /** The total effort of the firm's other members (legacy `baseEffort`). */
  readonly othersEffort: number;
  /** The number of the firm's other members (legacy `baseSize`). */
  readonly othersSize: number;
  /** The economy of scale factor. */
  readonly sigma: number;
  /** The exponent of the economy of scale. */
  readonly beta: number;
}

/** Output as a function of a firm's total effort (legacy `UtilityFunction.output`). */
const output = (effort: number, sigma: number, beta: number) =>
  effort + sigma * Math.pow(effort, beta);

/**
 * The employee's utility for an effort level in a firm (legacy `UtilityFunction.solveFor`): its
 * share of the firm's output, to the power of its preference for income, times its leisure, to the
 * power of its preference for leisure.
 */
const solveFor = (firm: Firm, e: number) =>
  Math.pow(
    output(firm.othersEffort + e, firm.sigma, firm.beta) / (firm.othersSize + 1),
    firm.theta,
  ) * Math.pow(1 - e, 1 - firm.theta);

/**
 * Golden-section search for the effort in [0, 1] with the highest utility, assuming the utility is
 * unimodal (legacy `Function.maximize`, after Press et al., Numerical Recipes, 10.1, but not its
 * implementation). Ported step by step, including its bookkeeping of the two probe values. Both are
 * worked out again at the start of each pass, so what a pass does with them matters only after the
 * last: the result is the probe whose value is higher, and where a pass moves `x3` up, the values it
 * keeps are the old `f3` (as `f2`) and the utility at the new `x2` (as `f3`), not the utilities at
 * the new probes. That is the legacy model's own behaviour, kept as the coded port keeps it.
 */
function maximize(firm: Firm): number {
  let x1 = 0.0;
  let x2 = SECT_SMALL;
  let x3 = SECT_LARGE;
  let x4 = 1.0;
  let f2 = 0.0;
  let f3 = 0.0;
  let gap = 1.0;
  while (gap > RESOLUTION) {
    f2 = solveFor(firm, x2);
    f3 = solveFor(firm, x3);
    if (f2 < f3) {
      const gap1 = x3 - x2;
      const gap2 = x4 - x3;
      x1 = x2;
      if (gap1 > gap2) {
        x2 = x3 - gap1 * SECT_SMALL;
        f2 = solveFor(firm, x2);
        gap = gap1;
      } else {
        x2 = x3;
        x3 = x2 + gap2 * SECT_SMALL;
        f2 = f3;
        f3 = solveFor(firm, x2);
        gap = gap2;
      }
    } else {
      const gap1 = x2 - x1;
      const gap2 = x3 - x2;
      x4 = x3;
      if (gap1 > gap2) {
        x3 = x2;
        x2 = x3 - gap1 * SECT_SMALL;
        f2 = solveFor(firm, x2);
        gap = gap1;
      } else {
        x3 = x2 + gap2 * SECT_SMALL;
        f2 = f3;
        f3 = solveFor(firm, x2);
        gap = gap2;
      }
    }
  }
  return f2 > f3 ? x2 : x3;
}

const inputs = {
  theta: {
    type: 'real',
    label: 'Theta',
    description: "The employee's preference for income (inversely, for leisure), from 0 to 1.",
  },
  othersEffort: {
    type: 'real',
    label: "Others' effort",
    description: "The total effort of the firm's other members: 0 for a new firm.",
  },
  othersSize: {
    type: 'integer',
    label: "Others' number",
    description: "The number of the firm's other members: 0 for a new firm.",
  },
  sigma: { type: 'real', label: 'Sigma', description: 'The economy of scale factor.' },
  beta: { type: 'real', label: 'Beta', description: 'The exponent of the economy of scale.' },
} as const;

/** The effort an employee would choose in a firm: the golden-section search of its utility. */
export const bestEffort = defineValueMethod(
  {
    label: 'Best effort',
    description:
      "The effort in [0, 1] with the highest utility for an employee in a firm, given the other members' effort and number and the returns to scale: the legacy golden-section search (org.ascape.util.Function.maximize), to a resolution of 0.01, with its bookkeeping of the probe values.",
    inputs,
    output: 'real',
  },
  (firm) => maximize(firm),
);

/** The utility an employee would have in a firm, at an effort. */
export const effortUtility = defineValueMethod(
  {
    label: 'Utility of effort',
    description:
      "An employee's utility for an effort in a firm (legacy UtilityFunction.solveFor): ((output of the others' effort and its own) / (others + 1)) ^ theta × (1 − effort) ^ (1 − theta), where output(e) = e + sigma × e ^ beta.",
    inputs: {
      theta: inputs.theta,
      effort: {
        type: 'real',
        label: 'Effort',
        description: "The employee's own effort, from 0 to 1.",
      },
      othersEffort: inputs.othersEffort,
      othersSize: inputs.othersSize,
      sigma: inputs.sigma,
      beta: inputs.beta,
    },
    output: 'real',
  },
  ({ effort, ...firm }) => solveFor(firm, effort),
);
