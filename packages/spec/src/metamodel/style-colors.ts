// SPDX-License-Identifier: EPL-2.0
//
// The colour a style gives each option of a state attribute, read from the
// style's flow rather than from a run. A style is a rule of acts: where a
// query `status == exposed`, fed by the rule alone, flows into `colorYellow`
// and on to a mark, an exposed agent is drawn yellow.
import type { Color } from '@metascape/engine';
import { analyseFlows, termsOf, type FlowNode } from './flow-graph';
import { NAMED_COLORS, unitRgb } from './functions';
import type { Agent, AttributeRef, Input, OptionId, Scape, Style } from './types';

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

/** The option a query tests the attribute for, if it is `attribute == option` of the agent it styles. */
function optionTested(node: FlowNode, attribute: AttributeRef): string | undefined {
  const act = node.act;
  if (act.kind !== 'query' || !EQUALS.has(act.function)) return undefined;
  const inputs: readonly Input[] = act.inputs ?? [];
  if (inputs.length !== 2) return undefined;
  const root = node.sources.length === 1 ? node.sources[0]! : undefined;
  if (root?.role !== 'root' || act.selected !== root.id) return undefined;
  const isAttribute = (input: Input) =>
    'attribute' in input &&
    input.attribute === attribute &&
    (input.selected === undefined || input.selected === root.id);
  const optionOf = (input: Input) =>
    'option' in input && input.option.startsWith(`${attribute}.`)
      ? input.option.slice(attribute.length + 1)
      : undefined;
  const [a, b] = inputs as [Input, Input];
  if (isAttribute(a)) return optionOf(b);
  if (isAttribute(b)) return optionOf(a);
  return undefined;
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
 * The colour of each option one style draws: a map (empty if the style sets no
 * colour), or undefined where the style colours its agents in any way but by
 * `attribute == option` queries fed by its rule alone, each flowing into a
 * fixed colour and on to a mark, with no mark drawn before a colour is set.
 */
function styleColors(style: Style, attribute: AttributeRef): Map<string, Color> | undefined {
  const { ordered } = analyseFlows(style.acts, termsOf());
  const colored = ordered.filter((node) => colorSet(node) !== undefined);
  const found = new Map<string, Color>();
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
      const option = optionTested(source, attribute);
      if (option === undefined) return undefined;
      const known = found.get(option);
      if (known !== undefined && known !== color) return undefined;
      found.set(option, color);
    }
  }
  return found;
}

/**
 * The colour an agent's styles give each option of one of its state
 * attributes (`person.status`), read from their flows. An option is left out
 * where the styles colour it differently; the whole map is undefined where any
 * style colours its agents in a way that cannot be read as a colour per option.
 */
export function stateColors(
  agent: Agent | Scape,
  ref: AttributeRef,
): ReadonlyMap<string, Color> | undefined {
  const attribute = agent.attributes?.[ref.slice(ref.lastIndexOf('.') + 1)];
  if (attribute?.type !== 'state') return undefined;
  const byStyle: Map<string, Color>[] = [];
  for (const style of Object.values(agent.styles ?? {})) {
    if (style.kind === 'shape') continue;
    const colors = styleColors(style, ref);
    if (!colors) return undefined;
    byStyle.push(colors);
  }
  const result = new Map<string, Color>();
  for (const option of Object.keys(attribute.options) as OptionId[]) {
    const given = new Set(byStyle.flatMap((colors) => colors.get(option) ?? []));
    if (given.size === 1) result.set(option, [...given][0]!);
  }
  return result.size > 0 ? result : undefined;
}
