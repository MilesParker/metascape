// SPDX-License-Identifier: EPL-2.0
import { colors } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { valueColors } from './style-colors';
import type { Act, Agent, Style } from './types';

const status = {
  type: 'state' as const,
  options: { well: {}, sick: {}, dead: {} },
};

/** A query `person.status == option` fed by the rule. */
const is = (option: string, target: string): Act => ({
  kind: 'query',
  selected: 'look',
  function: 'identical',
  inputs: [{ attribute: 'person.status' }, { option: `person.status.${option}` }],
  targets: [target],
});

const paint = (fn: string): Act => ({
  kind: 'evaluate',
  selected: 'look',
  function: fn,
  targets: ['fill'],
});

const style = (acts: Record<string, Act>): Style => ({
  kind: '2d',
  acts: {
    look: { kind: 'rule', targets: Object.keys(acts).filter((id) => id.startsWith('is')) },
    fill: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
    ...acts,
  },
});

const person = (...styles: Style[]): Agent => ({
  kind: 'agent',
  attributes: { status: status, age: { type: 'integer' } },
  styles: Object.fromEntries(styles.map((s, i) => [`style${i}`, s])),
});

describe('the colour a style gives each state', () => {
  it('is read from queries of the state flowing into named colours', () => {
    const agent = person(
      style({
        isWell: is('well', 'blue'),
        isSick: is('sick', 'red'),
        blue: paint('colorBlue'),
        red: paint('colorRed'),
      }),
    );
    expect(valueColors(agent, 'person.status')).toEqual(
      new Map([
        ['well', colors.blue],
        ['sick', colors.red],
      ]),
    );
  });

  it('reads RGB values given as literals', () => {
    const agent = person(
      style({
        isDead: is('dead', 'grey'),
        grey: {
          kind: 'evaluate',
          selected: 'look',
          function: 'colorRGB',
          inputs: [{ literal: 0.5 }, { literal: 0.5 }, { literal: 0.5 }],
          targets: ['fill'],
        },
      }),
    );
    expect(valueColors(agent, 'person.status')?.get('dead')).toBe(0x808080);
  });

  it('is unread where a colour does not follow from the state alone', () => {
    const byAge = person(
      style({
        isOld: {
          kind: 'query',
          selected: 'look',
          function: 'greaterThan',
          inputs: [{ attribute: 'person.age' }, { literal: 60 }],
          targets: ['red'],
        },
        red: paint('colorRed'),
      }),
    );
    expect(valueColors(byAge, 'person.status')).toBeUndefined();
  });

  it('is unread where a mark is drawn before any colour is set', () => {
    const agent = person(
      style({
        isWell: is('well', 'blue'),
        blue: paint('colorBlue'),
      }),
    );
    const look = agent.styles!.style0!.acts!.look as { targets: string[] };
    look.targets.push('fill');
    expect(valueColors(agent, 'person.status')).toBeUndefined();
  });

  it('leaves out a state two styles colour differently', () => {
    const agent = person(
      style({
        isWell: is('well', 'blue'),
        isSick: is('sick', 'red'),
        blue: paint('colorBlue'),
        red: paint('colorRed'),
      }),
      style({
        isWell: is('well', 'green'),
        isSick: is('sick', 'red'),
        green: paint('colorGreen'),
        red: paint('colorRed'),
      }),
    );
    expect(valueColors(agent, 'person.status')).toEqual(new Map([['sick', colors.red]]));
  });

  it('gives the other values the colour a `not` of a query flows into', () => {
    const agent = person(
      style({
        isWell: is('well', 'blue'),
        blue: paint('colorBlue'),
        otherwise: { kind: 'not', selected: 'look', targets: ['red'] },
        red: paint('colorRed'),
      }),
    );
    (agent.styles!.style0!.acts!.isWell as { targets: string[] }).targets.push('otherwise');
    expect(valueColors(agent, 'person.status')).toEqual(
      new Map([
        ['well', colors.blue],
        ['sick', colors.red],
        ['dead', colors.red],
      ]),
    );
  });
});

describe('the colour a style gives each value of a boolean', () => {
  it('is read from the attribute as a query, and its `not`', () => {
    const cell: Agent = {
      kind: 'agent',
      attributes: { on: { type: 'boolean' } },
      styles: {
        look: {
          kind: '2d',
          acts: {
            look: { kind: 'rule', targets: ['isOn'] },
            isOn: {
              kind: 'query',
              selected: 'look',
              function: 'identity',
              inputs: [{ attribute: 'cell.on' }],
              targets: ['green', 'isOff'],
            },
            isOff: { kind: 'not', selected: 'look', targets: ['black'] },
            green: paint('colorGreen'),
            black: paint('colorBlack'),
            fill: { kind: 'evaluate', selected: 'look', function: 'graphicFill' },
          },
        },
      },
    };
    expect(valueColors(cell, 'cell.on')).toEqual(
      new Map([
        [true, colors.green],
        [false, colors.black],
      ]),
    );
  });
});
