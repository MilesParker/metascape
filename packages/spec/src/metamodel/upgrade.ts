// SPDX-License-Identifier: EPL-2.0
//
// Upgrades a model of schema version 2 to version 3 (docs/dataflow-review.md,
// "Built"). Version 2 described the set a select takes by the shape of the
// graph after it: the queries reached from the select through queries alone
// (and the logic acts fed only by them) formed its region, and each place a
// flow left the region chose from the set the queries upstream of it
// described, spatial terms (`nearest`, `all`, `toward`…) included. Version 3
// says it in the select's own fields: `where`, `cardinality`, `by`,
// `includeSelf` and `else`, with `toward` and `away` on the move. The analysis of regions is
// kept here, and only here, to read version 2.
//
// The upgrade keeps what a model does, flow for flow, with one difference of
// meaning: version 2 searched again for a select's else, after the flow of
// what it took had run, and version 3 decides the else from the one search.
// What else it changes is said in the notes it returns.
import type { Act, ActId, Cardinality, Choice, Input, Model, Term, Value } from './types';
import { MODEL_SCHEMA_VERSION } from './types';
import { flowEveryAct } from './upgrade-flows';
import { upgradeActsToV4 } from './upgrade-v4';
import { rewriteActs } from './upgrade-values';

/** An act as schema version 2 had it: the fields this upgrade reads, and any others. */
export interface V2Act {
  kind: string;
  targets?: ActId[] | undefined;
  selected?: ActId | undefined;
  function?: string | undefined;
  inputs?: Input[] | undefined;
  members?: Record<string, V2Act> | undefined;
  destination?: ActId | undefined;
  [field: string]: unknown;
}

/** The functions version 2 treated as spatial terms of a select's region, by name. */
const V2_TERMS: ReadonlySet<string> = new Set([
  'nearest',
  'toward',
  'within',
  'lineOfSight',
  'neighbor',
  'includeSelf',
  'here',
  'available',
  'distance',
  'locationX',
  'locationY',
  'links',
  'away',
  'minimize',
  'maximize',
  'location2D',
  'all',
  'draw',
  'sample',
  'withinExtents',
]);
/** Spatial terms that constrain where to look: every one upstream of an exit holds for what it took. */
const FILTER_TERMS: ReadonlySet<string> = new Set([
  'neighbor',
  'within',
  'withinExtents',
  'lineOfSight',
  'here',
  'available',
  'location2D',
]);
const ROOT_KINDS: ReadonlySet<string> = new Set([
  'rule',
  'schedule',
  'build',
  'initialize',
  'watch',
  'derive',
  'diffuse',
  'perform',
]);
const V2_LOGIC: Readonly<Record<string, 'and' | 'or' | 'not'>> = {
  all: 'and',
  any: 'or',
  none: 'not',
};

type Role = 'root' | 'select' | 'create' | 'control' | 'statement';

interface V2Node {
  readonly id: ActId;
  readonly act: V2Act;
  readonly order: number;
  readonly role: Role;
  readonly targets: V2Node[];
  readonly sources: V2Node[];
  topo: number;
  region: V2Region | undefined;
}

interface V2Region {
  readonly select: V2Node;
  readonly members: Set<V2Node>;
  readonly exits: V2Exit[];
}

interface V2Exit {
  readonly node: V2Node;
  readonly upstream: Set<V2Node>;
  /** The first query upstream of the exit for each spatial term. */
  readonly terms: ReadonlyMap<string, V2Node>;
  /** Whether the exit is the select's else: a `none` fed by the select and its spatial terms alone. */
  readonly otherwise: boolean;
}

const termOf = (act: V2Act): string | undefined =>
  act.kind === 'query' && act.function !== undefined && V2_TERMS.has(act.function)
    ? act.function
    : undefined;

function roleOf(act: V2Act): Role {
  if (ROOT_KINDS.has(act.kind)) return 'root';
  if (act.kind === 'select') return 'select';
  if (act.kind === 'create') return 'create';
  if (act.kind === 'query' || act.kind in V2_LOGIC) return 'control';
  return 'statement';
}

