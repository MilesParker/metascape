// SPDX-License-Identifier: EPL-2.0
//
// Upgrades the acts of an agent, scape or style from schema version 3 to 4,
// AMF's form again (docs/dataflow-review.md, the owner's rulings of
// 2026-12-09):
//
// - A select's fields become the acts after it, its region: each term of its
//   `where` a query, in order (a term of `and`, `or` or `not` over evaluates
//   worked out on each candidate a logic act over the queries those evaluates
//   become); its cardinality and `by` the queries `all`, `draw`, `sample`,
//   `nearest`, `minimize` and `maximize`; `includeSelf` the query of that name.
//   The evaluates its terms work out on each candidate come first, in one chain
//   from the select, and the queries that read them after. Where more than one
//   act ends the region, an `and` joins them, and the flow goes on from it to
//   the select's targets; its `else` from a `not` after it.
// - A derive's value becomes its flow: every act the value names, in the order
//   they are worked out, in one chain from the derive, the value's evaluate
//   last. A value of `choose` (version 3's gated derive) is left, and noted.
//
// What it cannot do is noted as a PROBLEM.
import { actsOf } from './model-index';

type Plain = Record<string, unknown>;
type Acts = Record<string, Plain>;

const LOGIC = new Set(['and', 'or', 'not']);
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

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The evaluates and selections a list of values names. */
function namedIn(values: unknown): string[] {
  const found: string[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (isPlain(value)) {
      if (typeof value['evaluate'] === 'string') found.push(value['evaluate']);
      else if (typeof value['attribute'] === 'string' && typeof value['selected'] === 'string') {
        found.push(value['selected']);
      }
    }
  };
  visit(values);
  return found;
}

/** The values a version 3 act reads. */
function valuesOf(act: Plain): unknown[] {
  const values: unknown[] = [];
  for (const key of ['inputs', 'parameter', 'agentCount', 'heading', 'distance', 'value']) {
    if (key in act) values.push(act[key]);
  }
  for (const term of (act['where'] as Plain[] | undefined) ?? []) values.push(term['inputs']);
  const cardinality = act['cardinality'];
  if (isPlain(cardinality)) values.push(Object.values(cardinality));
  const by = act['by'];
  if (isPlain(by)) values.push(Object.values(by));
  return values;
}

/** What a version 3 act names: its selection and what its values name. */
function namesOf(act: Plain): string[] {
  const names = namedIn(valuesOf(act));
  if (typeof act['selected'] === 'string') names.unshift(act['selected']);
  return [...new Set(names)];
}

/**
 * Upgrades the acts of one owner from version 3 to 4 (see the top of this
 * file). `where` names the owner in notes.
 */
