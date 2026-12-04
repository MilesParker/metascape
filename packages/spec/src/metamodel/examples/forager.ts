// SPDX-License-Identifier: EPL-2.0
import type { RunSpec } from '../../runspec/types';
import type { Model } from '../types';

/**
 * Foragers on a landscape whose patches regrow food. Each period a forager
 * moves to the free neighbouring patch with the most food if that beats its
 * own, eats everything there, pays its metabolism, splits its energy with a
 * child on a free neighbouring patch once it has enough, and dies with no
 * energy left. Now and then a newcomer arrives on an empty patch.
 */
export const forager: Model = {
  schemaVersion: 3,
  id: 'foragers',
  label: 'Foragers',
  description: 'Movement, eating, reproduction and death on a regrowing landscape.',
  language: 'typescript',
  attributes: {
    foragers: { type: 'integer', label: 'Initial foragers', default: 120, min: 0 },
    maxFood: { type: 'real', label: 'Food capacity', default: 5, min: 0.1 },
    regrow: { type: 'real', label: 'Regrowth per period', default: 0.25, min: 0 },
    metabolism: { type: 'real', label: 'Metabolism', default: 1, min: 0 },
    birthEnergy: { type: 'real', label: 'Energy to reproduce', default: 20, min: 1 },
    immigration: { type: 'real', label: 'Immigration', default: 0.0002, min: 0, max: 1 },
  },
  acts: {
    build: { kind: 'build', label: 'Build', targets: ['createForagers'] },
    createForagers: {
      kind: 'create',
      label: 'Create Foragers',
      selected: 'build',
      agent: 'forager',
      agentCount: { attribute: 'foragers' },
    },
  },
  agents: {
    patch: {
      kind: 'agent',
      label: 'Patch',
      pluralLabel: 'Patches',
      attributes: { food: { type: 'real', label: 'Food', gatherData: true } },
      acts: {
        initialize: {
          kind: 'initialize',
          label: 'Initialize',
          space: 'land',
          targets: ['initialFood'],
        },
        initialFood: {
          kind: 'evaluate',
          selected: 'initialize',
          function: 'randomInRange',
          inputs: [{ literal: 0, type: 'real' }, { attribute: 'maxFood' }],
          targets: ['setInitialFood'],
        },
        setInitialFood: {
          kind: 'set',
          selected: 'initialize',
          attribute: 'patch.food',
          parameter: { evaluate: 'initialFood' },
        },
        regrow: { kind: 'rule', label: 'Regrow', space: 'land', targets: ['grown'] },
        grown: {
          kind: 'evaluate',
          selected: 'regrow',
          function: 'add',
          inputs: [{ attribute: 'patch.food' }, { attribute: 'regrow' }],
          targets: ['capped'],
        },
        capped: {
          kind: 'evaluate',
          selected: 'regrow',
          function: 'min',
          inputs: [{ evaluate: 'grown' }, { attribute: 'maxFood' }],
          targets: ['setFood'],
        },
        setFood: {
          kind: 'set',
          selected: 'regrow',
          attribute: 'patch.food',
          parameter: { evaluate: 'capped' },
        },
        immigrate: { kind: 'rule', label: 'Immigrate', space: 'land', targets: ['draw'] },
        draw: {
          kind: 'evaluate',
          selected: 'immigrate',
          function: 'randomUnit',
          targets: ['arrives'],
        },
        arrives: {
          kind: 'query',
          selected: 'immigrate',
          function: 'lesser',
          inputs: [{ evaluate: 'draw' }, { attribute: 'immigration' }],
          targets: ['landing'],
        },
        landing: {
          kind: 'select',
          selected: 'immigrate',
          agent: 'patch',
          space: 'land',
          targets: ['newcomer'],
          where: [{ function: 'here' }, { function: 'available' }],
        },
        newcomer: {
          kind: 'create',
          label: 'Newcomer',
          selected: 'landing',
          agent: 'forager',
          targets: ['arrive'],
        },
        arrive: { kind: 'move', selected: 'newcomer', destination: 'landing' },
      },
      styles: {
        patchStyle: {
          kind: '2d',
          label: 'Patch Style',
          acts: {
            look: { kind: 'rule', space: 'land', targets: ['ripeness'] },
            ripeness: {
              kind: 'evaluate',
              selected: 'look',
              function: 'div',
              inputs: [{ attribute: 'patch.food' }, { attribute: 'maxFood' }],
              targets: ['redShift', 'greenShift', 'blueShift'],
            },
            redShift: {
              kind: 'evaluate',
              selected: 'look',
              function: 'mul',
              inputs: [{ evaluate: 'ripeness' }, { literal: 0.706, type: 'real' }],
              targets: ['red'],
            },
            greenShift: {
              kind: 'evaluate',
              selected: 'look',
              function: 'mul',
              inputs: [{ evaluate: 'ripeness' }, { literal: 0.294, type: 'real' }],
              targets: ['green'],
            },
            blueShift: {
              kind: 'evaluate',
              selected: 'look',
              function: 'mul',
              inputs: [{ evaluate: 'ripeness' }, { literal: 0.521, type: 'real' }],
              targets: ['blue'],
            },
            red: {
              kind: 'evaluate',
              selected: 'look',
              function: 'sub',
              inputs: [{ literal: 0.953, type: 'real' }, { evaluate: 'redShift' }],
              targets: ['color'],
            },
            green: {
              kind: 'evaluate',
              selected: 'look',
              function: 'sub',
              inputs: [{ literal: 0.937, type: 'real' }, { evaluate: 'greenShift' }],
              targets: ['color'],
            },
            blue: {
              kind: 'evaluate',
              selected: 'look',
              function: 'sub',
              inputs: [{ literal: 0.878, type: 'real' }, { evaluate: 'blueShift' }],
              targets: ['color'],
            },
            color: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [{ evaluate: 'red' }, { evaluate: 'green' }, { evaluate: 'blue' }],
              targets: ['fill'],
            },
            fill: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
          },
        },
      },
    },
    forager: {
      kind: 'agent',
      label: 'Forager',
      pluralLabel: 'Foragers',
      attributes: {
        energy: { type: 'real', label: 'Energy', gatherData: true },
        age: { type: 'integer', label: 'Age', gatherData: true },
      },
      acts: {
        initialize: {
          kind: 'initialize',
          label: 'Initialize',
          space: 'land',
          targets: ['freePatch', 'initialEnergy'],
        },
        freePatch: {
          kind: 'select',
          selected: 'initialize',
          agent: 'patch',
          space: 'land',
          targets: ['settle'],
          where: [{ function: 'available' }],
        },
        settle: { kind: 'move', selected: 'initialize', destination: 'freePatch' },
        initialEnergy: {
          kind: 'evaluate',
          selected: 'initialize',
          function: 'randomInRange',
          inputs: [
            { literal: 2, type: 'real' },
            { literal: 10, type: 'real' },
          ],
          targets: ['setInitialEnergy'],
        },
        setInitialEnergy: {
          kind: 'set',
          selected: 'initialize',
          attribute: 'forager.energy',
          parameter: { evaluate: 'initialEnergy' },
        },
        live: {
          kind: 'rule',
          label: 'Live',
          space: 'land',
          targets: ['current', 'site', 'hungrier', 'older', 'rich', 'exhausted'],
        },
        current: {
          kind: 'select',
          selected: 'live',
          agent: 'patch',
          space: 'land',
          targets: ['best'],
          where: [{ function: 'here' }],
        },
        best: {
          kind: 'select',
          selected: 'live',
          agent: 'patch',
          space: 'land',
          targets: ['moveToBest'],
          where: [
            { function: 'neighbor' },
            { function: 'available' },
            {
              function: 'greater',
              inputs: [
                { attribute: 'patch.food' },
                { attribute: 'patch.food', selected: 'current' },
              ],
            },
          ],
          take: { maximize: { attribute: 'patch.food' } },
        },
        moveToBest: { kind: 'move', selected: 'live', destination: 'best' },
        site: {
          kind: 'select',
          selected: 'live',
          agent: 'patch',
          space: 'land',
          targets: ['fed', 'eaten'],
          where: [{ function: 'here' }],
        },
        fed: {
          kind: 'evaluate',
          selected: 'live',
          function: 'add',
          inputs: [{ attribute: 'forager.energy' }, { attribute: 'patch.food', selected: 'site' }],
          targets: ['setFed'],
        },
        setFed: {
          kind: 'set',
          selected: 'live',
          attribute: 'forager.energy',
          parameter: { evaluate: 'fed' },
        },
        eaten: {
          kind: 'set',
          selected: 'site',
          attribute: 'patch.food',
          parameter: { constant: 'zero' },
        },
        hungrier: {
          kind: 'evaluate',
          selected: 'live',
          function: 'sub',
          inputs: [{ attribute: 'forager.energy' }, { attribute: 'metabolism' }],
          targets: ['setHungrier'],
        },
        setHungrier: {
          kind: 'set',
          selected: 'live',
          attribute: 'forager.energy',
          parameter: { evaluate: 'hungrier' },
        },
        older: {
          kind: 'evaluate',
          selected: 'live',
          function: 'increment',
          inputs: [{ attribute: 'forager.age' }],
          targets: ['setOlder'],
        },
        setOlder: {
          kind: 'set',
          selected: 'live',
          attribute: 'forager.age',
          parameter: { evaluate: 'older' },
        },
        rich: {
          kind: 'query',
          selected: 'live',
          function: 'greater',
          inputs: [{ attribute: 'forager.energy' }, { attribute: 'birthEnergy' }],
          targets: ['birthplace'],
        },
        birthplace: {
          kind: 'select',
          selected: 'live',
          agent: 'patch',
          space: 'land',
          targets: ['child'],
          where: [{ function: 'neighbor' }, { function: 'available' }],
        },
        child: {
          kind: 'create',
          label: 'Child',
          selected: 'birthplace',
          agent: 'forager',
          targets: ['born', 'half'],
        },
        born: { kind: 'move', selected: 'child', destination: 'birthplace' },
        half: {
          kind: 'evaluate',
          selected: 'live',
          function: 'div',
          inputs: [{ attribute: 'forager.energy' }, { literal: 2, type: 'real' }],
          targets: ['setChildEnergy', 'setParentEnergy'],
        },
        setChildEnergy: {
          kind: 'set',
          selected: 'child',
          attribute: 'forager.energy',
          parameter: { evaluate: 'half' },
        },
        setParentEnergy: {
          kind: 'set',
          selected: 'live',
          attribute: 'forager.energy',
          parameter: { evaluate: 'half' },
        },
        exhausted: {
          kind: 'query',
          selected: 'live',
          function: 'lesserorEqual',
          inputs: [{ attribute: 'forager.energy' }, { constant: 'zero' }],
          targets: ['starve'],
        },
        starve: { kind: 'die', selected: 'live' },
      },
      styles: {
        foragerStyle: {
          kind: '2d',
          label: 'Forager Style',
          acts: {
            look: { kind: 'rule', space: 'land', targets: ['purple'] },
            purple: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [
                { literal: 0.541, type: 'real' },
                { literal: 0.388, type: 'real' },
                { literal: 0.824, type: 'real' },
              ],
              targets: ['oval'],
            },
            oval: { kind: 'evaluate', selected: 'look', function: 'shapeOval', targets: ['fill'] },
            fill: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
          },
        },
      },
    },
  },
  spaces: {
    land: {
      kind: 'grid',
      label: 'Land',
      neighborhood: 'vonNeumann',
      dimensions: ['width', 'height'],
      cells: 'patch',
      occupants: ['forager'],
      attributes: {
        width: { type: 'integer', label: 'Width', default: 40, min: 5, max: 200 },
        height: { type: 'integer', label: 'Height', default: 40, min: 5, max: 200 },
      },
    },
  },
};

/** The Foragers' run: it stops once no forager is left (R24, proposed). */
export const foragerRun: RunSpec = {
  schemaVersion: 1,
  id: 'foragers',
  model: 'foragers',
  stopWhen: [{ measure: 'count', agent: 'forager', min: 0, max: 0 }],
};