/** The acts of version 2 as a graph, ordered as version 2 ran them, with each select's region and exits. */
function analyse(acts: Record<ActId, V2Act>): { nodes: Map<ActId, V2Node>; ordered: V2Node[] } {
  const nodes = new Map<ActId, V2Node>();
  Object.entries(acts).forEach(([id, act], order) => {
    nodes.set(id, {
      id,
      act,
      order,
      role: roleOf(act),
      targets: [],
      sources: [],
      topo: 0,
      region: undefined,
    });
  });
  for (const node of nodes.values()) {
    for (const target of node.act.targets ?? []) {
      const to = nodes.get(target);
      if (!to) continue;
      node.targets.push(to);
      to.sources.push(node);
    }
  }
  const ordered = topologicalOrder([...nodes.values()], (node) => node.targets);
  ordered.forEach((node, index) => (node.topo = index));
  for (const select of ordered) {
    if (select.role !== 'select') continue;
    const members = new Set<V2Node>([select]);
    const region: V2Region = { select, members, exits: [] };
    select.region = region;
    for (const node of ordered) {
      if (node.topo <= select.topo || node.role !== 'control') continue;
      if (node.act.selected !== select.id) continue;
      const fed = node.sources.every(
        (source) => source === select || (members.has(source) && source.act.kind === 'query'),
      );
      if (!fed) continue;
      if (node.act.kind === 'query') {
        const direct = node.sources.every((source) => source === select);
        if (!direct && termOf(node.act) === undefined) continue;
      }
      members.add(node);
      node.region = region;
    }
    for (const member of [...members].sort((a, b) => a.topo - b.topo)) {
      if (!member.targets.some((target) => !members.has(target))) continue;
      const upstream = new Set<V2Node>();
      const visit = (at: V2Node) => {
        if (upstream.has(at) || !members.has(at)) return;
        upstream.add(at);
        for (const source of at.sources) visit(source);
      };
      visit(member);
      const terms = new Map<string, V2Node>();
      for (const node of upstream) {
        const term = termOf(node.act);
        if (term !== undefined && !terms.has(term)) terms.set(term, node);
      }
      const otherwise =
        member.act.kind === 'none' &&
        [...upstream].every(
          (node) => node === member || node === select || termOf(node.act) !== undefined,
        );
      region.exits.push({ node: member, upstream, terms, otherwise });
    }
  }
  return { nodes, ordered };
}

/** Upstream first; among acts free to go, the one written first. */
function topologicalOrder<N extends { readonly order: number }>(
  nodes: readonly N[],
  next: (node: N) => readonly N[],
): N[] {
  const remaining = new Map<N, number>();
  for (const node of nodes) remaining.set(node, 0);
  for (const node of nodes) {
    for (const target of next(node)) remaining.set(target, (remaining.get(target) ?? 0) + 1);
  }
  const ready = nodes.filter((node) => remaining.get(node) === 0);
  const ordered: N[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => a.order - b.order);
    const node = ready.shift()!;
    ordered.push(node);
    for (const target of next(node)) {
      const left = remaining.get(target)! - 1;
      remaining.set(target, left);
      if (left === 0) ready.push(target);
    }
  }
  return ordered;
}

// ───────────────────────────── Predicates ─────────────────────────────

/** What the queries and logic acts of a region ask of a candidate, as version 2 tested it. */
type Predicate =
  | { readonly kind: 'query'; readonly node: V2Node }
  | { readonly kind: 'and' | 'or'; readonly parts: readonly Predicate[] }
  | { readonly kind: 'not'; readonly part: Predicate };

