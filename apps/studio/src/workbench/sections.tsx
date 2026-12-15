// SPDX-License-Identifier: EPL-2.0
import {
  Maximize2,
  Minimize2,
  PanelBottomClose,
  PanelBottomOpen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PanelTopClose,
  PanelTopOpen,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Tip } from '../ui/primitives';

/** The edge of the window a section hides toward. */
export type Edge = 'left' | 'right' | 'top' | 'bottom';

const CLOSE = {
  left: PanelLeftClose,
  right: PanelRightClose,
  top: PanelTopClose,
  bottom: PanelBottomClose,
} as const;
const OPEN = {
  left: PanelLeftOpen,
  right: PanelRightOpen,
  top: PanelTopOpen,
  bottom: PanelBottomOpen,
} as const;

/** How wide a hidden section's strip is. */
export const STRIP = 24;

/** The button that hides a section toward its edge. */
export function HideButton({
  name,
  edge,
  keys,
  onHide,
}: {
  readonly name: string;
  readonly edge: Edge;
  readonly keys?: string;
  readonly onHide: () => void;
}): ReactElement {
  const Icon = CLOSE[edge];
  return (
    <Tip label={`Hide ${name.toLowerCase()}`} keys={keys}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Hide ${name.toLowerCase()}`}
        onClick={onHide}
      >
        <Icon />
      </Button>
    </Tip>
  );
}

/**
 * The two controls on the header of Views and Charts: this section alone (or both
 * again), and hide this section.
 */
export function SectionControls({
  name,
  other,
  edge,
  alone,
  onAlone,
  onHide,
}: {
  readonly name: string;
  /** The section that hides when this one is shown alone. */
  readonly other: string;
  readonly edge: Edge;
  readonly alone: boolean;
  readonly onAlone: (alone: boolean) => void;
  readonly onHide: () => void;
}): ReactElement {
  return (
    <div className="flex items-center">
      <Tip label={alone ? `Show ${other.toLowerCase()} too` : `${name} only`}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={alone ? `Show ${other.toLowerCase()} too` : `Show ${name.toLowerCase()} only`}
          onClick={() => onAlone(!alone)}
        >
          {alone ? <Minimize2 /> : <Maximize2 />}
        </Button>
      </Tip>
      {!alone && <HideButton name={name} edge={edge} onHide={onHide} />}
    </div>
  );
}

/** The strip a hidden section leaves: its name, and a click to show it again. */
export function SectionStrip({
  label,
  edge,
  keys,
  onOpen,
}: {
  readonly label: string;
  /** The edge the section went to. */
  readonly edge: Edge;
  readonly keys?: string;
  readonly onOpen: () => void;
}): ReactElement {
  const across = edge === 'top' || edge === 'bottom';
  const Icon = OPEN[edge];
  return (
    <Tip label={`Show ${label.toLowerCase()}`} keys={keys} side={across ? 'top' : 'left'}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Show ${label.toLowerCase()}`}
        className={cn(
          'flex h-full w-full items-center justify-center gap-1.5 bg-bg text-small text-muted hover:bg-field hover:text-fg',
          !across && 'flex-col',
        )}
      >
        <Icon className="size-3.5 shrink-0" />
        <span className={cn('whitespace-nowrap', !across && '[writing-mode:vertical-rl]')}>
          {label}
        </span>
      </button>
    </Tip>
  );
}