export function upgradeActsToV4(
  source: Record<string, unknown>,
  where: string,
  notes: string[],
): Plain {
  const acts: Acts = {};
  for (const [id, act] of actsOf(source as Acts)) acts[id] = { ...act };
  const has = (id: string) => Object.hasOwn(acts, id);
  const fresh = (base: string) => {
    let id = base;
    for (let n = 2; has(id) || added.has(id); n++) id = `${base}${n}`;
    added.add(id);
    return id;
  };
  const added = new Set<string>();
  /** New acts to write just after an act, in order. */
  const after = new Map<string, [string, Plain][]>();
  const insert = (at: string, id: string, act: Plain) => {
    const list = after.get(at) ?? [];
    list.push([id, act]);
    after.set(at, list);
  };
  /** Whether an act is worked out on each candidate of a select: its selection leads back to it. */
  const workedOutOn = (id: string, select: string, seen = new Set<string>()): boolean => {
    if (id === select) return true;
    if (seen.has(id) || !has(id)) return false;
    seen.add(id);
    const selected = acts[id]!['selected'];
    return typeof selected === 'string' && workedOutOn(selected, select, seen);
  };
  /** The acts named from some values, transitively, that `within` admits, in the order they are worked out. */
  const chainOf = (start: string[], within: (id: string) => boolean): string[] => {
    const order: string[] = [];
    const seen = new Set<string>();
    const visit = (id: string) => {
      if (seen.has(id) || !has(id) || !within(id)) return;
      seen.add(id);
      for (const name of namesOf(acts[id]!)) visit(name);
      order.push(id);
    };
    start.forEach(visit);
    return order;
  };
  const sourcesOf = (id: string) =>
    Object.entries(acts).filter(([, act]) =>
      [
        ...((act['targets'] as string[] | undefined) ?? []),
        ...((act['else'] as string[] | undefined) ?? []),
      ].includes(id),
    );

  // Derives first: their chains name the selects that then get regions.
  for (const [id, act] of Object.entries(acts)) {
    if (act['kind'] !== 'derive') continue;
    const value = act['value'];
    delete act['value'];
    if (!isPlain(value) || typeof value['evaluate'] !== 'string') {
      notes.push(
        `${where} derive ${id}: PROBLEM: its value is not an evaluate; left without a flow`,
      );
      continue;
    }
    if (acts[value['evaluate']]?.['function'] === 'choose') {
      gate(id, value['evaluate']);
      continue;
    }
    // What a select in the chain works out on each candidate goes into its region, not the chain.
    const selects = new Set<string>();
    const chain = chainOf([value['evaluate']], (other) => {
      const kind = acts[other]!['kind'] as string;
      if (ROOTS.has(kind)) return false;
      for (const select of selects)
        if (other !== select && workedOutOn(other, select) && candidateOf(select, other))
          return false;
      if (kind === 'select') selects.add(other);
      return true;
    });
    for (const member of chain) {
      if (sourcesOf(member).length > 0) {
        notes.push(`${where} derive ${id}: PROBLEM: ${member} is in another flow already`);
      }
    }
    act['targets'] = chain.length > 0 ? [chain[0]] : undefined;
    chain.forEach((member, i) => {
      const next = chain[i + 1];
      acts[member]!['targets'] = next !== undefined ? [next] : undefined;
    });
  }

  /**
   * A derive whose value chooses (version 3's gated derive) gets gates again:
   * each condition a query or logic act in its flow, and each value its
   * `choose` can give at the end of the flow that passes the gates leading to it.
   */
  function gate(derive: string, value: string): void {
    const leaves: { value: string; conditions: { id: string; negated: boolean }[] }[] = [];
    const conditions = new Set<string>();
    const walk = (at: string, path: { id: string; negated: boolean }[]) => {
      const act = acts[at]!;
      if (act['function'] !== 'choose') {
        leaves.push({ value: at, conditions: path });
        return;
      }
      const [condition, then, otherwise] = (act['inputs'] as Plain[] | undefined) ?? [];
      const ids = [condition, then, otherwise].map((input) =>
        isPlain(input) && typeof input['evaluate'] === 'string' && has(input['evaluate'])
          ? input['evaluate']
          : undefined,
      );
      if (ids.some((input) => input === undefined)) {
        notes.push(
          `${where} derive ${derive}: PROBLEM: ${at} chooses between what are not evaluates`,
        );
        return;
      }
      delete acts[at];
      conditions.add(ids[0]!);
      walk(ids[1]!, [...path, { id: ids[0]!, negated: false }]);
      walk(ids[2]!, [...path, { id: ids[0]!, negated: true }]);
    };
    walk(value, []);
    const gates = new Map<string, string>();
    const gateOf = (condition: string): string => {
      const known = gates.get(condition);
      if (known) return known;
      gates.set(condition, condition);
      const act = acts[condition]!;
      const fn = act['function'] as string;
      const inputs = (act['inputs'] as Plain[] | undefined) ?? [];
      const own = pick(act, ['label', 'description']);
      if (LOGIC.has(fn) && inputs.every((input) => typeof input['evaluate'] === 'string')) {
        acts[condition] = { ...own, kind: fn, selected: act['selected'] };
        for (const input of inputs) addTo(gateOf(input['evaluate'] as string), condition);
      } else {
        acts[condition] = {
          ...own,
          kind: 'query',
          selected: act['selected'],
          function: fn,
          ...(act['inputs'] !== undefined && { inputs: act['inputs'] }),
        };
        addTo(derive, condition);
      }
      return condition;
    };
    const negations = new Map<string, string>();
    const notOf = (condition: string): string => {
      const known = negations.get(condition);
      if (known) return known;
      const id = fresh(`not${capital(condition)}`);
      negations.set(condition, id);
      insert(condition, id, { kind: 'not', selected: acts[condition]!['selected'] ?? derive });
      addTo(gateOf(condition), id, true);
      return id;
    };
    const placed = new Set<string>();
    for (const leaf of leaves) {
      const passed = leaf.conditions.map((c) => (c.negated ? notOf(c.id) : gateOf(c.id)));
      let from = derive;
      if (passed.length === 1) from = passed[0]!;
      else if (passed.length > 1) {
        from = fresh(`${leaf.value}When`);
        insert(leaf.value, from, {
          kind: 'and',
          selected: acts[leaf.value]!['selected'] ?? derive,
        });
        for (const p of passed) addTo(p, from, true);
      }
      const chain = chainOf([leaf.value], (other) => {
        const kind = acts[other]!['kind'] as string;
        return (
          !ROOTS.has(kind) && !conditions.has(other) && !gates.has(other) && !placed.has(other)
        );
      });
      chain.forEach((member, i) => {
        placed.add(member);
        acts[member]!['targets'] = i + 1 < chain.length ? [chain[i + 1]] : undefined;
      });
      if (chain.length > 0) addTo(from, chain[0]!, true);
    }
  }
  /** Adds a target to an act, or to one made new (`made`). */
  function addTo(from: string, to: string, made = false) {
    const act = acts[from] ?? [...after.values()].flat().find(([id]) => id === from)?.[1];
    if (!act) return;
    void made;
    const targets = (act['targets'] as string[] | undefined) ?? [];
    if (!targets.includes(to)) act['targets'] = [...targets, to];
  }

  /** Whether `other` is named from a select's own values, worked out on each of its candidates. */
  function candidateOf(select: string, other: string): boolean {
    return candidatesOf(select).includes(other);
  }
  function candidatesOf(select: string): string[] {
    const act = acts[select]!;
    const own = namedIn([
      ...((act['where'] as Plain[] | undefined) ?? []).map((term) => term['inputs']),
      isPlain(act['by']) ? Object.values(act['by']) : [],
    ]);
    return chainOf(own, (id) => id !== select && workedOutOn(id, select));
  }

  for (const [id, act] of Object.entries(acts)) {
    if (act['kind'] !== 'select') continue;
    const where3 = (act['where'] as Plain[] | undefined) ?? [];
    const cardinality = act['cardinality'];
    const by = act['by'];
    const includeSelf = act['includeSelf'] === true;
    const otherwise = act['else'] as string[] | undefined;
    const next = (act['targets'] as string[] | undefined) ?? [];
    const candidates = candidatesOf(id);
    for (const key of ['where', 'cardinality', 'by', 'includeSelf', 'else']) delete act[key];

    for (const candidate of candidates) {
      if (acts[candidate]!['kind'] !== 'evaluate') {
        notes.push(
          `${where} select ${id}: PROBLEM: works out ${candidate}, not an evaluate, on each candidate`,
        );
      }
    }
    // Evaluates a logic term combines become queries and logic acts; the others stay evaluates.
    const converted = new Set<string>();
    const asCondition = (evaluate: string, parent?: string): string | undefined => {
      const e = acts[evaluate];
      if (!e || e['kind'] !== 'evaluate' || e['selected'] !== id) return undefined;
      const users = Object.entries(acts).filter(
        ([other, act]) =>
          other !== evaluate && other !== parent && namedIn(valuesOf(act)).includes(evaluate),
      );
      if (users.length > 0) {
        notes.push(
          `${where} select ${id}: PROBLEM: ${evaluate} is named elsewhere; left an evaluate`,
        );
        return undefined;
      }
      const fn = e['function'] as string;
      const ofEvaluates = ((e['inputs'] as Plain[] | undefined) ?? []).every(
        (input) => typeof input['evaluate'] === 'string',
      );
      if (LOGIC.has(fn) && ofEvaluates) {
        const inputs = (e['inputs'] as Plain[] | undefined) ?? [];
        const parts = inputs.map((input) =>
          typeof input['evaluate'] === 'string'
            ? asCondition(input['evaluate'], evaluate)
            : undefined,
        );
        if (parts.some((part) => part === undefined)) return undefined;
        converted.add(evaluate);
        acts[evaluate] = { ...pick(e, ['label', 'description']), kind: fn, selected: id };
        for (const part of parts) addTarget(part!, evaluate);
        return evaluate;
      }
      converted.add(evaluate);
      acts[evaluate] = {
        ...pick(e, ['label', 'description']),
        kind: 'query',
        selected: id,
        function: fn,
        ...(e['inputs'] !== undefined && { inputs: e['inputs'] }),
      };
      return evaluate;
    };
    function addTarget(from: string, to: string) {
      const targets = (acts[from]!['targets'] as string[] | undefined) ?? [];
      if (!targets.includes(to)) acts[from]!['targets'] = [...targets, to];
    }
    /** Acts that start from the select (or after the candidates' chain) and end the region. */
    const heads: string[] = [];
    const starts: { id: string; afterChain: boolean }[] = [];
    const namesCandidate = (values: unknown) =>
      namedIn(values).some((name) => candidates.includes(name) || converted.has(name));
    const query = (fn: string, inputs: unknown[] | undefined) => {
      const qid = fresh(`${id}${capital(fn)}`);
      insert(id, qid, {
        kind: 'query',
        selected: id,
        function: fn,
        ...(inputs && inputs.length > 0 && { inputs }),
      });
      starts.push({ id: qid, afterChain: namesCandidate(inputs) });
      heads.push(qid);
    };
    for (const term of where3) {
      const fn = term['function'] as string;
      const inputs = term['inputs'] as Plain[] | undefined;
      if (LOGIC.has(fn) && inputs?.every((input) => typeof input['evaluate'] === 'string')) {
        const parts = inputs.map((input) => asCondition(input['evaluate'] as string));
        if (parts.every((part) => part !== undefined)) {
          const lid = fresh(`${id}${capital(fn)}`);
          insert(id, lid, { kind: fn, selected: id });
          for (const part of parts) addTarget(part!, lid);
          heads.push(lid);
          continue;
        }
      }
      query(fn, inputs);
    }
    if (cardinality === 'all') query('all', undefined);
    else if (isPlain(cardinality)) {
      const [fn, count] = Object.entries(cardinality)[0]!;
      query(fn, [count]);
    }
    if (by === 'nearest') query('nearest', undefined);
    else if (isPlain(by)) {
      const [fn, value] = Object.entries(by)[0]!;
      query(fn, [value]);
    }
    if (includeSelf) query('includeSelf', undefined);

    // The conditions made from evaluates start where the queries reading candidates do.
    const conditionStarts = [...converted].filter((c) => {
      const kind = acts[c]!['kind'];
      return kind === 'query';
    });
    const chain = candidates.filter((c) => !converted.has(c));
    for (const c of chain) delete acts[c]!['targets'];
    chain.forEach((c, i) => {
      if (i + 1 < chain.length) acts[c]!['targets'] = [chain[i + 1]];
    });
    const last = chain[chain.length - 1];
    const fromSelect: string[] = [];
    if (chain.length > 0) fromSelect.push(chain[0]!);
    const fromChain: string[] = [];
    for (const start of starts) (start.afterChain && last ? fromChain : fromSelect).push(start.id);
    for (const c of conditionStarts) {
      const reads = namesCandidate(acts[c]!['inputs']);
      (reads && last ? fromChain : fromSelect).push(c);
    }
    if (last) acts[last]!['targets'] = fromChain.length > 0 ? fromChain : undefined;
    // Queries made new are written after the select; set the targets of each when written.
    const pendingTargets = new Map<string, string[]>();
    let end: string | undefined;
    if (heads.length === 1) end = heads[0];
    else if (heads.length > 1) {
      end = fresh(`${id}Found`);
      insert(id, end, { kind: 'and', selected: id });
      for (const head of heads) pendingTargets.set(head, [end]);
    }
    if (end !== undefined) {
      const exits = [...next];
      if (otherwise) {
        const nothing = fresh(`${id}Nothing`);
        insert(id, nothing, { kind: 'not', selected: id, targets: otherwise });
        exits.push(nothing);
      }
      pendingTargets.set(end, [...(pendingTargets.get(end) ?? []), ...exits]);
      act['targets'] = fromSelect.length > 0 ? fromSelect : undefined;
    } else {
      // No queries: the select leads on as it did, and its else from a `not` after it.
      const exits = [...next];
      if (otherwise) {
        const nothing = fresh(`${id}Nothing`);
        insert(id, nothing, { kind: 'not', selected: id, targets: otherwise });
        exits.push(nothing);
      }
      act['targets'] = [...fromSelect, ...exits].length > 0 ? [...fromSelect, ...exits] : undefined;
    }
    for (const [at, targets] of pendingTargets) {
      const made = (after.get(id) ?? []).find(([made]) => made === at)?.[1] ?? acts[at];
      if (!made) continue;
      const existing = (made['targets'] as string[] | undefined) ?? [];
      made['targets'] = [...existing, ...targets.filter((t) => !existing.includes(t))];
    }
  }

  // Write the acts in order, the new ones just after the act they belong to.
  const result: Plain = {};
  for (const [id, act] of Object.entries(acts)) {
    result[id] = clean(act);
    for (const [made, madeAct] of after.get(id) ?? []) result[made] = clean(madeAct);
  }
  return result;
}

function pick(act: Plain, keys: string[]): Plain {
  const out: Plain = {};
  for (const key of keys) if (act[key] !== undefined) out[key] = act[key];
  return out;
}

/**
 * Drops fields that are undefined. `targets` keeps its place; where it is new
 * (last), it goes after `selected`, or last.
 */
function clean(act: Plain): Plain {
  const keys = Object.keys(act).filter((key) => act[key] !== undefined);
  const out: Plain = {};
  const isNew = keys[keys.length - 1] === 'targets' && keys.includes('selected');
  for (const key of keys) {
    if (isNew && key === 'targets') continue;
    out[key] = act[key];
    if (isNew && key === 'selected') out['targets'] = act['targets'];
  }
  return out;
}