function predicateOf(node: V2Node, region: V2Region): Predicate | undefined {
  if (node === region.select) return undefined;
  const sources = node.sources
    .map((source) => predicateOf(source, region))
    .filter((source): source is Predicate => source !== undefined);
  const reached: Predicate | undefined =
    sources.length === 0
      ? undefined
      : sources.length === 1
        ? sources[0]!
        : { kind: 'or', parts: sources };
  switch (node.act.kind) {
    case 'query': {
      if (termOf(node.act) !== undefined) return reached;
      const own: Predicate = { kind: 'query', node };
      return reached ? { kind: 'and', parts: [own, reached] } : own;
    }
    case 'all':
      return sources.length === 0 ? undefined : { kind: 'and', parts: sources };
    case 'any':
      return reached;
    default:
      return reached ? { kind: 'not', part: reached } : undefined;
  }
}

// ───────────────────────────── The upgrade ─────────────────────────────

/** An act of version 3 being made, with its position among the acts. */
interface Made {
  id: ActId;
  act: Record<string, unknown>;
  order: number;
}

/**
 * Upgrades the acts of one agent or style, which hold no groups. `where`
 * names them in notes. A derive whose flow has gates (queries or logic acts)
 * is not upgraded: it is noted, and left with its targets.
 */
function upgradeSelections(
  acts: Record<ActId, V2Act>,
  where: string,
  notes: string[],
): Record<ActId, Act> {
  const { nodes, ordered } = analyse(acts);
  const made = new Map<ActId, Made>();
  const removed = new Set<ActId>();
  let next = 0;
  for (const node of nodes.values()) {
    // Every select of version 3 states its cardinality; version 2's took one unless told otherwise.
    const act = node.act.kind === 'select' ? { ...node.act, cardinality: 'one' } : { ...node.act };
    made.set(node.id, { id: node.id, act, order: (next += 2) });
  }
  const used = new Set(nodes.keys());
  const freshId = (base: string) => {
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}${i}`;
    used.add(id);
    return id;
  };

  // Each select's region becomes the select's own fields.
  for (const select of ordered) {
    const region = select.role === 'select' ? select.region : undefined;
    if (!region) continue;
    const mains = region.exits.filter((exit) => !exit.otherwise);
    const elses = region.exits.filter((exit) => exit.otherwise);
    for (const member of region.members) if (member !== select) removed.add(member.id);

    const outside = (exit: V2Exit) =>
      exit.node.targets.filter((target) => !region.members.has(target)).map((t) => t.id);
    const spatialOf = (exit: V2Exit) =>
      [...exit.upstream]
        .filter((node) => FILTER_TERMS.has(termOf(node.act) ?? ''))
        .sort((a, b) => a.topo - b.topo);
    // The else of the one search: when the main exit tests only the spatial terms the else does.
    const sameSearch = (main: V2Exit, otherwise: V2Exit) => {
      const x = spatialOf(main).map((n) => n.id);
      const y = spatialOf(otherwise).map((n) => n.id);
      return (
        predicateOf(main.node, region) === undefined &&
        x.length === y.length &&
        x.every((id, i) => id === y[i])
      );
    };

    const selects: { id: ActId; exit: V2Exit | undefined; otherwise: ActId[] }[] = [];
    if (mains.length === 0) selects.push({ id: select.id, exit: undefined, otherwise: [] });
    mains.forEach((exit, i) => {
      const id = i === 0 ? select.id : freshId(`${select.id}Also`);
      selects.push({ id, exit, otherwise: [] });
    });
    for (const exit of elses) {
      // The else of the one search when it searches as the main exit does; else a search of its own.
      const main = selects.find(
        (s) => s.exit === undefined || (mains.length === 1 && sameSearch(s.exit, exit)),
      );
      if (main) {
        if (main.exit === undefined) main.exit = { ...exit, otherwise: true };
        main.otherwise.push(...outside(exit));
      } else {
        const id = freshId(`${select.id}Else`);
        selects.push({ id, exit: { ...exit, otherwise: true }, otherwise: outside(exit) });
        notes.push(
          `${where}: \`${select.id}\`'s else searches with tests other than its flow's, so it is a select of its own, \`${id}\`, that only has an else.`,
        );
      }
    }

    const base = made.get(select.id)!;
    selects.forEach(({ id, exit, otherwise }, i) => {
      const { act, keep } = selectOf(id, select.act, exit, region, made, freshId, () =>
        notes.push(
          `${where}: the select \`${id}\` took every agent tied best; version 3 takes one of them at random.`,
        ),
      );
      for (const kept of keep) removed.delete(kept);
      const targets = exit && !exit.otherwise ? outside(exit) : [];
      if (targets.length > 0) act['targets'] = targets;
      else {
        delete act['targets'];
        // Only an else: whether anything is found, with no draw to choose one, as version 2 had it.
        if (act['cardinality'] === 'one' && act['by'] === undefined) act['cardinality'] = 'all';
      }
      if (otherwise.length > 0) act['else'] = otherwise;
      if (i === 0) {
        base.act = act;
        return;
      }
      made.set(id, { id, act, order: base.order + i / (selects.length + 1) });
      // The flows into the select reach this one too, after it.
      for (const other of made.values()) {
        for (const field of ['targets', 'else'] as const) {
          const list = other.act[field] as ActId[] | undefined;
          const at = list?.indexOf(select.id) ?? -1;
          if (list && at !== -1)
            other.act[field] = [...list.slice(0, at + 1), id, ...list.slice(at + 1)];
        }
      }
      // What its flow reaches binds it, not the first.
      const downstream = reachedFrom(targets.concat(otherwise), made);
      const shared = [...downstream].filter((d) =>
        reachedFrom(selects[0]!.exit ? outside(selects[0]!.exit) : [], made).has(d),
      );
      if (shared.length > 0) {
        notes.push(
          `${where}: \`${select.id}\` and \`${id}\` both reach ${shared.map((s) => `\`${s}\``).join(', ')}, which still names \`${select.id}\`.`,
        );
      }
      for (const d of downstream) {
        if (!shared.includes(d)) renameSelection(made.get(d)!.act, select.id, id);
      }
      notes.push(
        `${where}: \`${select.id}\` chose in more than one place, so \`${id}\` is a select of its own for its flow from \`${exit?.node.id}\`.`,
      );
    });

    // `toward` and `away` move to the moves whose destination is the select.
    for (const { id, exit } of selects) {
      const step = exit?.terms.has('toward')
        ? 'toward'
        : exit?.terms.has('away')
          ? 'away'
          : undefined;
      if (!step) continue;
      for (const other of made.values()) {
        if (other.act['kind'] === 'move' && other.act['destination'] === id) {
          other.act['step'] = step;
        }
      }
    }
  }

  // Logic acts outside regions: `all`, `any` and `none` become `and`, `or` and `not`.
  for (const node of ordered) {
    if (removed.has(node.id) || !(node.act.kind in V2_LOGIC)) continue;
    const entry = made.get(node.id)!;
    const kind = V2_LOGIC[node.act.kind]!;
    entry.act['kind'] = kind;
    if (kind === 'not' && node.sources.length > 1) {
      // A `none` of several: not any of them.
      const either = freshId(`${node.id}Either`);
      made.set(either, {
        id: either,
        act: { kind: 'or', selected: node.act.selected, targets: [node.id] },
        order: entry.order - 0.5,
      });
      for (const other of made.values()) {
        if (other.id === either) continue;
        const list = other.act['targets'] as ActId[] | undefined;
        if (list?.includes(node.id)) {
          other.act['targets'] = list.map((t) => (t === node.id ? either : t));
        }
      }
      notes.push(
        `${where}: the \`none\` \`${node.id}\` of several is \`not\` of an \`or\`, \`${either}\`.`,
      );
    }
  }

  // Spatial terms that version 3 has as a select's fields, used anywhere else.
  const FIELDS = new Set([
    'nearest',
    'toward',
    'away',
    'includeSelf',
    'minimize',
    'maximize',
    'all',
    'draw',
    'sample',
  ]);
  for (const entry of made.values()) {
    if (removed.has(entry.id)) continue;
    const fn = entry.act['function'];
    if (typeof fn === 'string' && FIELDS.has(fn)) {
      notes.push(
        `${where}: \`${entry.id}\` calls \`${fn}\`, which is a select's field in version 3, outside a select's set.`,
      );
    }
  }

  // Derives state their value.
  for (const node of ordered) {
    if (node.act.kind !== 'derive') continue;
    upgradeDerive(node, made, where, notes);
  }

  const result: Record<ActId, Act> = {};
  for (const entry of [...made.values()].sort((a, b) => a.order - b.order)) {
    if (removed.has(entry.id)) continue;
    result[entry.id] = clean(entry.act) as unknown as Act;
  }
  checkOrder(nodes, result, where, notes);
  return result;
}

