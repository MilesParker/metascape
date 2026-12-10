// SPDX-License-Identifier: EPL-2.0
//
// Compiles the acts of an agent or style, as a model has them (AMF's form), into
// the acts the interpreter and generated code run:
//
// - A select and its region (`regionOf` in ./flow-graph.ts) become one compiled
//   select: the region's conditions its `where`, in the order they are written;
//   `all`, `draw` and `sample` its `cardinality`; `nearest`, `minimize` and
//   `maximize` its `by`; `includeSelf` its field; the `not` after it its `else`;
//   and the acts after the region its targets. A condition joined by `or`, or
//   negated by a `not` inside the region, becomes a term of that function whose
//   inputs are the conditions, made evaluates of the same ID. The evaluates
//   worked out on each candidate are worked out where the terms name them.
// - A derive's flow becomes its value: the last evaluate its flow reaches, as
//   AMF's generator returns it. Where gates make the flow end on more than one
//   evaluate, the value chooses between them by the gates (`choose`), and each
//   gate becomes an evaluate of the same ID. The acts of the flow are worked
//   out where the value names them.
//
// What cannot be compiled is reported, and the checker says so at the act.
import { analyseFlows, isTake, type FlowNode, type TermOf } from './flow-graph';
import { actsOf } from './model-index';
import type {
  Act,
  ActId,
  Cardinality,
  Choice,
  CompiledAct,
  CompiledDerive,
  CompiledSelect,
  EvaluateAct,
  Input,
  Term,
  Value,
} from './types';

/** Where a compiled select's or derive's fields came from: the acts of the model. */
export interface SelectOrigins {
  /** For each term of a select's `where`, the query or logic act it was made from. */
  readonly where: readonly ActId[];
  /** The query that gave a select's `cardinality`. */
  readonly cardinality?: ActId | undefined;
  /** The query that gave a select's `by`. */
  readonly by?: ActId | undefined;
}

/** A model's acts compiled, with what could not be. */
export interface CompiledActs {
  readonly acts: Record<ActId, CompiledAct>;
  /**
   * The acts no flow reaches once compiled, worked out where they are named:
   * the evaluates of a select's region, and the acts of a derive's flow.
   */
  readonly standing: ReadonlySet<ActId>;
  /** For each compiled select, where its fields came from. */
  readonly origins: ReadonlyMap<ActId, SelectOrigins>;
  /** The acts compiling made (the choices of a gated derive), each with the act it was made for. */
  readonly madeFor: ReadonlyMap<ActId, ActId>;
  /** What could not be compiled, by the act to report it at. */
  readonly problems: readonly { readonly act: ActId; readonly message: string }[];
}

type Mutable = Record<string, unknown>;

