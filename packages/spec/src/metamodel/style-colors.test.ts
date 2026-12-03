// SPDX-License-Identifier: EPL-2.0
import { colors } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { stateColors } from './style-colors';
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
    expect(stateColors(agent, 'person.status')).toEqual(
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
    expect(stateColors(agent, 'person.status')?.get('dead')).toBe(0x808080);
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
    expect(stateColors(byAge, 'person.status')).toBeUndefined();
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
    expect(stateColors(agent, 'person.status')).toBeUndefined();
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
    expect(stateColors(agent, 'person.status')).toEqual(new Map([['sick', colors.red]]));
  });
});