/** A select of version 3 for one exit of a region: its `where`, `cardinality`, `by` and `includeSelf`. */
function selectOf(
  /** The ID the select will have: the region's select's, or a new one for another exit. */
  selectId: ActId,
  v2: V2Act,
  exit: V2Exit | undefined,
  region: V2Region,
  made: Map<ActId, Made>,
  freshId: (base: string) => string,
  /** Said when version 2 took every agent tied best, which version 3 cannot. */
  everyTie: () => void,
): { act: Record<string, unknown>; keep: Set<ActId> } {
  const act: Record<string, unknown> = { ...v2, cardinality: 'one' };
  const keep = new Set<ActId>();
  if (!exit) return { act, keep };
  delete act['cardinality'];
  const where: Term[] = [];
  const termFrom = (node: V2Node): Term => {
    const term: Term = { function: node.act.function! };
    if (node.act.inputs && node.act.inputs.length > 0) term.inputs = node.act.inputs;
    return term;
  };
  for (const node of [...exit.upstream].sort((a, b) => a.topo - b.topo)) {
    if (FILTER_TERMS.has(termOf(node.act) ?? '')) where.push(termFrom(node));
  }
  // The queries that are not spatial, and the logic acts, after the spatial terms, in the order
  // version 2 tested them; what is not a plain conjunction of queries is worked out by evaluates.
  if (!exit.otherwise) {
    const predicate = predicateOf(exit.node, region);
    const conjuncts = (p: Predicate): Predicate[] =>
      p.kind === 'and' ? p.parts.flatMap(conjuncts) : [p];
    const valueOf = (p: Predicate): Value => {
      if (p.kind === 'query') {
        const entry = made.get(p.node.id)!;
        if (selectId === region.select.id) {
          entry.act = clean({ ...entry.act, kind: 'evaluate', targets: undefined });
          keep.add(p.node.id);
          return { evaluate: p.node.id };
        }
        // Another exit's select: an evaluate of its own, on its candidates.
        const id = freshId(`${p.node.id}Also`);
        const inputs = (entry.act['inputs'] as Input[] | undefined)?.map((input) =>
          'selected' in input && input.selected === region.select.id
            ? { ...input, selected: selectId }
            : input,
        );
        made.set(id, {
          id,
          act: clean({
            ...entry.act,
            kind: 'evaluate',
            selected: selectId,
            inputs,
            targets: undefined,
          }),
          order: entry.order + 0.01,
        });
        keep.add(id);
        return { evaluate: id };
      }
      const id = freshId(
        `${selectId}${p.kind === 'not' ? 'Not' : p.kind === 'and' ? 'Both' : 'Either'}`,
      );
      const inputs = p.kind === 'not' ? [valueOf(p.part)] : p.parts.map(valueOf);
      made.set(id, {
        id,
        act: { kind: 'evaluate', selected: selectId, function: p.kind, inputs },
        order: made.get(region.select.id)!.order + 0.9,
      });
      keep.add(id);
      return { evaluate: id };
    };
    for (const part of predicate ? conjuncts(predicate) : []) {
      if (part.kind === 'query') where.push(termFrom(part.node));
      else if (part.kind === 'not') where.push({ function: 'not', inputs: [valueOf(part.part)] });
      else where.push({ function: part.kind, inputs: part.parts.map(valueOf) });
    }
  }
  if (where.length > 0) act['where'] = where;
  const take = takeOf(exit);
  act['cardinality'] = take.cardinality;
  if (take.by !== undefined) act['by'] = take.by;
  if (take.everyTie) everyTie();
  if (exit.terms.has('includeSelf')) act['includeSelf'] = true;
  return { act, keep };
}

