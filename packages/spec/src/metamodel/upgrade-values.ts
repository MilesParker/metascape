// SPDX-License-Identifier: EPL-2.0
//
// The upgrade to schema version 3 of what acts compute (./upgrade.ts does
// their form): derives whose flows have gates state their value with
// `choose`, and accumulators become aggregates (docs/dataflow-review.md, P1, P6).

import { analyseFlows, termsOf, type FlowNode } from './flow-graph';
import type { Act } from './types';

type Plain = Record<string, unknown>;
type Value = Plain;

const targetsOf = (act: Plain): string[] => (act['targets'] as string[] | undefined) ?? [];

/** Rewrites the upgraded acts of one agent, scape or style. */
export function rewriteActs(
  acts: Record<string, unknown>,
  where: string,
  notes: string[],
): Record<string, unknown> {
  let result = JSON.parse(JSON.stringify(acts)) as Record<string, Plain>;
  for (const [id, act] of Object.entries(result)) {
    if (act['kind'] === 'derive' && targetsOf(act).length > 0) {
      gatedDerive(result, id, where, notes);
    }
  }
  // One select at a time: each rewrite changes the graph.
  for (;;) {
    const next = accumulators(result, where, notes);
    if (!next) return result;
    result = next;
  }
}

/**
 * A derive whose flow has gates: version 2 gave the value of the evaluate its
 * flow ended at, of those the gates let it reach (the last, if several). The
 * value is a `choose` among them, each under what let the flow reach it, and
 * the gates are evaluates of their conditions.
 */
