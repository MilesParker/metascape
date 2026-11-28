// SPDX-License-Identifier: EPL-2.0
import { Link } from '@tanstack/react-router';
import type { ReactElement } from 'react';
import { listedIn, sourceOf, type ManifestSuite, type ManifestModel } from '../catalog';
import { cn } from '../lib/cn';

/** A model's pre-rendered picture, crisp for lattices, letterboxed in its box. */
export function Thumb({
  model,
  className,
}: {
  readonly model: ManifestModel;
  readonly className?: string;
}): ReactElement {
  const { thumb } = model;
  return (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden bg-stage',
        className,
      )}
    >
      <img
        src={`${import.meta.env.BASE_URL}${thumb.file}`}
        alt=""
        loading="lazy"
        decoding="async"
        width={thumb.width}
        height={thumb.height}
        className="max-h-full max-w-full object-contain"
        style={{
          imageRendering: thumb.pixelated ? 'pixelated' : 'auto',
          aspectRatio: `${thumb.width} / ${thumb.height}`,
          height: thumb.height >= thumb.width ? '100%' : 'auto',
          width: thumb.width > thumb.height ? '100%' : 'auto',
        }}
      />
    </div>
  );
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
  const summary = count > 1 ? (suite.description ?? model.summary) : model.summary;
  return (
    <Link
      to="/models/$modelId"
      params={{ modelId: model.id }}
      search={{}}
      className="group flex flex-col rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
    >
      <Thumb
        model={model}
        className="aspect-[16/10] rounded-lg border border-line p-3 transition-colors duration-150 group-hover:border-fg/60"
      />
      <div className="flex flex-1 flex-col gap-1 px-0.5 pt-3">
        <h3
          className="text-[15px] leading-snug font-semibold tracking-tight text-fg decoration-1 underline-offset-3 group-hover:underline"
          title={suite.name}
        >
          {count > 1 ? suite.name : model.name}
        </h3>
        <p className="line-clamp-2 text-[13px] text-muted">{summary}</p>
        <div className="caps tnum mt-auto pt-1.5 text-faint">
          {sourceOf(suite)}
          {count > 1 && ` · ${count} ${suite.path === 'tutorial' ? 'steps' : 'models'}`}
        </div>
      </div>
    </Link>
  );
}
