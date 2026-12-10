// SPDX-License-Identifier: EPL-2.0
import type { Model } from '../types';

/**
 * Conway's Game of Life on a torus. Each cell first counts its live
 * neighbours: a select of them stands on its own, and a set takes its count,
 * an aggregate. Once
 * every cell has counted (rules run one after another across all cells), each
 * cell's count and state flow to whether it lives: born with three, surviving
 * with two or three. So the outcome does not depend on the order cells act in.
 */
export const life: Model = {
  schemaVersion: 4,
  id: 'life',
  label: 'Life',
  description: "Conway's Game of Life on a torus.",
  language: 'typescript',
  attributes: {
    density: {
      type: 'real',
      label: 'Initial density',
      description: 'The chance that a cell is alive at the start.',
      default: 0.3,
      min: 0,
      max: 1,
    },
  },
  acts: { build: { kind: 'build', label: 'Build' } },
  agents: {
    cell: {
      kind: 'agent',
      label: 'Cell',
      pluralLabel: 'Cells',
      attributes: {
        on: { type: 'boolean', label: 'Alive', gatherData: true },
        live: { type: 'integer', label: 'Live neighbours' },
      },
      acts: {
        seed: { kind: 'initialize', label: 'Seed', space: 'world', targets: ['draw'] },
        draw: {
          kind: 'evaluate',
          selected: 'seed',
          function: 'randomUnit',
          targets: ['drawnAlive'],
        },
        drawnAlive: {
          kind: 'query',
          selected: 'seed',
          function: 'lesser',
          inputs: [{ evaluate: 'draw' }, { attribute: 'density' }],
          targets: ['setAlive'],
        },
        setAlive: {
          kind: 'set',
          selected: 'seed',
          attribute: 'cell.on',
          parameter: { constant: 'true' },
        },
        count: { kind: 'rule', label: 'Count', space: 'world', targets: ['neighbors'] },
        neighbors: {
          kind: 'select',
          selected: 'count',
          agent: 'cell',
          space: 'world',
          targets: ['neighborsNeighbor', 'neighborsIdentity', 'neighborsAll'],
        },
        neighborsNeighbor: {
          kind: 'query',
          selected: 'neighbors',
          function: 'neighbor',
          targets: ['neighborsFound'],
        },
        neighborsIdentity: {
          kind: 'query',
          selected: 'neighbors',
          function: 'identity',
          inputs: [{ attribute: 'cell.on' }],
          targets: ['neighborsFound'],
        },
        neighborsAll: {
          kind: 'query',
          selected: 'neighbors',
          function: 'all',
          targets: ['neighborsFound'],
        },
        neighborsFound: {
          kind: 'and',
          selected: 'neighbors',
          targets: ['neighborsCount'],
        },
        neighborsCount: {
          kind: 'evaluate',
          selected: 'neighbors',
          function: 'count',
          targets: ['setCount'],
        },
        setCount: {
          kind: 'set',
          selected: 'count',
          attribute: 'cell.live',
          parameter: { evaluate: 'neighborsCount' },
        },
        update: {
          kind: 'rule',
          label: 'Update',
          space: 'world',
          targets: ['three', 'alive', 'two'],
        },
        three: {
          kind: 'query',
          selected: 'update',
          function: 'equal',
          inputs: [{ attribute: 'cell.live' }, { literal: 3 }],
          targets: ['lives', 'diesEither'],
        },
        alive: {
          kind: 'query',
          selected: 'update',
          function: 'identity',
          inputs: [{ attribute: 'cell.on' }],
          targets: ['survives'],
        },
        two: {
          kind: 'query',
          selected: 'update',
          function: 'equal',
          inputs: [{ attribute: 'cell.live' }, { literal: 2 }],
          targets: ['survives'],
        },
        survives: { kind: 'and', selected: 'update', targets: ['lives', 'diesEither'] },
        lives: { kind: 'or', selected: 'update', targets: ['setOn'] },
        diesEither: { kind: 'or', selected: 'update', targets: ['dies'] },
        dies: { kind: 'not', selected: 'update', targets: ['setOff'] },
        setOn: {
          kind: 'set',
          selected: 'update',
          attribute: 'cell.on',
          parameter: { constant: 'true' },
        },
        setOff: {
          kind: 'set',
          selected: 'update',
          attribute: 'cell.on',
          parameter: { constant: 'false' },
        },
      },
      execution: { randomOrder: false },
      styles: {
        cellStyle: {
          kind: '2d',
          label: 'Cell Style',
          acts: {
            look: { kind: 'rule', space: 'world', targets: ['isAlive'] },
            isAlive: {
              kind: 'query',
              selected: 'look',
              function: 'identity',
              inputs: [{ attribute: 'cell.on' }],
              targets: ['green', 'isDead'],
            },
            isDead: { kind: 'not', selected: 'look', targets: ['dark'] },
            green: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [
                { literal: 0.247, type: 'real' },
                { literal: 0.643, type: 'real' },
                { literal: 0.357, type: 'real' },
              ],
              targets: ['fillGreen'],
            },
            fillGreen: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
            dark: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [
                { literal: 0.094, type: 'real' },
                { literal: 0.11, type: 'real' },
                { literal: 0.133, type: 'real' },
              ],
              targets: ['fillDark'],
            },
            fillDark: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
          },
        },
      },
    },
  },
  spaces: {
    world: {
      kind: 'grid',
      label: 'World',
      borderRule: 'periodic',
      neighborhood: 'moore',
      dimensions: ['width', 'height'],
      cells: 'cell',
      attributes: {
        width: { type: 'integer', label: 'Width', default: 40, min: 3, max: 200 },
        height: { type: 'integer', label: 'Height', default: 40, min: 3, max: 200 },
      },
    },
  },
};
