// SPDX-License-Identifier: EPL-2.0
//
// Attributes every agent of a kind has without declaring them, as it has its location:
// an agent in a continuous space has a heading and a velocity, the names of Ascape's
// `MomentumAgent` (docs/boids-redesign.md). Not in MetaABM. They are added to the model
// where it is resolved, checked and compiled, so that every tool sees them as attributes
// of the agent; they are never written to the model's file.
import type {
  Agent,
  AgentRef,
  Attribute,
  AttributeId,
  Model,
  Scape,
  ValueAttribute,
} from './types';

/** The attributes an agent in a continuous space has built in, by ID, in order. */
export const MOTION_ATTRIBUTES = {
  heading: {
    type: 'real',
    label: 'Heading',
    units: 'radians',
    description:
      'The direction the agent faces and moves along, in radians: 0 is along the first axis. Built in for an agent in a continuous space.',
  },
  velocity: {
    type: 'real',
    label: 'Velocity',
    description:
      'How far the agent moves along its heading in a period, as in Ascape. Built in for an agent in a continuous space.',
  },
} as const satisfies Record<AttributeId, ValueAttribute>;

/** The ID of an attribute an agent in a continuous space has built in. */
export type MotionAttributeId = keyof typeof MOTION_ATTRIBUTES;

/** Whether an attribute ID is one an agent in a continuous space has built in. */
export const isMotionAttribute = (id: string): id is MotionAttributeId =>
  Object.hasOwn(MOTION_ATTRIBUTES, id);

/** The agent types that occupy a continuous space of the model, by their path from the root scape. */
export function continuousOccupants(model: Model): Set<AgentRef> {
  const found = new Set<AgentRef>();
  const visit = (scape: Model | Scape) => {
    for (const space of Object.values(scape.spaces ?? {})) {
      if (space.kind === 'continuous') for (const ref of space.occupants ?? []) found.add(ref);
    }
    for (const agent of Object.values(scape.agents ?? {})) {
      if (agent.kind === 'scape') visit(agent);
    }
  };
  visit(model);
  return found;
}

/**
 * The model with the built-in attributes of its agents: `heading` and `velocity` first among
 * the attributes of every agent type in a continuous space, unless the type declares an
 * attribute of that ID, which then stands for it. The model given is not changed; one that
 * needs nothing added is returned as it is.
 */
export function withBuiltIns(model: Model): Model {
  const occupants = continuousOccupants(model);
  if (occupants.size === 0) return model;
  const withMotion = <A extends Agent | Scape>(agent: A): A => {
    const own = agent.attributes ?? {};
    const missing = Object.entries(MOTION_ATTRIBUTES).filter(([id]) => !Object.hasOwn(own, id));
    if (missing.length === 0) return agent;
    const added: Record<AttributeId, Attribute> = Object.fromEntries(
      missing.map(([id, attribute]) => [id, { ...attribute }]),
    );
    return { ...agent, attributes: { ...added, ...own } };
  };
  const visit = <S extends Model | Scape>(scape: S, path: string): S => {
    if (scape.agents === undefined) return scape;
    let changed = false;
    const agents = Object.fromEntries(
      Object.entries(scape.agents).map(([id, agent]) => {
        const ref = path === '' ? id : `${path}.${id}`;
        let next = agent.kind === 'scape' ? visit(agent, ref) : agent;
        if (occupants.has(ref)) next = withMotion(next);
        if (next !== agent) changed = true;
        return [id, next];
      }),
    );
    return changed ? { ...scape, agents } : scape;
  };
  return visit(model, '');
}