/** Compiles the acts of an agent or style (see the top of this file). */
export function compileActs(acts: Record<ActId, Act> | undefined, termOf: TermOf): CompiledActs {
  const graph = analyseFlows(acts, termOf);
  const out: Record<ActId, Mutable> = {};
  for (const [id, act] of actsOf(acts)) out[id] = { ...act };
  const standing = new Set<ActId>();
  const origins = new Map<ActId, SelectOrigins>();
  const problems: { act: ActId; message: string }[] = [];
  const problem = (act: ActId, message: string) => problems.push({ act, message });
  const madeFor = new Map<ActId, ActId>();
  let made = 0;
  const fresh = (base: string) => {
    let id = `${base}Choice${++made}`;
    while (Object.hasOwn(out, id) || madeFor.has(id)) id = `${base}Choice${++made}`;
    madeFor.set(id, base);
    return id;
  };

  for (const select of graph.ordered) {
    const region = select.region;
    if (select.act.kind !== 'select' || region === undefined) continue;
    const act = select.act;
    // Every leaf of the region must lead on to the same acts: one choice, as a select has one.
    const next = new Set(region.next.map((node) => node.id));
    for (const leaf of region.leaves) {
      const out = leaf.targets.filter((target) => !region.members.has(target));
      if (out.length !== next.size || out.some((target) => !next.has(target.id))) {
        problem(
          leaf.id,
          `The flow leaves the queries of \`${select.id}\` at more than one place. A select takes its agents once: join its queries (\`and\`) where the flow leaves them, or make a second select.`,
        );
        break;
      }
    }
    const items = new Map<ActId, { term: Term; order: number }>();
    // An act of the region as a condition worked out on a candidate: an evaluate of the same ID.
    const asEvaluate = (node: FlowNode): ActId | undefined => {
      if (
        node.act.kind === 'query' &&
        termOf(node.act.function) === undefined &&
        !isTake(node.act.function)
      ) {
        out[node.id] = evaluate(select.id, node.act.function, node.act.inputs, node.act);
        standing.add(node.id);
        return node.id;
      }
      if (node.act.kind === 'and' || node.act.kind === 'or' || node.act.kind === 'not') {
        const inputs = node.sources.map(asEvaluate);
        if (inputs.some((input) => input === undefined)) return undefined;
        out[node.id] = evaluate(
          select.id,
          node.act.kind,
          inputs.map((input) => ({ evaluate: input! })),
          node.act,
        );
        standing.add(node.id);
        return node.id;
      }
      problem(
        node.id,
        `Only conditions can be joined by \`or\` or negated by \`not\` among the queries of \`${select.id}\`: a spatial term or a take (\`all\`, \`nearest\`, …) holds for every agent the select takes.`,
      );
      return undefined;
    };
    const visit = (node: FlowNode, seen: Set<FlowNode>) => {
      if (seen.has(node) || node === select || region.candidates.has(node)) return;
      seen.add(node);
      if (node.act.kind === 'query') {
        if (!isTake(node.act.function)) {
          items.set(node.id, {
            term: {
              function: node.act.function,
              ...(node.act.inputs && { inputs: node.act.inputs }),
            },
            order: node.order,
          });
        }
      } else if (node.act.kind === 'or' || node.act.kind === 'not') {
        const id = asEvaluate(node);
        if (id !== undefined) {
          const made = out[id] as unknown as EvaluateAct;
          items.set(node.id, {
            term: { function: made.function, inputs: made.inputs! },
            order: node.order,
          });
          // The term names the conditions; the act itself is not one.
          delete out[id];
          standing.delete(id);
        }
        return;
      }
      for (const source of node.sources) visit(source, seen);
    };
    const seen = new Set<FlowNode>();
    for (const leaf of region.leaves) visit(leaf, seen);
    const ordered = [...items.entries()].sort((a, b) => a[1].order - b[1].order);

    let cardinality: Cardinality = 'one';
    let cardinalityFrom: ActId | undefined;
    let by: Choice | undefined;
    let byFrom: ActId | undefined;
    const valueOf = (node: FlowNode): Value | undefined => {
      const input = (node.act as { inputs?: Input[] }).inputs?.[0];
      if (input === undefined || 'multiValue' in input) {
        problem(node.id, `\`${(node.act as { function: string }).function}\` needs a value.`);
        return undefined;
      }
      return input;
    };
    for (const [take, node] of region.takes) {
      if (take === 'includeSelf') continue;
      if (take === 'all' || take === 'draw' || take === 'sample') {
        if (cardinalityFrom !== undefined) {
          problem(
            node.id,
            `\`${select.id}\` already says how many it takes, by \`${cardinalityFrom}\`.`,
          );
          continue;
        }
        cardinalityFrom = node.id;
        if (take === 'all') cardinality = 'all';
        else {
          const count = valueOf(node);
          if (count) cardinality = take === 'draw' ? { draw: count } : { sample: count };
        }
      } else {
        if (byFrom !== undefined) {
          problem(node.id, `\`${select.id}\` already says which agent it takes, by \`${byFrom}\`.`);
          continue;
        }
        byFrom = node.id;
        if (take === 'nearest') by = 'nearest';
        else {
          const value = valueOf(node);
          if (value) by = take === 'minimize' ? { minimize: value } : { maximize: value };
        }
      }
    }
    const compiled: CompiledSelect = {
      ...(act as Omit<typeof act, 'kind'>),
      kind: 'select',
      targets: region.next.length > 0 ? region.next.map((node) => node.id) : undefined,
      ...(ordered.length > 0 && { where: ordered.map(([, item]) => item.term) }),
      cardinality,
      ...(by !== undefined && { by }),
      ...(region.takes.has('includeSelf') && { includeSelf: true }),
      ...(region.otherwise && { else: region.otherwise.targets.map((node) => node.id) }),
    };
    out[select.id] = compiled as unknown as Mutable;
    origins.set(select.id, {
      where: ordered.map(([id]) => id),
      cardinality: cardinalityFrom,
      by: byFrom,
    });
    for (const member of region.members) {
      if (region.candidates.has(member)) {
        out[member.id] = { ...out[member.id], targets: undefined };
        standing.add(member.id);
      } else if (!standing.has(member.id)) {
        delete out[member.id];
      }
    }
  }

  for (const derive of graph.ordered) {
    if (derive.act.kind !== 'derive') continue;
    // The acts of its flow, past the regions of the selects in it.
    const flow: FlowNode[] = [];
    const reached = new Set<FlowNode>();
    const pending = [...derive.targets];
    while (pending.length > 0) {
      const node = pending.shift()!;
      if (reached.has(node)) continue;
      reached.add(node);
      flow.push(node);
      pending.push(...node.targets);
    }
    const inRegion = (node: FlowNode) => node.region !== undefined && node.region.select !== node;
    const gates = flow.filter(
      (node) =>
        !inRegion(node) &&
        (node.act.kind === 'query' ||
          node.act.kind === 'and' ||
          node.act.kind === 'or' ||
          node.act.kind === 'not'),
    );
    const ends = flow
      .filter(
        (node) => node.act.kind === 'evaluate' && !inRegion(node) && node.targets.length === 0,
      )
      .sort((a, b) => a.topo - b.topo);
    for (const node of flow) {
      standing.add(node.id);
      if (Object.hasOwn(out, node.id))
        out[node.id] = { ...out[node.id], targets: undefined, else: undefined };
    }
    const rest: Mutable = { ...derive.act };
    delete rest['targets'];
    const value = (input: Value): CompiledDerive =>
      ({ ...rest, kind: 'derive', value: input }) as unknown as CompiledDerive;
    if (ends.length === 0) {
      problem(
        derive.id,
        'This derive has no value: its value is the last evaluate its flow reaches, and its flow reaches none.',
      );
      out[derive.id] = value({ literal: 0 }) as unknown as Mutable;
      continue;
    }
    if (gates.length === 0) {
      if (ends.length > 1) {
        problem(
          derive.id,
          `This derive's flow ends on more than one evaluate (${ends.map((end) => `\`${end.id}\``).join(', ')}), and no gate chooses between them: its value is the last evaluate its flow reaches.`,
        );
      }
      out[derive.id] = value({ evaluate: ends[0]!.id }) as unknown as Mutable;
      continue;
    }
    // Gates: each becomes an evaluate of whether the flow reaches past it.
    const conditions = new Map<FlowNode, Value | true>();
    const conditionOf = (node: FlowNode): Value | true => {
      if (node === derive) return true;
      // Past a select in the flow, its region decides nothing for the derive: the select's place does.
      if (inRegion(node)) return conditionOf(node.region!.select);
      const known = conditions.get(node);
      if (known !== undefined) return known;
      conditions.set(node, true);
      const fromSources = () => {
        const all = node.sources.map(conditionOf);
        if (all.includes(true)) return true;
        if (all.length === 1) return all[0] as Value;
        const id = fresh(node.id);
        out[id] = evaluate(derive.id, 'or', all as Value[]);
        standing.add(id);
        return { evaluate: id };
      };
      let condition: Value | true;
      const act = node.act;
      if (act.kind === 'query') {
        const before = fromSources();
        if (before === true) {
          out[node.id] = evaluate(act.selected, act.function, act.inputs, act);
        } else {
          const test = fresh(node.id);
          out[test] = evaluate(act.selected, act.function, act.inputs);
          standing.add(test);
          out[node.id] = evaluate(derive.id, 'and', [{ evaluate: test }, before], act);
        }
        condition = { evaluate: node.id };
      } else if (act.kind === 'and' || act.kind === 'or') {
        const inputs = node.sources.map(conditionOf).filter((input) => input !== true) as Value[];
        out[node.id] =
          inputs.length === 0
            ? evaluate(derive.id, 'identity', [{ literal: true }], act)
            : evaluate(derive.id, act.kind, inputs, act);
        condition = { evaluate: node.id };
      } else if (act.kind === 'not') {
        const inputs = node.sources.map(conditionOf).filter((input) => input !== true) as Value[];
        const negated = inputs.length === 1 ? inputs[0]! : { evaluate: fresh(node.id) };
        if (inputs.length !== 1 && 'evaluate' in negated) {
          out[negated.evaluate] = evaluate(derive.id, 'or', inputs);
          standing.add(negated.evaluate);
        }
        out[node.id] = evaluate(derive.id, 'not', [negated], act);
        condition = { evaluate: node.id };
      } else {
        condition = fromSources();
      }
      conditions.set(node, condition);
      return condition;
    };
    let chosen: Value = { evaluate: ends[ends.length - 1]!.id };
    for (const end of ends.slice(0, -1).reverse()) {
      const condition = conditionOf(end);
      if (condition === true) {
        problem(
          end.id,
          'The derive reaches this evaluate whatever its gates decide, and another one too: its value is the one evaluate its flow reaches.',
        );
        continue;
      }
      const id = fresh(derive.id);
      out[id] = evaluate(derive.id, 'choose', [condition, { evaluate: end.id }, chosen]);
      standing.add(id);
      chosen = { evaluate: id };
    }
    out[derive.id] = value(chosen) as unknown as Mutable;
  }

  return {
    acts: out as unknown as Record<ActId, CompiledAct>,
    standing,
    origins,
    madeFor,
    problems,
  };
}

/** An evaluate made from an act of the model, keeping its label and description. */
function evaluate(
  selected: ActId,
  fn: string,
  inputs: readonly Input[] | undefined,
  from?: Act,
): Mutable {
  return {
    kind: 'evaluate',
    ...(from?.label !== undefined && { label: from.label }),
    ...(from?.description !== undefined && { description: from.description }),
    selected,
    function: fn,
    ...(inputs && inputs.length > 0 && { inputs: [...inputs] }),
  };
}