/**
 * How many of the set an exit took, and which, as version 2 had it. Version 2
 * could take every agent tied best (`all` with `nearest`, `minimize` or
 * `maximize`); version 3 takes one of them.
 */
function takeOf(exit: V2Exit): {
  cardinality: Cardinality;
  by: Choice | undefined;
  everyTie: boolean;
} {
  const terms = exit.terms;
  const every = terms.has('all');
  const input = (term: string): Value => {
    const found = terms.get(term)!.act.inputs?.[0];
    if (!found || 'multiValue' in found) return { literal: 0 };
    return found;
  };
  const one = (by: Choice) => ({ cardinality: 'one' as const, by, everyTie: every });
  if (terms.has('nearest')) return one('nearest');
  if (terms.has('minimize')) return one({ minimize: input('minimize') });
  if (terms.has('maximize')) return one({ maximize: input('maximize') });
  const none = { by: undefined, everyTie: false };
  if (terms.has('draw')) return { cardinality: { draw: input('draw') }, ...none };
  if (terms.has('sample')) return { cardinality: { sample: input('sample') }, ...none };
  return { cardinality: every ? 'all' : 'one', ...none };
}

/** The acts a flow reaches from some acts, those included. */
function reachedFrom(ids: readonly ActId[], made: Map<ActId, Made>): Set<ActId> {
  const found = new Set<ActId>();
  const pending = [...ids];
  while (pending.length > 0) {
    const id = pending.pop()!;
    if (found.has(id)) continue;
    const entry = made.get(id);
    if (!entry) continue;
    found.add(id);
    pending.push(...((entry.act['targets'] as ActId[] | undefined) ?? []));
    pending.push(...((entry.act['else'] as ActId[] | undefined) ?? []));
  }
  return found;
}

