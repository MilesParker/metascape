// SPDX-License-Identifier: EPL-2.0
//
// When a model reads each of its parameters: while it is made (its builds and
// initializes, and the acts they reach), or as it iterates (its rules,
// schedules, watches, derives and styles). Run applies a parameter of the
// second kind at once and one of the first at the next restart.
import { indexReferences } from '../edit/references';
import type { Act, Model } from './types';

/** The kinds of root act that run only while the model is made. */
const MAKING = new Set(['build', 'initialize']);
const ROOTS = new Set([
  'rule',
  'schedule',
  'build',
  'initialize',
  'watch',
  'derive',
  'diffuse',
  'perform',
]);

/** The act a field path is in (`agents.a.acts.move` for `agents.a.acts.move.inputs[0]`), if any. */
function actOf(path: string): string | undefined {
  const parts = path.split('.');
  const at = parts.indexOf('acts');
  return at < 0 || at + 1 >= parts.length ? undefined : parts.slice(0, at + 2).join('.');
}

/** The act at a path of the model, such as `agents.a.acts.move`. */
function actAt(model: Model, path: string): Act | undefined {
  let at: unknown = model;
  for (const part of path.split('.')) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string, unknown>)[part];
  }
  return typeof at === 'object' && at !== null && 'kind' in at ? (at as Act) : undefined;
}

/**
 * The model's own attributes (its parameters) that an act reads as the model
 * iterates. A flow goes on from an act to its targets, its `else`, the
 * evaluates whose values it takes and a cause's result. A parameter read only
 * by the acts a build or initialize reaches is left out, as is one the
 * structure reads (a vector's size) that counts the agents a create makes, or one the model sets itself, even where an act reads it too. Anything
 * left out applies at a restart, which is never wrong.
 */
export function iterationParameters(model: Model): Set<string> {
  const index = indexReferences(model);
  const next = new Map<string, string[]>();
  for (const [to, references] of index) {
    if (actOf(to) !== to) continue;
    for (const { from } of references) {
      const act = actOf(from);
      if (act === undefined || act === to) continue;
      // `selected` and `destination` name a select upstream, which runs first anyway.
      const field = from.slice(act.length + 1);
      if (/(^|\.)selected$/.test(field) || field.startsWith('destination')) continue;
      next.set(act, [...(next.get(act) ?? []), to]);
    }
  }
  // Every act of the model; the root acts among them start the flows.
  const roots = new Set<string>();
  const visitActs = (path: string, acts: unknown): void => {
    for (const id of Object.keys((acts as Record<string, unknown> | undefined) ?? {})) {
      roots.add(`${path}${id}`);
    }
  };
  const visitAgent = (agent: Record<string, unknown>, path: string): void => {
    visitActs(`${path}acts.`, agent['acts']);
    for (const [id, style] of Object.entries(
      (agent['styles'] as Record<string, Record<string, unknown>> | undefined) ?? {},
    )) {
      visitActs(`${path}styles.${id}.acts.`, style['acts']);
    }
    for (const [id, member] of Object.entries(
      (agent['agents'] as Record<string, Record<string, unknown>> | undefined) ?? {},
    )) {
      visitAgent(member, `${path}agents.${id}.`);
    }
  };
  visitAgent(model as unknown as Record<string, unknown>, '');

  /** Adds to `into` every act a flow from an act reaches, the act itself among them. */
  const reach = (from: string, into: Set<string>): void => {
    const pending = [from];
    while (pending.length > 0) {
      const act = pending.pop()!;
      if (into.has(act)) continue;
      into.add(act);
      pending.push(...(next.get(act) ?? []));
    }
  };
  const named = new Map<string, string>();
  for (const [to, references] of index) for (const { from } of references) named.set(from, to);

  const iterating = new Set<string>();
  /** The acts of each derive's flow, by the path of the attribute it derives. */
  const derives = new Map<string, Set<string>>();
  for (const path of roots) {
    const kind = actAt(model, path)?.kind;
    if (kind === undefined || !ROOTS.has(kind)) continue;
    if (!MAKING.has(kind)) reach(path, iterating);
    const derived = kind === 'derive' ? named.get(`${path}.attribute`) : undefined;
    if (derived !== undefined) {
      const flow = new Set<string>();
      reach(path, flow);
      derives.set(derived, flow);
    }
  }

  // What gives the model its shape (a vector's size, how many agents a create makes), and what
  // the model sets itself (a count it keeps), cannot change while it runs; nor can what a derived
  // attribute of either kind is worked out from.
  const shapes = ({ from }: { from: string }): boolean => {
    const act = actOf(from);
    if (act === undefined) return true;
    const field = from.slice(act.length + 1);
    return (
      field.startsWith('agentCount') || (field === 'attribute' && actAt(model, act)?.kind === 'set')
    );
  };
  const isAttribute = (path: string): boolean =>
    path.startsWith('attributes.') || path.includes('.attributes.');
  const fixed = new Set(
    [...index].filter(([to, readers]) => isAttribute(to) && readers.some(shapes)).map(([to]) => to),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const [derived, flow] of derives) {
      if (!fixed.has(derived)) continue;
      for (const [to, readers] of index) {
        if (fixed.has(to) || !isAttribute(to)) continue;
        if (readers.some(({ from }) => flow.has(actOf(from) ?? ''))) {
          fixed.add(to);
          grew = true;
        }
      }
    }
  }

  const read = new Set<string>();
  for (const id of Object.keys(model.attributes ?? {})) {
    if (fixed.has(`attributes.${id}`)) continue;
    const readers = index.get(`attributes.${id}`) ?? [];
    if (readers.some(({ from }) => iterating.has(actOf(from) ?? ''))) read.add(id);
  }
  return read;
}
