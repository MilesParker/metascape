// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.retirement.Population, Person.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode, int, real } from '@metascape/engine';
import { buildPopulation } from './person';

/** Parameters shared by all three retirement models. */
export const commonParameters = {
  retirementEligibilityAge: int(65, {
    min: 50,
    max: 100,
    label: 'Retirement eligibility age',
    description: 'Persons may retire from this age on.',
  }),
  fractionRational: real(0.1, {
    min: 0,
    max: 1,
    label: 'Fraction rational',
    description: 'Share of persons who retire as soon as they are eligible.',
  }),
  fractionRandom: real(0.05, {
    min: 0,
    max: 1,
    label: 'Fraction random',
    description: 'Share of persons who, once eligible, retire with probability one half each year.',
  }),
} as const;

/** The parameters of the models with random social networks. */
export const networkParameters = {
  minNetworkSize: int(10, {
    min: 1,
    max: 100,
    label: 'Minimum network size',
    description: 'Smallest number of people in a person’s social network.',
  }),
  maxNetworkSize: int(25, {
    min: 1,
    max: 100,
    label: 'Maximum network size',
    description: 'Largest number of people in a person’s social network.',
  }),
  ...commonParameters,
} as const;

/** Retirement timing with random, age-local social networks. */
export const population = defineModelCode({
  parameters: networkParameters,
  build(root) {
    buildPopulation(root, root.parameters, 'random-by-age');
  },
});