function gatedDerive(
  acts: Record<string, Plain>,
  deriveId: string,
  where: string,
  notes: string[],
) {
  const derive = acts[deriveId]!;
  const flow: string[] = [];
  const pending = [...targetsOf(derive)];
  while (pending.length > 0) {
    const id = pending.shift()!;
    if (flow.includes(id) || !acts[id]) continue;
    flow.push(id);
    pending.push(...targetsOf(acts[id]!));
  }
  const sourcesOf = (id: string) =>
    [deriveId, ...flow].filter((source) => targetsOf(acts[source]!).includes(id));
  const kinds = new Set(flow.map((id) => acts[id]!['kind']));
  for (const kind of kinds) {
    if (!['evaluate', 'query', 'and', 'or', 'not'].includes(kind as string)) {
      notes.push(`${where}: PROBLEM: the derive \`${deriveId}\` reaches a ${String(kind)} act`);
      return;
    }
  }
  /** An expression of whether the flow passes an act, as the value of an evaluate, or true. */
  const passes = new Map<string, Value | true>();
  const made: Record<string, Plain> = {};
  const all = (parts: (Value | true)[], fn: 'and' | 'or', id: string): Value | true => {
    const real = parts.filter((p): p is Value => p !== true);
    if (fn === 'and' && real.length === 0) return true;
    if (fn === 'or' && real.length < parts.length) return true;
    if (real.length === 1) return real[0]!;
    made[id] = { kind: 'evaluate', selected: deriveId, function: fn, inputs: real };
    return { evaluate: id };
  };
  const reached = (id: string): Value | true =>
    all(sourcesOf(id).map(passing), 'or', `${id}Reached`);
  const passing = (id: string): Value | true => {
    const known = passes.get(id);
    if (known !== undefined) return known;
    const act = acts[id]!;
    let found: Value | true;
    switch (act['kind']) {
      case 'derive':
        found = true;
        break;
      case 'query': {
        const before = reached(id);
        if (before === true) {
          made[id] = { ...act, kind: 'evaluate', targets: undefined };
          found = { evaluate: id };
        } else {
          made[`${id}Test`] = { ...act, kind: 'evaluate', targets: undefined };
          found = all([before, { evaluate: `${id}Test` }], 'and', id);
        }
        break;
      }
      case 'and':
      case 'or': {
        const parts = sourcesOf(id).map(passing);
        const fn = act['kind'] as 'and' | 'or';
        const real = parts.filter((p): p is Value => p !== true);
        if (fn === 'and' ? real.length === 0 : real.length < parts.length) found = true;
        else if (real.length === 1) found = real[0]!;
        else {
          made[id] = { ...act, kind: 'evaluate', function: fn, inputs: real, targets: undefined };
          found = { evaluate: id };
        }
        break;
      }
      case 'not': {
        const inner = all(sourcesOf(id).map(passing), 'or', `${id}Either`);
        if (inner === true) {
          notes.push(`${where}: PROBLEM: the \`not\` \`${id}\` of \`${deriveId}\` never passes`);
          found = { literal: false };
        } else {
          made[id] = {
            ...act,
            kind: 'evaluate',
            function: 'not',
            inputs: [inner],
            targets: undefined,
          };
          found = { evaluate: id };
        }
        break;
      }
      default:
        found = reached(id);
    }
    passes.set(id, found);
    return found;
  };
  const terminals = flow.filter(
    (id) => acts[id]!['kind'] === 'evaluate' && targetsOf(acts[id]!).length === 0,
  );
  // The last the flow reaches wins, as version 2 kept the last value.
  let value: Value | undefined;
  for (const id of terminals) {
    const condition = reached(id);
    value =
      value === undefined || condition === true
        ? { evaluate: id }
        : { function: 'choose', condition, then: { evaluate: id }, otherwise: value };
  }
  if (!value) {
    notes.push(`${where}: PROBLEM: the derive \`${deriveId}\` reaches no evaluate`);
    return;
  }
  // Each choose an evaluate of its own, named after the derive.
  const chooses: string[] = [];
  const name = (v: Value): Value => {
    if (v['function'] !== 'choose') return v;
    const id = chooses.length === 0 ? `${deriveId}Value` : `${deriveId}Value${chooses.length + 1}`;
    chooses.push(id);
    made[id] = {
      kind: 'evaluate',
      selected: deriveId,
      function: 'choose',
      inputs: [v['condition'], name(v['then'] as Value), name(v['otherwise'] as Value)],
    };
    return { evaluate: id };
  };
  const named = name(value);
  for (const id of flow) {
    const act = acts[id]!;
    if (made[id]) acts[id] = clean(made[id]!);
    else if (act['kind'] === 'evaluate') delete act['targets'];
    else {
      // A gate that became `…Test` and an `and`: the test is the query's, by its own ID's evaluate.
      delete acts[id];
    }
  }
  // What is new goes right after the derive, so a type that extends another keeps its order.
  const fresh = Object.keys(made).filter((id) => !acts[id]);
  const entries = Object.entries(acts);
  for (const [id] of entries) delete acts[id];
  for (const [id, act] of entries) {
    acts[id] = act;
    if (id === deriveId) for (const madeId of fresh) acts[madeId] = clean(made[madeId]!);
  }
  delete derive['targets'];
  derive['value'] = named;
  const unwritten = notes.findIndex((note) =>
    note.startsWith(`${where}: the derive \`${deriveId}\` has gates in its flow`),
  );
  if (unwritten !== -1) notes.splice(unwritten, 1);
  notes.push(
    `${where}: the derive \`${deriveId}\` had gates in its flow; its value is ${chooses.length > 0 ? `\`${chooses[0]}\`, a choose` : 'the evaluate it reached'}.`,
  );
}

function clean(act: Plain): Plain {
  return Object.fromEntries(Object.entries(act).filter(([, v]) => v !== undefined));
}

const ACCUMULATING: Record<string, 'count' | 'add' | 'sub'> = {
  increment: 'count',
  add: 'add',
  sub: 'sub',
};

interface Accumulator {
  set: FlowNode;
  /** The evaluate the set takes its value from. */
  step: string;
  how: 'count' | 'add' | 'sub';
  /** The input worked out on each agent, for `add` and `sub`. */
  value: Value | undefined;
  /** The queries after the select on the way to the set, in order. */
  gates: FlowNode[];
  /** The act the gates end at: the last query, or the `and` of them. */
  gate: FlowNode | undefined;
}

/**
 * Accumulators: a select that takes all, whose flow only sets an attribute
 * outside it once for each agent, adding one or a value. Version 3 says it with
 * an aggregate (docs/dataflow-review.md, P1): the select stands on its own, the
 * queries after it join its `where` (a select of their own when only some
 * sets are behind them), and one set from the aggregate takes the select's
 * place in the order flows run. A set that cleared the attribute to zero
 * earlier in the same flow is dropped when nothing between reads or writes the
 * attribute. Rewrites the first select it can, and returns the new acts, or
 * nothing when none is left.
 */
function accumulators(
  acts: Record<string, Plain>,
  where: string,
  notes: string[],
): Record<string, Plain> | undefined {
  const graph = analyseFlows(acts as unknown as Record<string, Act>, termsOf());
  for (const select of graph.ordered) {
    const act = select.act as unknown as Plain;
    if (act['kind'] !== 'select' || act['cardinality'] !== 'all' || act['else']) continue;
    if (select.sources.length === 0 || select.targets.length === 0) continue;
    const found = accumulatorsOf(acts, graph.ordered, select);
    if (typeof found === 'string') {
      if (found !== '')
        notes.push(`${where}: the select \`${select.id}\` ${found}; left as it is.`);
      continue;
    }
    return rewrite(acts, graph.ordered, select, found, where, notes);
  }
  return undefined;
}

