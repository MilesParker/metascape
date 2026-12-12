// SPDX-License-Identifier: EPL-2.0
//
// The key of a spatial view, made from the styles of the agents it draws, as
// AMF's GraphicsKeyWriter drew one (docs/metaabm-gaps.md, gap 8): an entry for
// each state option and boolean value a style colours, named with the value.
import type { Color, LegendEntry } from '@metascape/engine';
import { namedValues } from './named-values';
import { valueColors, type AttributeValue } from './style-colors';
import type { Agent, Scape } from './types';

/** An agent type a view draws, and what carries its colour there. */
export interface KeyedAgent {
  readonly agent: Agent | Scape;
  /** The agent's path in the model ('' for the root scape). */
  readonly path: string;
  readonly label: string;
  readonly mark: 'cell' | 'agent';
}

/**
 * The key of a view drawing the agents given, each with its style of an ID
 * (else its first): one entry per value a style colours, in the order the
 * agents and their attributes are declared. Entries are named with the value,
 * after the agent where the key covers more than one agent type.
 */
export function styleKey(agents: readonly KeyedAgent[], styleId?: string): LegendEntry[] {
  const byAgent = agents.map(({ agent, path, mark }) => {
    const ids = Object.keys(agent.styles ?? {});
    const style = styleId !== undefined && ids.includes(styleId) ? styleId : ids[0];
    if (style === undefined) return [];
    const colors = new Map<string, ReadonlyMap<AttributeValue, Color> | undefined>();
    return namedValues(agent).flatMap(({ attribute, value, label }) => {
      if (!colors.has(attribute)) {
        colors.set(attribute, valueColors(agent, path ? `${path}.${attribute}` : attribute, style));
      }
      const color = colors.get(attribute)?.get(value);
      return color === undefined ? [] : [{ color, label, mark }];
    });
  });
  const several = byAgent.filter((entries) => entries.length > 0).length > 1;
  return byAgent.flatMap((entries, i) =>
    several
      ? entries.map((entry) => ({ ...entry, label: `${agents[i]!.label}: ${entry.label}` }))
      : entries,
  );
}
