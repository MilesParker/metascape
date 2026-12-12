// SPDX-License-Identifier: EPL-2.0
//
// The colour a style gives each value of a state or boolean attribute, read
// from the style's flow rather than from a run. A style is a rule of acts:
// where a query `status == exposed`, fed by the rule alone, flows into
// `colorYellow` and on to a mark, an exposed agent is drawn yellow. A `not` of
// such a query stands for the other values: where `on` (a boolean) flows into
// `colorGreen` and its `not` into `colorBlack`, a cell that is off is drawn
// black.
import type { Color } from '@metascape/engine';
import { analyseFlows, termsOf, type FlowNode } from './flow-graph';
import { NAMED_COLORS, unitRgb } from './functions';
import type { Agent, AttributeRef, Input, Scape, Style } from './types';

/** A value of a state or boolean attribute: an option's ID, or true or false. */
export type AttributeValue = string | boolean;

const DRAWS: ReadonlySet<string> = new Set(['graphicFill', 'graphicOutline']);
const EQUALS: ReadonlySet<string> = new Set(['identical', 'equal']);

/** The colour an evaluate act sets, if it is a colour function whose colour is fixed. */
function colorSet(node: FlowNode): Color | 'unknown' | undefined {
  const act = node.act;
  if (act.kind !== 'evaluate') return undefined;
  if (Object.hasOwn(NAMED_COLORS, act.function)) {
    return NAMED_COLORS[act.function as keyof typeof NAMED_COLORS];
  }
  if (act.function !== 'colorRGB') return undefined;
  const channels = (act.inputs ?? []).map((input) =>
    'literal' in input && typeof input.literal === 'number' ? input.literal : undefined,
  );
  if (channels.length !== 3 || channels.some((c) => c === undefined)) return 'unknown';
  const [red, green, blue] = channels as [number, number, number];
  return unitRgb(red, green, blue);
}

/**
 * The values of the attribute for which a node's flow goes on, if it is a query
 * `attribute == value` (or, for a boolean, the attribute alone) of the agent
 * the rule styles, fed by the rule alone, or the `not` of one.
 */
function valuesTested(
  node: FlowNode,
  attribute: AttributeRef,
  values: readonly AttributeValue[],
): AttributeValue[] | undefined {
  const act = node.act;
  const source = node.sources.length === 1 ? node.sources[0]! : undefined;
  if (act.kind === 'not') {
    const tested = source && valuesTested(source, attribute, values);
    return tested && values.filter((value) => !tested.includes(value));
  }
  if (act.kind !== 'query' || source?.role !== 'root' || act.selected !== source.id) {
    return undefined;
  }
  const inputs: readonly Input[] = act.inputs ?? [];
  const isAttribute = (input: Input) =>
    'attribute' in input &&
    input.attribute === attribute &&
    (input.selected === undefined || input.selected === source.id);
  if (act.function === 'identity') {
    return inputs.length === 1 && isAttribute(inputs[0]!) && values.includes(true)
      ? [true]
      : undefined;
  }
  if (!EQUALS.has(act.function) || inputs.length !== 2) return undefined;
  const valueOf = (input: Input): AttributeValue | undefined => {
    if ('option' in input && input.option.startsWith(`${attribute}.`)) {
      return input.option.slice(attribute.length + 1);
    }
    if ('literal' in input && typeof input.literal === 'boolean') return input.literal;
    return undefined;
  };
  const [a, b] = inputs as [Input, Input];
  const value = isAttribute(a) ? valueOf(b) : isAttribute(b) ? valueOf(a) : undefined;
  return value !== undefined && values.includes(value) ? [value] : undefined;
}

/** The nodes reachable from `from` along targets, stopping at (and leaving out) those `stop` holds. */
function downstream(from: readonly FlowNode[], stop: (node: FlowNode) => boolean): Set<FlowNode> {
  const seen = new Set<FlowNode>();
  const queue = [...from];
  while (queue.length > 0) {
    const node = queue.pop()!;
    for (const target of node.targets) {
      if (seen.has(target) || stop(target)) continue;
      seen.add(target);
      queue.push(target);
    }
  }
  return seen;
}

/**
 * The colour of each value one style draws: a map (empty if the style sets no
 * colour), or undefined where the style colours its agents in any way but by
 * `attribute == value` queries fed by its rule alone (or their `not`s), each
 * flowing into a fixed colour and on to a mark, with no mark drawn before a
 * colour is set.
 */
function styleColors(
  style: Style,
  attribute: AttributeRef,
  values: readonly AttributeValue[],
): Map<AttributeValue, Color> | undefined {
  const { ordered } = analyseFlows(style.acts, termsOf());
  const colored = ordered.filter((node) => colorSet(node) !== undefined);
  const found = new Map<AttributeValue, Color>();
  if (colored.length === 0) return found;
  const isColor = (node: FlowNode) => colored.includes(node);
  // Nothing is drawn before a colour is set.
  const roots = ordered.filter((node) => node.role === 'root');
  const uncolored = downstream(roots, isColor);
  if ([...uncolored].some((node) => node.act.kind === 'evaluate' && DRAWS.has(node.act.function))) {
    return undefined;
  }
  for (const node of colored) {
    const color = colorSet(node);
    if (color === 'unknown' || color === undefined) return undefined;
    // The colour is drawn before another is set.
    const after = downstream([node], isColor);
    const drawn = [...after].some(
      (next) => next.act.kind === 'evaluate' && DRAWS.has(next.act.function),
    );
    if (!drawn || node.sources.length === 0) return undefined;
    for (const source of node.sources) {
      const tested = valuesTested(source, attribute, values);
      if (tested === undefined) return undefined;
      for (const value of tested) {
        const known = found.get(value);
        if (known !== undefined && known !== color) return undefined;
        found.set(value, color);
      }
    }
  }
  return found;
}

/**
 * The colour an agent's styles (or the one style of an ID) give each value of
 * one of its state or boolean attributes (`person.status`), read from their
 * flows: by option ID, or by true and false. A value is left out where the
 * styles colour it differently; the whole map is undefined where any style
 * colours its agents in a way that cannot be read as a colour per value.
 */
export function valueColors(
  agent: Agent | Scape,
  ref: AttributeRef,
  styleId?: string,
): ReadonlyMap<AttributeValue, Color> | undefined {
  const attribute = agent.attributes?.[ref.slice(ref.lastIndexOf('.') + 1)];
  const values: AttributeValue[] | undefined =
    attribute?.type === 'state'
      ? Object.keys(attribute.options)
      : attribute?.type === 'boolean'
        ? [true, false]
        : undefined;
  if (!values) return undefined;
  const byStyle: Map<AttributeValue, Color>[] = [];
  for (const [id, style] of Object.entries(agent.styles ?? {})) {
    if (style.kind === 'shape' || (styleId !== undefined && id !== styleId)) continue;
    const colors = styleColors(style, ref, values);
    if (!colors) return undefined;
    byStyle.push(colors);
  }
  const result = new Map<AttributeValue, Color>();
  for (const value of values) {
    const given = new Set(byStyle.flatMap((colors) => colors.get(value) ?? []));
    if (given.size === 1) result.set(value, [...given][0]!);
  }
  return result.size > 0 ? result : undefined;
}