/** The binding an attribute input reads, in an act bound by `selected`. */
const bindingOf = (input: Value, selected: unknown): unknown => input['selected'] ?? selected;

/** The acts a select's flow reaches. */
function flowOf(select: FlowNode): FlowNode[] {
  const flow: FlowNode[] = [];
  const pending = [...select.targets];
  while (pending.length > 0) {
    const node = pending.shift()!;
    if (flow.includes(node)) continue;
    flow.push(node);
    pending.push(...node.targets, ...node.otherwise);
  }
  return flow;
}

/** The queries on the way from a select to an act, joined by `and`; or nothing, for another way. */
function gatesTo(node: FlowNode, select: FlowNode): FlowNode[] | undefined {
  if (node === select) return [];
  if (node.act.kind === 'and') {
    const all: FlowNode[] = [];
    for (const source of node.sources) {
      const some = gatesTo(source, select);
      if (!some) return undefined;
      for (const gate of some) if (!all.includes(gate)) all.push(gate);
    }
    return all.sort((a, b) => a.topo - b.topo);
  }
  if (node.sources.length !== 1) return undefined;
  const before = gatesTo(node.sources[0]!, select);
  if (!before) return undefined;
  return node.act.kind === 'query' ? [...before, node] : before;
}

/** The accumulators of a select's flow, or why it has none ('' when it plainly is not one). */
function accumulatorsOf(
  acts: Record<string, Plain>,
  ordered: readonly FlowNode[],
  select: FlowNode,
): Accumulator[] | string {
  const flow = flowOf(select);
  const inFlow = new Set([select.id, ...flow.map((node) => node.id)]);
  const sets = flow.filter((node) => node.act.kind === 'set');
  if (sets.length === 0) return '';
  for (const node of flow) {
    if (!['query', 'evaluate', 'set', 'and'].includes(node.act.kind)) return '';
  }
  const found: Accumulator[] = [];
  for (const set of sets) {
    const setAct = set.act as unknown as Plain;
    const binding = setAct['selected'] as string;
    if (inFlow.has(binding) || set.targets.some((t) => t.act.kind !== 'set')) return '';
    const stepId = (setAct['parameter'] as Value | undefined)?.['evaluate'] as string | undefined;
    const step = stepId ? acts[stepId] : undefined;
    const how = step ? ACCUMULATING[step['function'] as string] : undefined;
    if (!step || !how || step['kind'] !== 'evaluate') return '';
    const inputs = (step['inputs'] as Value[] | undefined) ?? [];
    const own = inputs[0];
    if (
      !own ||
      own['attribute'] !== setAct['attribute'] ||
      bindingOf(own, step['selected']) !== binding ||
      inputs.length !== (how === 'count' ? 1 : 2)
    ) {
      return '';
    }
    const stepNode = ordered.find((node) => node.id === stepId)!;
    if (!inFlow.has(stepId!) && stepNode.sources.length > 0) return '';
    // The way to the set: through the sets before it, the evaluates, the queries and an `and`.
    let at = set.sources[0];
    while (at && at.act.kind !== 'query' && at.act.kind !== 'and' && at !== select) {
      if (at.sources.length !== 1) return '';
      at = at.sources[0];
    }
    if (set.sources.length !== 1 || !at) return '';
    const gates = gatesTo(at, select);
    if (!gates) return '';
    found.push({
      set,
      step: stepId!,
      how,
      value: inputs[1],
      gates,
      gate: at === select ? undefined : at,
    });
  }
  // Nothing outside the flow may name the select, nor any act of the flow but by the sets' values.
  const named = new Set(found.map((a) => a.step));
  const reached = new Set(ordered.filter((node) => node.sources.length > 0).map((node) => node.id));
  for (const [id, other] of Object.entries(acts)) {
    if (inFlow.has(id) || named.has(id)) continue;
    // A value worked out on each agent of the select, named by its `where` or by the sets' values.
    if (other['kind'] === 'evaluate' && other['selected'] === select.id && !reached.has(id))
      continue;
    const text = JSON.stringify({ ...other, targets: undefined, else: undefined });
    for (const node of [select, ...flow]) {
      if (text.includes(`"${node.id}"`)) return `is named by \`${id}\``;
    }
  }
  return found;
}

