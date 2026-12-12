// SPDX-License-Identifier: EPL-2.0
import type { ViewSpec } from '@metascape/engine';
import { describe, expect, it } from 'vitest';
import { legendOf } from './legend';

/** A continuous view of agents drawn in the colours given, one agent each. */
function view(colors: readonly number[], extra: Partial<ViewSpec> = {}): ViewSpec {
  const members = colors.map((color) => ({ color }));
  return {
    type: 'continuous',
    title: 'Field',
    scape: { members },
    color: (agent: { color: number }) => agent.color,
    ...extra,
  } as unknown as ViewSpec;
}

describe('legendOf', () => {
  it('names the colours found from the key, with their counts, and lists the rest unnamed', () => {
    const legend = legendOf(
      view([0xff0000, 0xff0000, 0x00ff00, 0x0000ff], {
        key: [
          { color: 0xff0000, label: 'Sick' },
          { color: 0x00ff00, label: 'Well' },
          { color: 0xffff00, label: 'Exposed' },
        ],
      } as Partial<ViewSpec>),
    );
    expect(legend).toEqual({
      declared: false,
      continuous: false,
      entries: [
        { color: 0xff0000, label: 'Sick', mark: 'agent', count: 2 },
        { color: 0x00ff00, label: 'Well', mark: 'agent', count: 1 },
        { color: 0xffff00, label: 'Exposed', mark: 'agent', count: 0 },
        { color: 0x0000ff, label: undefined, mark: 'agent', count: 1 },
      ],
    });
  });

  it('gives no count to key entries that share a colour', () => {
    const legend = legendOf(
      view([0xffffff], {
        key: [
          { color: 0xffffff, label: 'Susceptible' },
          { color: 0xffffff, label: 'Recovered' },
        ],
      } as Partial<ViewSpec>),
    );
    expect(legend?.entries).toEqual([
      { color: 0xffffff, label: 'Susceptible', mark: 'agent' },
      { color: 0xffffff, label: 'Recovered', mark: 'agent' },
    ]);
  });

  it('keeps a continuous scale for colours the key does not name', () => {
    const gradient = Array.from({ length: 20 }, (_, i) => i);
    const legend = legendOf(
      view([...gradient, 0xff0000], {
        key: [{ color: 0xff0000, label: 'Sick' }],
      } as Partial<ViewSpec>),
    );
    expect(legend).toMatchObject({ continuous: true, entries: [{ label: 'Sick', count: 1 }] });
  });

  it('returns a declared legend as it is', () => {
    const legend = legendOf(
      view([0xff0000], {
        legend: [{ color: 0x00ff00, label: 'Well' }],
        key: [{ color: 0xff0000, label: 'Sick' }],
      } as Partial<ViewSpec>),
    );
    expect(legend).toEqual({
      declared: true,
      continuous: false,
      entries: [{ color: 0x00ff00, label: 'Well', mark: 'agent' }],
    });
  });
});
