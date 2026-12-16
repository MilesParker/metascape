// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.classes.BargainingModelOne, BargainingModelTwo,
// BargainingModelPeyton, Figure2, Figure3, Figure6, Figure7, Figure8, Figure9.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { bargainingModel, type BargainingVariant } from './bargaining';

const base: BargainingVariant = {
  kind: 'untagged',
  minimumMemorySize: 20,
  maximumMemorySize: 100,
  randomStrategyProbability: 0.1,
  lowPayoff: 0.3,
  mediumPayoff: 0.5,
  highPayoff: 0.7,
};
const fixedMemory = { minimumMemorySize: 20, maximumMemorySize: 20 } as const;
const tagged: BargainingVariant = { ...base, kind: 'tagged' };
const figure6: BargainingVariant = {
  ...tagged,
  ...fixedMemory,
  randomStrategyProbability: 0.05,
  startRule: 'none',
};

const declare = (variant: BargainingVariant) => bargainingModel({ variant });

/** Untagged agents with memories of 20 to 100 encounters. */
export const classesModelOne = declare(base);

/** Paper figure 2: every agent remembers exactly 20 encounters. */
export const classesFigure2 = declare({ ...base, ...fixedMemory });

/** Paper figure 3: as figure 2, with initial memories holding only low and high demands. */
export const classesFigure3 = declare({ ...base, ...fixedMemory, highLowStart: true });

/** Two randomly tagged groups that remember and treat each other's tags separately. */
export const classesModelTwo = declare(tagged);

/** Paper figure 6: two tagged groups, memories of 20, 5% random demands, random initial memories. */
export const classesFigure6 = declare(figure6);

/** Paper figure 7: figure 6 with light agents starting with only low and high memories of their own group. */
export const classesFigure7 = declare({ ...figure6, startRule: 'lightIntraHighLow' });

/** Paper figure 8: 20% random demands; light agents start expecting low from the other group, dark agents high. */
export const classesFigure8 = declare({
  ...figure6,
  randomStrategyProbability: 0.2,
  startRule: 'lightInterLowDarkInterHigh',
});

/** Paper figure 9: figure 8's start combined with figure 7's, at 5% random demands. */
export const classesFigure9 = declare({
  ...figure6,
  startRule: 'lightInterLowIntraHighLowDarkInterHigh',
});

/** Tagged agents that must coordinate: a demand pays only against a complementary one. */
export const classesPeyton = declare({
  ...tagged,
  kind: 'peyton',
  lowPayoff: 0.1,
  mediumPayoff: 0.3,
  highPayoff: 0.5,
});
