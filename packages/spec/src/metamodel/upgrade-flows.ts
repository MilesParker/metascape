// SPDX-License-Identifier: EPL-2.0
//
// Puts every act in a flow again, as AMF had it (docs/dataflow-review.md,
// "Reversed (owner, 2026-12-09)"). Version 3 left evaluates, aggregates and the
// selects aggregates reduce out of every flow, worked out where they were named.
// Here each is made a step of the flow of the first act that names it, just
// before that act, in the order it was worked out where it was named, so that
// what a model does stays the same:
//
// - an evaluate goes before the act that names it, after what it names;
// - a select an aggregate reduces goes there with everything worked out on
//   each agent it takes, then its aggregates: the select, what its aggregates
//   reduce, and the aggregates, one after another, so that the aggregates
//   gather it and the flow goes on from them.
//
// The steps form one line: a value two acts use is worked out once, before the
// first of them, and an act with several acts before it would run once for each.
// What version 3 kept a reference (`referencesOf` below: what a select's fields
// work out on each candidate, and what a derive's value names) is left as it
// is: the upgrade to version 4 (./upgrade-v4.ts) puts it in a flow.
import { namesOf, valuesOf } from './flow-graph';
import { actsOf } from './model-index';
import type { Act, ActId } from './types';
import { ROOT_ACT_KINDS } from './types';

/** The functions that are aggregates of the core library, when given agents and not a vector. */
const AGGREGATES: ReadonlySet<string> = new Set([
  'count',
  'sum',
  'mean',
  'minimum',
  'maximum',
  'any',
]);
const ROOTS: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);

type Step =
  | { readonly kind: 'act'; readonly id: ActId }
  | { readonly kind: 'group'; readonly select: ActId; readonly members: readonly ActId[] };

/** The acts a flow goes on to from an act: its targets, and a select's `else`. */
function followers(act: Act): readonly ActId[] {
  return [...(act.targets ?? []), ...(act.kind === 'select' ? (act.else ?? []) : [])];
}

/**
 * Makes every act reached by flow from a root, but what stays a reference.
 * `isAggregate` says which evaluates are aggregates (default: those of the core
 * library over a select). Returns the acts, in the order written; notes what it
 * could not do.
 */
export function flowEveryAct(
  source: Record<ActId, Act>,
  where: string,
  notes: string[],
  isAggregate: (act: Act, acts: Record<ActId, Act>) => boolean = (act, acts) =>
    act.kind === 'evaluate' &&
    AGGREGATES.has(act.function) &&
    acts[act.selected]?.kind === 'select',
): Record<ActId, Act> {
  const acts: Record<ActId, Act> = {};
  for (const [id, act] of actsOf(source)) acts[id] = { ...act } as Act;
  const has = (id: ActId) => Object.hasOwn(acts, id);
  const { named, candidates } = referencesOf(acts);

  for (let guard = 0; guard < 10_000; guard++) {
    // What the flows reach, in the order they run: depth first from the roots, as written.
    const reached = new Set<ActId>();
    const order: ActId[] = [];
    const visit = (id: ActId) => {
      if (reached.has(id) || !has(id)) return;
      reached.add(id);
      order.push(id);
      for (const target of followers(acts[id]!)) visit(target);
    };
    for (const [id, act] of actsOf(acts)) if (ROOTS.has(act.kind)) visit(id);
    const unplaced = (id: ActId) => has(id) && !reached.has(id) && !named.has(id);
    /** What an act needs worked out before it: what it names, and for a select what its candidates name outside it. */
    const needs = (id: ActId): ActId[] => {
      const act = acts[id]!;
      const found = namesOf(act);
      const own = candidates.get(id);
      if (own) {
        for (const candidate of own) {
          for (const n of namesOf(acts[candidate]!)) if (n !== id && !own.has(n)) found.push(n);
        }
      }
      return found;
    };
    const user = order.find((id) => needs(id).some(unplaced));
    if (user === undefined) break;

    // The steps before the user, in the order its values worked them out.
    const steps: Step[] = [];
    const done = new Set<ActId>();
    const step = (id: ActId) => {
      if (done.has(id) || !unplaced(id)) return;
      const act = acts[id]!;
      if (act.kind === 'select') return group(id);
      const selected = 'selected' in act ? act.selected : undefined;
      if (selected !== undefined && unplaced(selected) && acts[selected]!.kind === 'select') {
        return group(selected);
      }
      done.add(id);
      for (const n of namesOf(act)) step(n);
      steps.push({ kind: 'act', id });
    };
    const group = (select: ActId) => {
      if (done.has(select)) return;
      done.add(select);
      const inGroup = Object.keys(acts).filter((id) => {
        const act = acts[id]!;
        return unplaced(id) && act.kind === 'evaluate' && act.selected === select;
      });
      for (const id of inGroup) done.add(id);
      for (const n of needs(select)) step(n);
      for (const id of inGroup) for (const n of namesOf(acts[id]!)) if (n !== select) step(n);
      const aggregates = inGroup.filter((id) => isAggregate(acts[id]!, acts));
      // What the aggregates reduce, each after what it names, in the order they name them.
      const members: ActId[] = [];
      const member = (id: ActId) => {
        if (!inGroup.includes(id) || members.includes(id) || aggregates.includes(id)) return;
        for (const n of namesOf(acts[id]!)) member(n);
        members.push(id);
      };
      for (const id of aggregates) for (const n of namesOf(acts[id]!)) member(n);
      for (const id of inGroup) member(id);
      steps.push({ kind: 'group', select, members: [...members, ...aggregates] });
    };
    for (const n of needs(user)) step(n);
    const chain = steps.flatMap((s) => (s.kind === 'act' ? [s.id] : [s.select, ...s.members]));
    for (const id of chain) {
      if (followers(acts[id]!).length > 0) {
        notes.push(
          `${where}: \`${id}\` had a flow of its own, no root reaching it; it is replaced`,
        );
      }
    }
    insertBefore(acts, user, chain, where, notes, order);
  }
  return acts;
}