/** The evaluates an input names, directly. */
function namedBy(inputs: unknown): string[] {
  const found: string[] = [];
  JSON.stringify(inputs ?? null, (key, value: unknown) => {
    if (key === 'evaluate' && typeof value === 'string') found.push(value);
    return value;
  });
  return found;
}

function rewrite(
  acts: Record<string, Plain>,
  ordered: readonly FlowNode[],
  select: FlowNode,
  found: Accumulator[],
  where: string,
  notes: string[],
): Record<string, Plain> {
  const selectId = select.id;
  const selectAct = acts[selectId]!;
  const flowIds = new Set(flowOf(select).map((node) => node.id));
  const taken = new Set(Object.keys(acts));
  const fresh = (base: string) => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}${n}`;
    taken.add(id);
    return id;
  };
  const capital = (id: string) => id.replace(/^./, (c) => c.toUpperCase());
  /** An input of the flow, in an act bound by `selected`, rebound for an act on the select's agents. */
  const rebind = (input: Value, selected: unknown): Value => {
    if (input['attribute'] === undefined) return input;
    const binding = bindingOf(input, selected);
    const rest = { ...input };
    delete rest['selected'];
    return binding === selectId ? rest : { ...rest, selected: binding };
  };
  // The values worked out on each agent: evaluates bound to the select, reached or not.
  const members = new Set(
    Object.entries(acts)
      .filter(
        ([id, a]) =>
          a['kind'] === 'evaluate' &&
          a['selected'] === selectId &&
          !found.some((f) => f.step === id),
      )
      .map(([id]) => id),
  );
  const closure = (roots: string[]) => {
    const all: string[] = [];
    const pending = roots.filter((id) => members.has(id));
    while (pending.length > 0) {
      const id = pending.shift()!;
      if (all.includes(id)) continue;
      all.push(id);
      pending.push(...namedBy(acts[id]!['inputs']).filter((n) => members.has(n)));
    }
    return all;
  };
  // The sets, by the gates on their way: each gate a select of its own.
  interface Group {
    id: string;
    gates: FlowNode[];
    terms: Plain[];
    values: Value[];
    /** Each member evaluate it needs, by the ID it has for it. */
    names: Map<string, string>;
  }
  const groups = new Map<string, Group>();
  const groupOf = (acc: Accumulator) => groups.get(acc.gate?.id ?? selectId)!;
  for (const acc of found) {
    const key = acc.gate?.id ?? selectId;
    const step = acts[acc.step]!;
    const value = acc.value && rebind(acc.value, step['selected']);
    if (!groups.has(key)) {
      const terms = [
        ...((selectAct['where'] as Plain[] | undefined) ?? []),
        ...acc.gates.map((gate) => {
          const q = gate.act as unknown as Plain;
          const inputs = ((q['inputs'] as Value[] | undefined) ?? []).map((i) =>
            rebind(i, q['selected']),
          );
          return clean({ function: q['function'], inputs: inputs.length > 0 ? inputs : undefined });
        }),
      ];
      groups.set(key, { id: key, gates: acc.gates, terms, values: [], names: new Map() });
    }
    if (value) groups.get(key)!.values.push(value);
  }
  // Each member evaluate to the first select that needs it (the select itself first), copies for the others.
  const ordering = [...groups.values()].sort((a, b) =>
    a.id === selectId ? -1 : b.id === selectId ? 1 : 0,
  );
  const owner = new Map<string, string>();
  for (const group of ordering) {
    for (const id of closure(namedBy([group.terms, group.values]))) {
      if (!owner.has(id)) {
        owner.set(id, group.id);
        group.names.set(id, id);
      } else group.names.set(id, fresh(`${group.id}${capital(id)}`));
    }
  }
  const renamed = <T>(value: T, names: Map<string, string>): T =>
    JSON.parse(
      JSON.stringify(value, (key, v: unknown) =>
        key === 'evaluate' && typeof v === 'string' && names.has(v) ? names.get(v) : v,
      ),
    ) as T;
  const memberAct = (id: string, group: Group): Plain => {
    const act = acts[id]!;
    const inputs = ((act['inputs'] as Value[] | undefined) ?? []).map((i) =>
      rebind(i, act['selected']),
    );
    return clean({
      ...act,
      selected: group.id,
      targets: undefined,
      inputs: inputs.length > 0 ? renamed(inputs, group.names) : undefined,
    });
  };
  const made: [string, Plain][] = [];
  for (const group of groups.values()) {
    const last = group.gates.length > 0 ? acts[group.id] : undefined;
    made.push([
      group.id,
      clean({
        ...selectAct,
        label: last ? last['label'] : selectAct['label'],
        description: last ? last['description'] : selectAct['description'],
        targets: undefined,
        where: renamed(group.terms, group.names),
      }),
    ]);
    for (const [id, name] of group.names) if (id !== name) made.push([name, memberAct(id, group)]);
  }
  const sets: [string, Plain][] = [];
  const cleared: string[] = [];
  const position = new Map(ordered.map((node, i) => [node.id, i]));
  const rootOf = (node: FlowNode): FlowNode => {
    let at = node;
    while (at.sources.length > 0) at = at.sources[0]!;
    return at;
  };
  for (const acc of found) {
    const group = groupOf(acc);
    const setAct = acc.set.act as unknown as Plain;
    const attribute = setAct['attribute'] as string;
    const binding = setAct['selected'] as string;
    const step = acts[acc.step]!;
    const value = acc.value && renamed(rebind(acc.value, step['selected']), group.names);
    const aggregate = fresh(
      acc.how === 'count'
        ? `${group.id}Count`
        : `${group.id}${capital(attribute.slice(attribute.lastIndexOf('.') + 1))}`,
    );
    made.push([
      aggregate,
      clean({
        kind: 'evaluate',
        selected: group.id,
        function: acc.how === 'count' ? 'count' : 'sum',
        inputs: value ? [value] : undefined,
      }),
    ]);
    // A clear to zero earlier in the same flow, with no other write of the attribute between.
    const writes = (id: string) => {
      const a = acts[id]!;
      return a['kind'] === 'set' && a['attribute'] === attribute && a['selected'] === binding;
    };
    const reads = (id: string) => JSON.stringify(acts[id]).includes(`"attribute":"${attribute}"`);
    const at = position.get(selectId)!;
    const root = rootOf(select);
    let clear: FlowNode | undefined;
    for (let i = at - 1; i >= 0; i--) {
      const node = ordered[i]!;
      if (rootOf(node) !== root || flowIds.has(node.id)) continue;
      if (writes(node.id)) {
        const parameter = (node.act as unknown as Plain)['parameter'] as Value;
        if (parameter['constant'] === 'zero' || parameter['literal'] === 0) clear = node;
        break;
      }
    }
    const between = clear
      ? ordered
          .slice(position.get(clear.id)! + 1, at)
          .filter((node) => rootOf(node) === root && !flowIds.has(node.id))
      : [];
    if (clear && !between.some((node) => reads(node.id))) cleared.push(clear.id);
    const total: Value = { evaluate: aggregate };
    if (clear && acc.how !== 'sub') {
      sets.push([acc.set.id, { ...setAct, targets: undefined, parameter: total }]);
    } else {
      const combined = fresh(acc.step);
      made.push([
        combined,
        clean({
          kind: 'evaluate',
          selected: binding,
          function: acc.how === 'sub' ? 'sub' : 'add',
          inputs: [clear ? { constant: 'zero' } : { attribute, selected: binding }, total],
        }),
      ]);
      sets.push([acc.set.id, { ...setAct, targets: undefined, parameter: { evaluate: combined } }]);
      if (!clear) {
        notes.push(
          `${where}: \`${acc.set.id}\` adds the aggregate \`${aggregate}\` to \`${attribute}\`, as nothing clears it in the same flow.`,
        );
      }
    }
  }
  // Out with the flow (but the evaluates the agents' values name), the select's place to the sets.
  const result: Record<string, Plain> = {};
  for (const [id, act] of Object.entries(acts)) {
    if (id === selectId) {
      for (const [madeId, madeAct] of made)
        if (madeId !== id || groups.has(id)) result[madeId] = madeAct;
      for (const [setId, setAct] of sets) result[setId] = clean(setAct);
      continue;
    }
    if (groups.has(id)) continue; // A gate that is now a select: written where the select was.
    if (members.has(id)) {
      const group = owner.get(id);
      if (group !== undefined) result[id] = memberAct(id, groups.get(group)!);
      continue;
    }
    if (flowIds.has(id) || found.some((a) => a.step === id) || cleared.includes(id)) continue;
    result[id] = act;
  }
  const replacement = new Map<string, string[]>([[selectId, sets.map(([id]) => id)]]);
  for (const id of cleared) replacement.set(id, targetsOf(acts[id]!));
  for (const act of Object.values(result)) {
    for (const key of ['targets', 'else']) {
      const list = act[key] as string[] | undefined;
      const expand = (t: string): string[] => replacement.get(t)?.flatMap(expand) ?? [t];
      if (list) act[key] = [...new Set(list.flatMap(expand))];
    }
  }
  const attributes = found.map((a) => `\`${(a.set.act as unknown as Plain)['attribute']}\``);
  notes.push(
    `${where}: the select \`${selectId}\` accumulated ${attributes.join(', ')}; ${groups.has(selectId) ? 'it stands on its own' : 'it is gone'}${
      groups.size > (groups.has(selectId) ? 1 : 0)
        ? `, ${[...groups.keys()]
            .filter((g) => g !== selectId)
            .map((g) => `\`${g}\``)
            .join(', ')} the select${groups.size > 2 ? 's' : ''} of its gates`
        : ''
    }, and ${sets.length === 1 ? 'a set takes' : 'sets take'} the value of an aggregate${cleared.length > 0 ? `; the clear${cleared.length > 1 ? 's' : ''} ${cleared.map((c) => `\`${c}\``).join(', ')} went` : ''}.`,
  );
  return result;
}
