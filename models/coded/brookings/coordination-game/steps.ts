// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: edu.brook.manual.model1 to model5, CoordinationGame.
// Original: Copyright 1998-2007 The Brookings Institution, with revisions by Metascape LLC, and others.
// All rights reserved. Used under the BSD license in LICENSES/brookings-models-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { defineModelCode, int } from '@metascape/engine';
import { buildCoordinationGame, type GameParameters, type StepConfig } from './coordination-game';

const nPlayers = int(100, {
  min: 1,
  max: 900,
  label: 'Players',
  description: 'Number of players, placed on distinct cells of a 30 x 30 lattice.',
});
const redScore = int(1, {
  min: 0,
  max: 10,
  label: 'Red score',
  description: 'Payoff to a player who meets a partner of the same colour, red.',
});
const blueScore = int(1, {
  min: 0,
  max: 10,
  label: 'Blue score',
  description: 'Payoff to a player who meets a partner of the same colour, blue.',
});
const error = int(0, {
  min: 0,
  max: 100,
  label: 'Error (%)',
  description:
    'Chance in about 101 that a player picks a colour at random instead of revising by the rule.',
});

const defaults: GameParameters = {
  nPlayers: 100,
  redScore: 1,
  blueScore: 1,
  error: 0,
  turnsToDie: 5,
  repScore: 5,
  minDieScore: 3,
};

function config(overrides: Partial<StepConfig>): StepConfig {
  return { revision: 'none', demography: false, friends: false, payoff: true, ...overrides };
}

/** Step 1: imitate the best-scoring neighbor. */
export const step1 = defineModelCode({
  parameters: { nPlayers, redScore, blueScore } as const,
  build(root) {
    buildCoordinationGame(
      root,
      { ...defaults, ...root.parameters },
      config({ revision: 'imitate-neighbors', payoff: false }),
    );
  },
});

/** Step 2: step 1 with mistakes, and a payoff chart. */
export const step2 = defineModelCode({
  parameters: { nPlayers, redScore, blueScore, error } as const,
  build(root) {
    buildCoordinationGame(
      root,
      { ...defaults, ...root.parameters },
      config({ revision: 'imitate-neighbors' }),
    );
  },
});

/** Step 3: best reply to recent partners instead of imitation. */
export const step3 = defineModelCode({
  parameters: { nPlayers, redScore, blueScore, error } as const,
  build(root) {
    buildCoordinationGame(
      root,
      { ...defaults, ...root.parameters },
      config({ revision: 'best-reply' }),
    );
  },
});

/** Step 4: no revision, but players reproduce and die. */
export const step4 = defineModelCode({
  parameters: {
    nPlayers,
    redScore,
    blueScore,
    turnsToDie: int(5, {
      min: 0,
      max: 1000,
      label: 'Turns to die',
      description: 'Plays a player needs before it can die of a low score.',
    }),
    repScore: int(5, {
      min: 0,
      max: 100,
      label: 'Reproduction score',
      description: 'A player reproduces when its recent score equals this exactly.',
    }),
    minDieScore: int(3, {
      min: -100,
      max: 100,
      label: 'Minimum score to survive',
      description: 'A player with a recent score at or below this dies, once it has played enough.',
    }),
  } as const,
  build(root) {
    buildCoordinationGame(root, { ...defaults, ...root.parameters }, config({ demography: true }));
  },
});

/** Step 5: imitate a fixed network of friends rather than neighbors. */
export const step5 = defineModelCode({
  parameters: { nPlayers, redScore, blueScore, error } as const,
  build(root) {
    buildCoordinationGame(
      root,
      { ...defaults, ...root.parameters },
      config({ revision: 'imitate-friends', friends: true }),
    );
  },
});