/** Puts a line of acts into the flow just before an act. */
function insertBefore(
  acts: Record<ActId, Act>,
  user: ActId,
  chain: readonly ActId[],
  where: string,
  notes: string[],
  order: readonly ActId[],
): void {
  const link = (id: ActId, targets: ActId[]) => {
    const act = acts[id] as Act & { else?: ActId[] };
    acts[id] = { ...act, targets } as Act;
    if (act.kind === 'select' && act.else) delete (acts[id] as { else?: ActId[] }).else;
  };
  for (let i = 0; i + 1 < chain.length; i++) link(chain[i]!, [chain[i + 1]!]);
  const sources = Object.keys(acts).filter((id) => followers(acts[id]!).includes(user));
  const last = chain[chain.length - 1]!;
  if (sources.length === 1) {
    const source = acts[sources[0]!]!;
    const swap = (ids: readonly ActId[] | undefined) =>
      ids?.map((id) => (id === user ? chain[0]! : id));
    acts[sources[0]!] = {
      ...source,
      targets: swap(source.targets),
      ...(source.kind === 'select' && source.else ? { else: swap(source.else) } : {}),
    } as Act;
    link(last, [user]);
    return;
  }
  // An act with several before it, or a root: the line goes after the last act that every flow
  // to it passes through.
  const before = dominator(acts, user, order);
  if (before === undefined) {
    notes.push(
      `${where}: PROBLEM: nothing comes before \`${user}\`; \`${chain.join('`, `')}\` left out`,
    );
    return;
  }
  const act = acts[before]!;
  link(last, [...(act.targets ?? [])]);
  acts[before] = { ...act, targets: [chain[0]!] } as Act;
  notes.push(
    `${where}: \`${user}\` has ${sources.length} acts before it; what it names goes after \`${before}\``,
  );
}

/** The last act every flow from a root to `id` passes through, other than `id`. */
function dominator(
  acts: Record<ActId, Act>,
  id: ActId,
  order: readonly ActId[],
): ActId | undefined {
  const paths: ActId[][] = [];
  const walk = (at: ActId, path: ActId[]) => {
    if (paths.length > 64) return;
    if (at === id) {
      paths.push(path);
      return;
    }
    for (const next of followers(acts[at]!)) if (!path.includes(next)) walk(next, [...path, at]);
  };
  for (const root of order) if (ROOTS.has(acts[root]!.kind)) walk(root, []);
  if (paths.length === 0) return undefined;
  const common = paths[0]!.filter((a) => paths.every((p) => p.includes(a)));
  return common[common.length - 1];
}

const ROOT_ACT_KINDS_SET: ReadonlySet<string> = new Set(ROOT_ACT_KINDS);

/** The acts an act's values name: evaluates, and the selections of attributes. */
function valueNamesOf(act: Act): ActId[] {
  return valuesOf(act).flatMap((value) =>
    'evaluate' in value
      ? [value.evaluate]
      : 'attribute' in value && value.selected !== undefined
        ? [value.selected]
        : [],
  );
}

/** What stays a reference, worked out where it is named, and is not a step in a flow. */
interface References {
  /** Every act that stays a reference. */
  readonly named: ReadonlySet<ActId>;
  /** For each select, the acts worked out on each of its candidates, named from its own values. */
  readonly candidates: ReadonlyMap<ActId, ReadonlySet<ActId>>;
  /** For each derive, the acts its value names. */
  readonly values: ReadonlyMap<ActId, ReadonlySet<ActId>>;
}

/**
 * What version 3 kept a reference, not a step in a flow: an act worked out on
 * each candidate of a select, named from the select's own `where`, `by` or
 * cardinality (its selection is the select, or a select itself worked out so),
 * and what a derive's value names. Every other act is reached by flow.
 */
function referencesOf(acts: Record<ActId, Act> | undefined): References {
  const all = acts ?? {};
  const named = new Set<ActId>();
  const candidates = new Map<ActId, Set<ActId>>();
  const values = new Map<ActId, Set<ActId>>();
  const has = (id: ActId) => Object.hasOwn(all, id);
  const workedOutOn = (id: ActId, select: ActId, seen = new Set<ActId>()): boolean => {
    if (id === select) return true;
    if (seen.has(id) || !has(id)) return false;
    seen.add(id);
    const act = all[id]!;
    return (
      'selected' in act && act.selected !== undefined && workedOutOn(act.selected, select, seen)
    );
  };
  const name = (ids: readonly ActId[], within: (id: ActId) => boolean, into: Set<ActId>) => {
    const pending = [...ids];
    while (pending.length > 0) {
      const id = pending.pop()!;
      if (into.has(id) || !has(id) || !within(id)) continue;
      into.add(id);
      named.add(id);
      pending.push(...namesOf(all[id]!));
    }
  };
  for (const [id, act] of actsOf(all)) {
    if (act.kind === 'select') {
      const into = new Set<ActId>();
      name(valueNamesOf(act), (other) => other !== id && workedOutOn(other, id), into);
      candidates.set(id, into);
    } else if (act.kind === 'derive') {
      const into = new Set<ActId>();
      name(valueNamesOf(act), (other) => !ROOT_ACT_KINDS_SET.has(all[other]!.kind), into);
      values.set(id, into);
    }
  }
  return { named, candidates, values };
}
