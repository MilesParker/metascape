// SPDX-License-Identifier: EPL-2.0
import { type RootScape, type ViewSpec } from '@metascape/engine';

/**
 * Turns an identifier into words: `retiredShareOfEligible` becomes "Retired
 * share of eligible", `strategy0` "Strategy 0", `max_age` "Max age". Text that
 * already reads as words (it has a space and no camel humps) is left alone
 * apart from a capital first letter.
 */
export function humanize(text: string): string {
  const words = text
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  const lowered = words
    .split(' ')
    .map((word, i) => (i > 0 && /^[A-Z][a-z]+$/.test(word) ? word.toLowerCase() : word))
    .join(' ');
  return lowered.charAt(0).toUpperCase() + lowered.slice(1);
}

/** Statistics in short lower-case words, as they head the picker's columns and lead a name in a chart's key. */
export const STATISTIC_SYMBOLS: Readonly<Record<string, string>> = {
  count: 'count',
  sum: 'sum',
  mean: 'mean',
  min: 'min',
  max: 'max',
  variance: 'var',
  stdDev: 'sd',
  value: 'value',
};

/** Statistics in words. */
export const STATISTIC_NAMES: Readonly<Record<string, string>> = {
  count: 'Count',
  sum: 'Sum',
  mean: 'Mean',
  min: 'Minimum',
  max: 'Maximum',
  variance: 'Variance',
  stdDev: 'Standard deviation',
  value: 'Value',
};

const SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'for',
  'in',
  'of',
  'on',
  'or',
  'per',
  'the',
  'to',
]);

/** An identifier as capitalized words: `exposureEndPeriod` becomes "Exposure End Period". */
export function titleWords(text: string): string {
  return humanize(text)
    .split(' ')
    .map((word, i) =>
      i > 0 && SMALL_WORDS.has(word.toLowerCase())
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

/** A measure's name, split into the agent it is of (when it says) and what it is. */
export interface MeasureName {
  /** The agent measured, such as "Individual"; absent for a measure of the whole model. */
  readonly group: string | undefined;
  /** What is measured, in words: "Exposure End Period", "Status: Asymptomatic Infectious". */
  readonly name: string;
}

/**
 * Reads a measure's recorded name: `Individual.status.asymptomaticInfectious`
 * is "Status: Asymptomatic Infectious" of the Individual; `Individual.count`
 * is all of them; `Agent.wealth@status=rich` the wealth of those whose status
 * is rich.
 */
export function measureName(measure: string): MeasureName {
  const at = measure.indexOf('@');
  const base = at < 0 ? measure : measure.slice(0, at);
  const parts = base.split('.');
  const group = parts.length > 1 ? titleWords(parts[0]!) : undefined;
  const rest = parts.length > 1 ? parts.slice(1) : parts;
  let name: string;
  if (group && rest.length === 1 && rest[0] === 'count') name = 'All';
  else if (rest.length > 1 && rest[rest.length - 1] === 'false') {
    name = `Not ${rest.slice(0, -1).map(titleWords).join(': ')}`;
  } else name = rest.map(titleWords).join(': ');
  if (at >= 0) {
    const where = /^(.+?)(!=|=)(.*)$/.exec(measure.slice(at + 1));
    if (where) {
      name += ` (${titleWords(where[1]!)} ${where[2] === '!=' ? '≠' : '='} ${titleWords(where[3]!)})`;
    }
  }
  return { group, name };
}

/** How one series is named in a chart's key and in the series picker. */
export interface SeriesName extends MeasureName {
  /** The statistic in short, such as "mean"; absent for counts and values, which are their own measure. */
  readonly statistic: string | undefined;
  /** The statistic in words, such as "Mean". */
  readonly statisticName: string | undefined;
}

/** A series' name in parts: the chart's own label, else read from the measure. */
export function seriesName(root: RootScape, id: string, spec?: ViewSpec): SeriesName {
  const own = spec && 'labels' in spec ? spec.labels?.[id] : undefined;
  if (own) return { group: undefined, name: own, statistic: undefined, statisticName: undefined };
  let series;
  try {
    series = root.data.get(id);
  } catch {
    return {
      group: undefined,
      name: titleWords(id),
      statistic: undefined,
      statisticName: undefined,
    };
  }
  const ownMeasure = series.id === series.measure;
  return {
    ...measureName(series.measure),
    statistic: ownMeasure ? undefined : STATISTIC_SYMBOLS[series.statistic],
    statisticName: ownMeasure ? undefined : STATISTIC_NAMES[series.statistic],
  };
}

/** A series' name without its agent: "mean Unhappiness". */
export function shortSeriesLabel(name: SeriesName): string {
  return name.statistic ? `${name.statistic} ${name.name}` : name.name;
}

/** One series in a chart's key: its short label, and the agent heading that goes before it, if any. */
export interface KeyEntry {
  readonly label: string;
  readonly heading: string | undefined;
}

/**
 * A chart's key: series named without their agent, under a heading for each
 * agent, given where the agent changes. Series of the whole model get no heading.
 */
export function keyEntries(root: RootScape, ids: readonly string[], spec?: ViewSpec): KeyEntry[] {
  let previous: string | undefined;
  return ids.map((id) => {
    const name = seriesName(root, id, spec);
    const heading = name.group !== undefined && name.group !== previous ? name.group : undefined;
    previous = name.group;
    return { label: shortSeriesLabel(name), heading };
  });
}

/** The readable label of a collected series, in words: "Mean Unhappiness (Heat Bug)". */
export function seriesLabel(root: RootScape, id: string, spec?: ViewSpec): string {
  const name = seriesName(root, id, spec);
  const text = name.statisticName ? `${name.statisticName} ${name.name}` : name.name;
  return name.group ? `${text} (${name.group})` : text;
}

/** What the model's periods are, singular and plural; "period" when it does not say. */
export function timeUnit(root: RootScape): { singular: string; plural: string } {
  const scale = root.model.period;
  if (!scale) return { singular: 'period', plural: 'periods' };
  return { singular: scale.name, plural: scale.plural ?? `${scale.name}s` };
}

/** A period as text, such as "year 1043" or "period 12". */
export function describeTime(root: RootScape, period: number): string {
  return `${timeUnit(root).singular} ${formatNumber(period)}`;
}

/** Short readable text for a number: integers with digit grouping, others to four significant digits. */
export function formatNumber(value: number): string {
  if (Number.isNaN(value)) return '–';
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
  if (Number.isInteger(value))
    return Math.abs(value) >= 10000 ? value.toLocaleString('en-US') : String(value);
  return String(Number(value.toPrecision(4)));
}