/** Makes an act name another selection in place of one. */
function renameSelection(act: Record<string, unknown>, from: ActId, to: ActId): void {
  for (const field of ['selected', 'destination']) if (act[field] === from) act[field] = to;
  const value = (v: unknown) => {
    if (
      v &&
      typeof v === 'object' &&
      'attribute' in v &&
      (v as Value & { selected?: ActId }).selected === from
    ) {
      (v as { selected?: ActId }).selected = to;
    }
  };
  for (const field of ['parameter', 'agentCount', 'heading', 'distance', 'value'])
    value(act[field]);
  for (const input of (act['inputs'] as Input[] | undefined) ?? []) value(input);
}

/**
 * A derive's value: the evaluate its flow ended at, version 2's value, which
 * is worked out where the derive names it. A select on the way stands on its
 * own. A flow with gates is left as it is, and noted.
 */
function upgradeDerive(node: V2Node, made: Map<ActId, Made>, where: string, notes: string[]): void {
  const entry = made.get(node.id)!;
  const flow = reachedFrom((entry.act['targets'] as ActId[] | undefined) ?? [], made);
  const kinds = [...flow].map((id) => made.get(id)!.act['kind']);
  if (kinds.some((kind) => kind !== 'evaluate' && kind !== 'select')) {
    notes.push(
      `${where}: the derive \`${node.id}\` has gates in its flow, so it is not upgraded; its value must be written as one.`,
    );
    return;
  }
  const terminals = [...flow].filter((id) => {
    const act = made.get(id)!.act;
    return (
      act['kind'] === 'evaluate' && ((act['targets'] as ActId[] | undefined) ?? []).length === 0
    );
  });
  if (terminals.length !== 1) {
    notes.push(
      `${where}: the derive \`${node.id}\` ends at ${terminals.length} evaluates, so it is not upgraded.`,
    );
    return;
  }
  for (const id of flow) {
    const act = made.get(id)!.act;
    delete act['targets'];
    if (act['kind'] === 'select' && act['cardinality'] !== 'one') {
      notes.push(
        `${where}: the derive \`${node.id}\` reads from \`${id}\`, which takes more than one agent; version 2 gave the value for the last, and version 3 reads a value only from a select of cardinality one.`,
      );
    }
  }
  delete entry.act['targets'];
  entry.act['value'] = { evaluate: terminals[0]! };
}

