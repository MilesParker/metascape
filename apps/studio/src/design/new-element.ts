// SPDX-License-Identifier: EPL-2.0
//
// The elements Structure, Details and Acts add: their kinds,
// and what a new one starts as.
import type { ModelOutline } from './outline';

/** The kinds an element of each record can be, the first being what is offered first. */
export const RECORD_KINDS: Readonly<Record<string, readonly string[]>> = {
  attributes: ['real', 'integer', 'boolean', 'symbol', 'state', 'vector2D'],
  acts: ['rule', 'schedule', 'initialize', 'build', 'watch', 'derive', 'diffuse', 'perform'],
  agents: ['agent', 'scape'],
  spaces: ['grid', 'continuous', 'network'],
  styles: ['2d', '3d', 'shape'],
  valueLayers: [],
};

/** A new attribute of a type, with a label. */
export function newAttribute(type: string, label: string): Record<string, unknown> {
  if (type === 'state') return { type, label, options: { one: { label: 'One' } } };
  // A 2D vector starts as a pair: its x and y.
  if (type === 'vector2D') return { type, label, default: [0, 0] };
  return { type, label };
}

/** A new space of a kind: a grid or continuous space has a width and a height to be sized by. */
export function newSpace(kind: string, label: string): Record<string, unknown> {
  if (kind === 'network') return { kind, label };
  const type = kind === 'grid' ? 'integer' : 'real';
  return {
    kind,
    label,
    ...(kind === 'grid' && { neighborhood: 'moore' }),
    dimensions: ['width', 'height'],
    attributes: {
      width: { type, label: 'Width', default: 20 },
      height: { type, label: 'Height', default: 20 },
    },
  };
}

/**
 * A new element of a record of the element `owner` (an agent path, a space
 * path or a style owner), or why there can be none.
 */
export function newElement(
  outline: ModelOutline,
  record: string,
  kind: string,
  label: string,
  agent: string,
): Record<string, unknown> | string {
  const attributes = [...outline.attributes.values()].filter(
    (info) => info.ownerKind !== 'space' && info.ownerPath === agent,
  );
  switch (record) {
    case 'attributes':
      return newAttribute(kind, label);
    case 'acts':
      if (kind === 'watch' || kind === 'derive') {
        const first = attributes[0];
        if (!first) return `A ${kind} names an attribute: add one first`;
        return { kind, label, attribute: first.ref };
      }
      if (kind === 'diffuse') {
        const first = attributes.find((info) => info.decl.type === 'real');
        if (!first) return 'A diffuse names a real attribute: add one first';
        return { kind, label, diffused: first.ref };
      }
      return { kind, label };
    case 'agents':
      return { kind, label };
    case 'spaces':
      return newSpace(kind, label);
    case 'styles':
      return { kind, label };
    default:
      return { label };
  }
}
