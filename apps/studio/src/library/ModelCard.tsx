// SPDX-License-Identifier: EPL-2.0
import { Link } from '@tanstack/react-router';
import { useState, type ReactElement, type SyntheticEvent } from 'react';
import { listedIn, sourceOf, type ManifestSuite, type ManifestModel } from '../catalog';
import { cn } from '../lib/cn';

/**
 * Suites whose lattice pictures are shown whole, because a crop would lose
 * what they show: a map (Anasazi), a strip (Traffic), two peaks (Sugarscape),
 * a band along one edge (Emergence of Firms). Other lattices are textures,
 * and a crop of them still shows the model.
 */
const SHOWN_WHOLE: ReadonlySet<string> = new Set([
  'brookings-anasazi',
  'ascape-traffic',
  'brookings-sugarscape',
  'brookings-firms',
]);

/** Whether a card shows a model's picture whole, or cropped to fill its plate. */
function shownWhole(model: ManifestModel): boolean {
  // A smooth picture (a plane, a network, a chart) has a shape to keep.
  return !model.thumb.pixelated || SHOWN_WHOLE.has(model.suiteId);
}

/** The colour most of a picture's edge has: its background, for the plate it sits on. */
const backgrounds = new Map<string, string>();

function backgroundOf(image: HTMLImageElement): string | undefined {
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context || width === 0 || height === 0) return undefined;
  context.drawImage(image, 0, 0);
  let data: Uint8ClampedArray;
  try {
    data = context.getImageData(0, 0, width, height).data;
  } catch {
    // A picture from elsewhere cannot be read; it keeps the plain plate.
    return undefined;
  }
  const counts = new Map<number, number>();
  const count = (x: number, y: number): void => {
    const i = (y * width + x) * 4;
    const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
  };
  for (let x = 0; x < width; x++) {
    count(x, 0);
    count(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    count(0, y);
    count(width - 1, y);
  }
  let most = -1;
  let rgb = 0;
  for (const [colour, n] of counts) {
    if (n > most) {
      most = n;
      rgb = colour;
    }
  }
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

/**
 * A model's pre-rendered picture, crisp for lattices. By default it is
 * letterboxed in its box; `fill` makes it fill the box, cropped where a crop
 * keeps what it shows, else whole on its own background colour.
 */
export function Thumb({
  model,
  fill = false,
  className,
}: {
  readonly model: ManifestModel;
  readonly fill?: boolean;
  readonly className?: string;
}): ReactElement {
  const { thumb } = model;
  const src = `${import.meta.env.BASE_URL}${thumb.file}`;
  const whole = !fill || shownWhole(model);
  const [background, setBackground] = useState(() => backgrounds.get(src));
  const onLoad = (event: SyntheticEvent<HTMLImageElement>): void => {
    if (!fill || !whole || backgrounds.has(src)) return;
    const found = backgroundOf(event.currentTarget);
    if (found === undefined) return;
    backgrounds.set(src, found);
    setBackground(found);
  };
  const rendering = { imageRendering: thumb.pixelated ? 'pixelated' : 'auto' } as const;
  if (fill) {
    return (
      <div
        className={cn('relative overflow-hidden bg-field', className)}
        style={whole && background ? { background } : undefined}
      >
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          width={thumb.width}
          height={thumb.height}
          onLoad={onLoad}
          className={cn('size-full', whole ? 'object-contain' : 'object-cover')}
          style={rendering}
        />
      </div>
    );
  }
  return (
    <div
      className={cn('relative flex items-center justify-center overflow-hidden bg-bg', className)}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        width={thumb.width}
        height={thumb.height}
        className="max-h-full max-w-full object-contain"
        style={{
          ...rendering,
          aspectRatio: `${thumb.width} / ${thumb.height}`,
          height: thumb.height >= thumb.width ? '100%' : 'auto',
          width: thumb.width > thumb.height ? '100%' : 'auto',
        }}
      />
    </div>
  );
}

/** The longest summary a card shows, about four lines. */
const LONGEST = 140;

/**
 * Where a sentence can end early: the places a pattern matches outside
 * brackets, leaving at least a short clause before and no more than fits.
 */
function breaks(sentence: string, pattern: RegExp): number[] {
  const found: number[] = [];
  for (const match of sentence.matchAll(pattern)) {
    const at = match.index;
    const before = sentence.slice(0, at);
    const open = before.split('(').length - before.split(')').length;
    if (at >= 30 && at < LONGEST && open === 0) found.push(at);
  }
  return found;
}

/** Text that ends in an initial or abbreviation, so the full stop after it ends no sentence. */
const ABBREVIATION = /(?:\b[A-Z]|\b(?:e\.g|i\.e|et al|cf|vs|Dr|Mr|Mrs|Ms|St|No|Fig|Ch|Vol|pp?))$/;

/** The first sentence of `text`, at least 20 characters long; all of it if it has one. */
function firstSentence(text: string): string {
  for (const end of text.matchAll(/[.!?](?=\s+[A-Z(]|$)/g)) {
    if (end.index + 1 < 20) continue;
    if (end[0] === '.' && ABBREVIATION.test(text.slice(0, end.index))) continue;
    return text.slice(0, end.index + 1);
  }
  return text;
}

/**
 * A summary for a card, ending at a full stop: the first sentence; if that is
 * too long, its main clause, up to its first semicolon, colon or bracket, else
 * up to a comma that starts a clause ("…, while", "…, so"); failing those, as
 * many whole words as fit.
 */
export function cardSummary(text: string): string {
  const flat = text.trim().replace(/\s+/g, ' ');
  const sentence = firstSentence(flat);
  if (sentence.length <= LONGEST) return sentence;
  const at =
    breaks(sentence, /[;:] | — /g)[0] ??
    breaks(sentence, / \(/g)[0] ??
    breaks(sentence, /, (?:while|so|which|where|whereas|written|with|\w+ing) /g).at(-1);
  if (at !== undefined) return `${sentence.slice(0, at)}.`;
  return `${sentence
    .slice(0, LONGEST)
    .replace(/\s+\S*$/, '')
    .replace(/[,;:]$/, '')}…`;
}

/**
 * A suite in the Library: picture, name, summary, how many models, and where
 * it came from. It opens `model`, the suite's first or the best search match.
 */
export function SuiteCard({
  suite,
  model,
}: {
  readonly suite: ManifestSuite;
  readonly model: ManifestModel;
}): ReactElement {
  const count = listedIn(suite).length;
  // The manifest cuts a long summary short; the description has the whole sentence.
  const own = model.summary.endsWith('…') ? model.description : model.summary;
  const summary = cardSummary(count > 1 ? (suite.description ?? own) : own);
  return (
    <Link
      to="/models/$modelId"
      params={{ modelId: model.id }}
      search={{}}
      className="group flex flex-col rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
    >
      <Thumb
        model={model}
        fill
        className="aspect-[16/10] rounded-lg after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] after:transition-shadow after:duration-150 group-hover:after:shadow-[inset_0_0_0_1px_rgb(0_0_0/0.3)] dark:after:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)] dark:group-hover:after:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.3)]"
      />
      <div className="flex flex-1 flex-col gap-1 px-0.5 pt-3">
        <h3
          className="text-large leading-snug font-semibold tracking-tight text-fg decoration-1 underline-offset-3 group-hover:underline"
          title={suite.name}
        >
          {count > 1 ? suite.name : model.name}
        </h3>
        <p className="text-ui text-muted">{summary}</p>
        <div className="mt-auto pt-1.5 text-small text-muted">
          {sourceOf(suite)}
          {count > 1 && ` · ${count} ${suite.path === 'tutorial' ? 'steps' : 'models'}`}
        </div>
      </div>
    </Link>
  );
}