/**
 * Notes acts that run in another order under version 3: the order flows run
 * is upstream first, then the order written, and folding regions into selects
 * may change it for acts whose order was decided by the acts between them.
 */
function checkOrder(
  nodes: Map<ActId, V2Node>,
  result: Record<ActId, Act>,
  where: string,
  notes: string[],
): void {
  const ids = Object.keys(result);
  const order = new Map(ids.map((id, i) => [id, i]));
  const items = ids.map((id) => ({ id, order: order.get(id)! }));
  const byId = new Map(items.map((item) => [item.id, item]));
  const nextOf = (item: { id: ActId }) => {
    const act = result[item.id]!;
    const targets = [...(act.targets ?? []), ...(act.kind === 'select' ? (act.else ?? []) : [])];
    return targets.map((t) => byId.get(t)).filter((t): t is (typeof items)[number] => !!t);
  };
  const v3 = topologicalOrder(items, nextOf)
    .map((item) => item.id)
    .filter((id) => nodes.has(id));
  const v2 = [...nodes.values()]
    .sort((a, b) => a.topo - b.topo)
    .map((node) => node.id)
    .filter((id) => id in result);
  const first = v2.findIndex((id, i) => v3[i] !== id);
  if (first !== -1) {
    notes.push(
      `${where}: the flows run in another order: \`${v3[first]}\` now runs before \`${v2[first]}\`.`,
    );
  }
}

/** Drops fields that are undefined. */
function clean(act: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(act).filter(([, v]) => v !== undefined));
}

// ───────────────────────────── Models ─────────────────────────────

/**
 * Flattens the groups of version 2: each act is held by its agent or style
 * directly, under its own ID if no other act has it, else under the IDs of
 * its groups and its own, run together (`movesStep`).
 */
export function flattenGroups(acts: Record<string, V2Act>): {
  acts: Record<ActId, V2Act>;
  renamed: Map<string, ActId>;
} {
  const paths: [string, V2Act][] = [];
  const visit = (members: Record<string, V2Act>, prefix: string) => {
    for (const [key, act] of Object.entries(members)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (act.kind === 'group') visit(act.members ?? {}, path);
      else paths.push([path, act]);
    }
  };
  visit(acts, '');
  const last = (path: string) => path.slice(path.lastIndexOf('.') + 1);
  const counts = new Map<string, number>();
  for (const [path] of paths) counts.set(last(path), (counts.get(last(path)) ?? 0) + 1);
  const renamed = new Map<string, ActId>();
  for (const [path] of paths) {
    if (!path.includes('.')) continue;
    renamed.set(
      path,
      counts.get(last(path)) === 1
        ? last(path)
        : path
            .split('.')
            .map((part, i) => (i === 0 ? part : part[0]!.toUpperCase() + part.slice(1)))
            .join(''),
    );
  }
  if (renamed.size === 0) return { acts, renamed };
  const ref = (id: unknown) => (typeof id === 'string' ? (renamed.get(id) ?? id) : id);
  const flat: Record<ActId, V2Act> = {};
  for (const [path, act] of paths) {
    const copy: V2Act = { ...act };
    if (copy.targets) copy.targets = copy.targets.map((t) => ref(t) as ActId);
    for (const field of ['selected', 'destination', 'result']) {
      if (field in copy) copy[field] = ref(copy[field]);
    }
    const value = (v: unknown) => {
      if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if ('evaluate' in o) return { ...o, evaluate: ref(o['evaluate']) };
        if ('selected' in o) return { ...o, selected: ref(o['selected']) };
      }
      return v;
    };
    for (const field of ['parameter', 'agentCount', 'heading', 'distance']) {
      if (field in copy) copy[field] = value(copy[field]);
    }
    if (copy.inputs) copy.inputs = copy.inputs.map((input) => value(input) as Input);
    flat[ref(path) as ActId] = copy;
  }
  return { acts: flat, renamed };
}

