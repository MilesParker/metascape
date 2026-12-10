// SPDX-License-Identifier: EPL-2.0
import type { RunSpec } from '../../runspec/types';
import type { Model } from '../types';

/**
 * Schelling's segregation model. Residents of two groups are unhappy when too
 * small a share of their neighbours belong to their own group, and unhappy
 * residents move to a random free site. Each resident counts its neighbours
 * and those of them in its own group, each the count (an aggregate) of a
 * select; the share is one over the other.
 */
export const schelling: Model = {
  schemaVersion: 4,
  id: 'schelling',
  label: 'Schelling segregation',
  description: 'Mild preferences for similar neighbours produce strong segregation.',
  language: 'typescript',
  attributes: {
    density: {
      type: 'real',
      label: 'Density',
      description: 'The share of sites with a resident.',
      default: 0.85,
      min: 0,
      max: 0.99,
    },
    ratio: { type: 'real', label: 'Share of red', default: 0.5, min: 0, max: 1 },
    tolerance: {
      type: 'real',
      label: 'Wanted share of similar neighbours',
      default: 0.3,
      min: 0,
      max: 1,
    },
  },
  acts: {
    build: { kind: 'build', label: 'Build', targets: ['sites'] },
    sites: {
      kind: 'evaluate',
      selected: 'build',
      function: 'mul',
      inputs: [{ attribute: 'town.width' }, { attribute: 'town.height' }],
      targets: ['occupied'],
    },
    occupied: {
      kind: 'evaluate',
      selected: 'build',
      function: 'mul',
      inputs: [{ attribute: 'density' }, { evaluate: 'sites' }],
      targets: ['residentCount'],
    },
    residentCount: {
      kind: 'evaluate',
      selected: 'build',
      function: 'floor',
      inputs: [{ evaluate: 'occupied' }],
      targets: ['createResidents'],
    },
    createResidents: {
      kind: 'create',
      label: 'Create Residents',
      selected: 'build',
      agent: 'resident',
      agentCount: { evaluate: 'residentCount' },
    },
  },
  agents: {
    site: {
      kind: 'agent',
      label: 'Site',
      pluralLabel: 'Sites',
      acts: {},
      styles: {
        siteStyle: {
          kind: '2d',
          label: 'Site Style',
          acts: {
            look: { kind: 'rule', space: 'town', targets: ['paper'] },
            paper: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [
                { literal: 0.957, type: 'real' },
                { literal: 0.945, type: 'real' },
                { literal: 0.918, type: 'real' },
              ],
              targets: ['fill'],
            },
            fill: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
          },
        },
      },
    },
    resident: {
      kind: 'agent',
      label: 'Resident',
      pluralLabel: 'Residents',
      attributes: {
        group: {
          type: 'state',
          label: 'Group',
          options: { red: { label: 'Red' }, blue: { label: 'Blue' } },
          defaultOption: 'red',
          gatherData: true,
        },
        similar: { type: 'real', label: 'Share of similar neighbours', gatherData: true },
        happy: { type: 'boolean', label: 'Happy', gatherData: true },
        neighbors: { type: 'integer', label: 'Neighbours' },
        same: { type: 'real', label: 'Neighbours in the same group' },
      },
      acts: {
        initialize: {
          kind: 'initialize',
          label: 'Initialize',
          space: 'town',
          targets: ['freeSite', 'draw'],
        },
        freeSite: {
          kind: 'select',
          selected: 'initialize',
          agent: 'site',
          space: 'town',
          targets: ['freeSiteAvailable'],
        },
        freeSiteAvailable: {
          kind: 'query',
          selected: 'freeSite',
          function: 'available',
          targets: ['settle'],
        },
        settle: { kind: 'move', selected: 'initialize', destination: 'freeSite' },
        draw: {
          kind: 'evaluate',
          selected: 'initialize',
          function: 'randomUnit',
          targets: ['drawnRed'],
        },
        drawnRed: {
          kind: 'query',
          selected: 'initialize',
          function: 'lesser',
          inputs: [{ evaluate: 'draw' }, { attribute: 'ratio' }],
          targets: ['setRed', 'drawnBlue'],
        },
        drawnBlue: { kind: 'not', selected: 'initialize', targets: ['setBlue'] },
        setRed: {
          kind: 'set',
          selected: 'initialize',
          attribute: 'resident.group',
          parameter: { option: 'resident.group.red' },
        },
        setBlue: {
          kind: 'set',
          selected: 'initialize',
          attribute: 'resident.group',
          parameter: { option: 'resident.group.blue' },
        },
        assess: {
          kind: 'rule',
          label: 'Assess',
          space: 'town',
          targets: ['others', 'sameGroup', 'anyNeighbors'],
        },
        others: {
          kind: 'select',
          selected: 'assess',
          agent: 'resident',
          space: 'town',
          targets: ['othersNeighbor', 'othersAll'],
        },
        othersNeighbor: {
          kind: 'query',
          selected: 'others',
          function: 'neighbor',
          targets: ['othersFound'],
        },
        othersAll: {
          kind: 'query',
          selected: 'others',
          function: 'all',
          targets: ['othersFound'],
        },
        othersFound: {
          kind: 'and',
          selected: 'others',
          targets: ['othersCount'],
        },
        sameGroup: {
          kind: 'select',
          selected: 'assess',
          agent: 'resident',
          space: 'town',
          targets: ['sameGroupNeighbor', 'sameGroupEqual', 'sameGroupAll'],
        },
        sameGroupNeighbor: {
          kind: 'query',
          selected: 'sameGroup',
          function: 'neighbor',
          targets: ['sameGroupFound'],
        },
        sameGroupEqual: {
          kind: 'query',
          selected: 'sameGroup',
          function: 'equal',
          inputs: [
            { attribute: 'resident.group' },
            { attribute: 'resident.group', selected: 'assess' },
          ],
          targets: ['sameGroupFound'],
        },
        sameGroupAll: {
          kind: 'query',
          selected: 'sameGroup',
          function: 'all',
          targets: ['sameGroupFound'],
        },
        sameGroupFound: {
          kind: 'and',
          selected: 'sameGroup',
          targets: ['sameGroupCount'],
        },
        othersCount: {
          kind: 'evaluate',
          selected: 'others',
          function: 'count',
          targets: ['setNeighbors'],
        },
        sameGroupCount: {
          kind: 'evaluate',
          selected: 'sameGroup',
          function: 'count',
          targets: ['setSame'],
        },
        setNeighbors: {
          kind: 'set',
          selected: 'assess',
          attribute: 'resident.neighbors',
          parameter: { evaluate: 'othersCount' },
        },
        setSame: {
          kind: 'set',
          selected: 'assess',
          attribute: 'resident.same',
          parameter: { evaluate: 'sameGroupCount' },
        },
        anyNeighbors: {
          kind: 'query',
          selected: 'assess',
          function: 'greater',
          inputs: [{ attribute: 'resident.neighbors' }, { literal: 0 }],
          targets: ['share', 'noNeighbors'],
        },
        share: {
          kind: 'evaluate',
          selected: 'assess',
          function: 'div',
          inputs: [{ attribute: 'resident.same' }, { attribute: 'resident.neighbors' }],
          targets: ['setSimilar'],
        },
        setSimilar: {
          kind: 'set',
          selected: 'assess',
          attribute: 'resident.similar',
          parameter: { evaluate: 'share' },
        },
        noNeighbors: { kind: 'not', selected: 'assess', targets: ['clearSimilar'] },
        clearSimilar: {
          kind: 'set',
          selected: 'assess',
          attribute: 'resident.similar',
          parameter: { constant: 'zero' },
        },
        move: { kind: 'rule', label: 'Move', space: 'town', targets: ['alone', 'content'] },
        alone: {
          kind: 'query',
          selected: 'move',
          function: 'equal',
          inputs: [{ attribute: 'resident.neighbors' }, { literal: 0 }],
          targets: ['happy', 'unhappyEither'],
        },
        content: {
          kind: 'query',
          selected: 'move',
          function: 'greaterorEqual',
          inputs: [{ attribute: 'resident.similar' }, { attribute: 'tolerance' }],
          targets: ['happy', 'unhappyEither'],
        },
        happy: { kind: 'or', selected: 'move', targets: ['setHappy'] },
        unhappyEither: { kind: 'or', selected: 'move', targets: ['unhappy'] },
        unhappy: { kind: 'not', selected: 'move', targets: ['setUnhappy', 'newSite'] },
        setHappy: {
          kind: 'set',
          selected: 'move',
          attribute: 'resident.happy',
          parameter: { constant: 'true' },
        },
        setUnhappy: {
          kind: 'set',
          selected: 'move',
          attribute: 'resident.happy',
          parameter: { constant: 'false' },
        },
        newSite: {
          kind: 'select',
          selected: 'move',
          agent: 'site',
          space: 'town',
          targets: ['newSiteAvailable'],
        },
        newSiteAvailable: {
          kind: 'query',
          selected: 'newSite',
          function: 'available',
          targets: ['moveToNewSite'],
        },
        moveToNewSite: { kind: 'move', selected: 'move', destination: 'newSite' },
      },
      styles: {
        residentStyle: {
          kind: '2d',
          label: 'Resident Style',
          acts: {
            look: { kind: 'rule', space: 'town', targets: ['isRed'] },
            isRed: {
              kind: 'query',
              selected: 'look',
              function: 'equal',
              inputs: [{ attribute: 'resident.group' }, { option: 'resident.group.red' }],
              targets: ['red', 'isBlue'],
            },
            isBlue: { kind: 'not', selected: 'look', targets: ['blue'] },
            red: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [
                { literal: 0.851, type: 'real' },
                { literal: 0.282, type: 'real' },
                { literal: 0.231, type: 'real' },
              ],
              targets: ['redSquare'],
            },
            redSquare: {
              kind: 'evaluate',
              selected: 'look',
              function: 'shapeRectangle',
              targets: ['fillRed'],
            },
            fillRed: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
            blue: {
              kind: 'evaluate',
              selected: 'look',
              function: 'colorRGB',
              inputs: [
                { literal: 0.231, type: 'real' },
                { literal: 0.49, type: 'real' },
                { literal: 0.847, type: 'real' },
              ],
              targets: ['blueSquare'],
            },
            blueSquare: {
              kind: 'evaluate',
              selected: 'look',
              function: 'shapeRectangle',
              targets: ['fillBlue'],
            },
            fillBlue: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
          },
        },
      },
    },
  },
  spaces: {
    town: {
      kind: 'grid',
      label: 'Town',
      neighborhood: 'moore',
      dimensions: ['width', 'height'],
      cells: 'site',
      occupants: ['resident'],
      attributes: {
        width: { type: 'integer', label: 'Width', default: 30, min: 5, max: 200 },
        height: { type: 'integer', label: 'Height', default: 30, min: 5, max: 200 },
      },
    },
  },
};

/** Schelling's run: it stops once every resident is happy (R24, proposed). */
export const schellingRun: RunSpec = {
  schemaVersion: 1,
  id: 'schelling',
  model: 'schelling',
  stopWhen: [
    { measure: 'count', agent: 'resident', attribute: 'happy', qualifier: false, min: 0, max: 0 },
  ],
};
