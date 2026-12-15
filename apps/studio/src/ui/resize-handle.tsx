// SPDX-License-Identifier: EPL-2.0
import type { ReactElement } from 'react';
import { Separator } from 'react-resizable-panels';
import { cn } from '../lib/cn';

/**
 * The colour of the gap between two sections, 5 px wide. Lines inside a section are
 * hairlines, so the gaps between sections read heavier than anything within them.
 */
const SECTION_GAP = 'bg-line';

/** The gap between two sections that can be dragged to resize them. */
export function ResizeHandle({
  orientation,
}: {
  /** Which way the gap runs: vertical between columns, horizontal between rows. */
  readonly orientation: 'vertical' | 'horizontal';
}): ReactElement {
  return (
    <Separator
      className={cn(
        'relative z-10 transition-colors data-[separator=active]:bg-accent data-[separator=focus]:bg-accent data-[separator=hover]:bg-line-strong',
        SECTION_GAP,
        orientation === 'vertical' ? 'w-[5px]' : 'h-[5px]',
      )}
    />
  );
}