/**
 * Upgrades the acts of one agent, scape or style from schema version 2 (with
 * no groups) to the present one: to version 3 their form
 * (`upgradeSelections`), then what they compute (`rewriteActs`), then every
 * act a step of a flow again (`flowEveryAct`), as in version 2; then to
 * version 4 (`upgradeActsToV4`), whose selects and derives have their queries
 * and gates in their flows again. Notes what changed beyond the form.
 */
export function upgradeActs(
  acts: Record<ActId, V2Act>,
  where: string,
  notes: string[],
): Record<ActId, Act> {
  const rewritten = rewriteActs(upgradeSelections(acts, where, notes), where, notes);
  const v3 = flowEveryAct(rewritten as Record<ActId, Act>, where, notes);
  return upgradeActsToV4(
    v3 as unknown as Record<string, unknown>,
    where,
    notes,
  ) as unknown as Record<ActId, Act>;
}

/**
 * Upgrades a whole model of schema version 2 (already parsed as JSON, and
 * resolved if it was an overlay) to the present one. Returns the model, not yet
 * checked, and notes of what the upgrade changed beyond the form.
 */
export function upgradeModel(source: Record<string, unknown>): {
  model: Record<string, unknown>;
  notes: string[];
} {
  const notes: string[] = [];
  const model = JSON.parse(JSON.stringify(source)) as typeof source;
  model['schemaVersion'] = MODEL_SCHEMA_VERSION;
  // Attributes are no longer immutable (owner, 2026-12-10): the flag is dropped.
  const dropImmutable = (attributes: unknown) => {
    for (const attribute of Object.values((attributes ?? {}) as Record<string, object>))
      delete (attribute as Record<string, unknown>)['immutable'];
  };
  const upgradeOwner = (owner: Record<string, unknown>, where: string) => {
    dropImmutable(owner['attributes']);
    const spaces = owner['spaces'] as Record<string, Record<string, unknown>> | undefined;
    for (const space of Object.values(spaces ?? {})) dropImmutable(space['attributes']);
    const acts = owner['acts'] as Record<string, V2Act> | undefined;
    if (acts) {
      const { acts: flat, renamed } = flattenGroups(acts);
      owner['acts'] = upgradeActs(flat, where, notes);
      const execution = owner['execution'] as { rules?: string[] } | undefined;
      if (execution?.rules) execution.rules = execution.rules.map((r) => renamed.get(r) ?? r);
    }
    const styles = owner['styles'] as Record<string, Record<string, unknown>> | undefined;
    for (const [id, style] of Object.entries(styles ?? {})) {
      const styleActs = style['acts'] as Record<string, V2Act> | undefined;
      if (styleActs) {
        style['acts'] = upgradeActs(flattenGroups(styleActs).acts, `${where} style ${id}`, notes);
      }
    }
    const agents = owner['agents'] as Record<string, Record<string, unknown>> | undefined;
    for (const [id, agent] of Object.entries(agents ?? {})) {
      upgradeOwner(agent, where ? `${where}.${id}` : id);
    }
  };
  upgradeOwner(model, '');
  return { model, notes };
}

/**
 * Upgrades a model of schema version 2 to the present one and gives it as a model,
 * not yet checked: the notes of what changed are dropped.
 */
export function upgradedModel(source: Record<string, unknown>): Model {
  return upgradeModel(source).model as unknown as Model;
}
