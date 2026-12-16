// SPDX-License-Identifier: EPL-2.0 AND BSD-3-Clause
//
// Ported to Metascape from Ascape 5.6.1: org.ascape.examples.bionland.Model_A, Model_B, Model_C, Model_D,
// Model_E, Model_F, Model_G, Model_H, Model_I, Model_J, Model_K, Model_L, Model_M, Model_P, Model,
// ModelData, ModelData_N and ModelData_O.
// Original: Copyright 1998-2007 The Brookings Institution, NuTech Solutions,Inc., Metascape LLC, and contributors.
// All rights reserved. Used under the BSD license in LICENSES/ascape-license.txt.
// This port: Copyright (c) 2026 Miles Parker and contributors, under EPL-2.0.
import { latticeModel, type LatticeConfig } from './lattice-model';

/**
 * Step A: a bare 25 x 25 Moore lattice with 100 bions placed at random.
 * Every later step is written as the earlier one plus the few settings it changes.
 */
const configA: LatticeConfig = {
  kind: 'moore',
  width: 25,
  height: 25,
  territoryName: 'Bionland',
  species: 'one',
  singleCount: 100,
  density: 0.28,
  tiles: 'green',
  walk: false,
  vision: 'none',
  move: 'none',
  consume: 'none',
  tileEnergy: false,
  storedEnergy: false,
  gainParameter: false,
  diffusion: 'none',
  energyStats: false,
  full: false,
  occupantShape: 'square',
  densityKey: 'initialPopulationDensity',
  visionKeys: ['minimumVision', 'maximumVision'],
  gainKey: 'bionEnergyGain',
};

const step = (previous: LatticeConfig, changes: Partial<LatticeConfig>): LatticeConfig => ({
  ...previous,
  ...changes,
});

const configB = step(configA, { walk: true, tiles: 'lightGray' });

const configC = step(configB, { species: 'three', tiles: 'black' });

const configD = step(configC, { vision: 'range', move: 'avoid' });

const configE = step(configD, { tiles: 'mixed', tileEnergy: true, consume: 'others' });

const configF = step(configE, { occupantShape: 'circle' });

const configG = step(configF, { storedEnergy: true, vision: 'fixed' });

const configH = step(configG, { move: 'energy', gainParameter: true });

const configI = step(configH, { energyStats: true });

const configJ = step(configI, { diffusion: 'average', occupantShape: 'square' });

const configK = step(configJ, { diffusion: 'parameterized', occupantShape: 'circle' });

const configL = step(configK, { kind: 'vonNeumann' });

const configM = step(configL, { kind: 'moore' });

const configP = step(configM, { kind: 'ring', width: 190, height: 1, density: 0.1, tiles: 'pure' });

/** The full model: Step P's ring with its rules rewritten and tuned. */
const configFull = step(configP, {
  density: 0.28,
  tiles: 'mixed',
  territoryName: 'Map',
  walk: false,
  vision: 'range',
  consume: 'prey',
  full: true,
  densityKey: 'populationDensity',
  visionKeys: ['minVision', 'maxVision'],
  gainKey: 'energyGain',
});

const configDataFull = step(configFull, { stopPeriod: 50 });

const configDataN = step(configM, { width: 10, height: 10, stopPeriod: 2000 });

const configDataO = step(configM, { width: 10, height: 10, stopPeriod: 500 });

/** Step configurations, for tests that want to vary one. */
export const stepConfigs = {
  a: configA,
  b: configB,
  c: configC,
  d: configD,
  e: configE,
  f: configF,
  g: configG,
  h: configH,
  i: configI,
  j: configJ,
  k: configK,
  l: configL,
  m: configM,
  p: configP,
  full: configFull,
} as const;

/** Step A: a bare lattice with randomly placed bions. */
export const stepA = latticeModel(configA);
/** Step B: bions random-walk. */
export const stepB = latticeModel(configB);
/** Step C: three species. */
export const stepC = latticeModel(configC);
/** Step D: vision and moving away. */
export const stepD = latticeModel(configD);
/** Step E: tile energy. */
export const stepE = latticeModel(configE);
/** Step F: ball images. */
export const stepF = latticeModel(configF);
/** Step G: stored energy, fission and death. */
export const stepG = latticeModel(configG);
/** Step H: following energy gradients. */
export const stepH = latticeModel(configH);
/** Step I: statistics. */
export const stepI = latticeModel(configI);
/** Step J: diffusion. */
export const stepJ = latticeModel(configJ);
/** Step K: parameterized diffusion. */
export const stepK = latticeModel(configK);
/** Step L: von Neumann lattice. */
export const stepL = latticeModel(configL);
/** Step M: Moore lattice with energy rings. */
export const stepM = latticeModel(configM);
/** Step P: a one-dimensional ring. */
export const stepP = latticeModel(configP);
/** The full Bionland model. */
export const fullModel = latticeModel(configFull);
/** The full model, stopping at period 50. */
export const dataRunFull = latticeModel(configDataFull);
/** Step M on a 10 x 10 lattice, stopping at period 2000. */
export const dataRunN = latticeModel(configDataN);
/** Step M on a 10 x 10 lattice, stopping at period 500. */
export const dataRunO = latticeModel(configDataO);
