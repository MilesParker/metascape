// SPDX-License-Identifier: EPL-2.0
import { Info, PanelLeftClose } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { create } from 'zustand';
import { cn } from '../lib/cn';
import { SHEET } from '../ui/resize-handle';
import { readLocal, writeLocal } from '../lib/storage';
import { Button } from '../ui/button';
import { Tip } from '../ui/primitives';

/** Whether About is shown, in Run and Design alike; it starts hidden. */
export const useAbout = create<{ readonly open: boolean; setOpen(open: boolean): void }>((set) => ({
  open: readLocal<boolean>('aboutOpen', false),
  setOpen: (open) => {
    writeLocal('aboutOpen', open);
    set({ open });
  },
}));

/** Shows or hides About. */
export const toggleAbout = (): void => {
  const { open, setOpen } = useAbout.getState();
  setOpen(!open);
};

/** The button beside the model's name that shows and hides About. */
export function AboutButton(): ReactElement {
  const open = useAbout((state) => state.open);
  return (
    <Tip label={open ? 'Hide About' : 'About this model'} keys="I">
      <Button
        variant="ghost"
        size="icon"
        aria-label="About this model"
        aria-pressed={open}
        className={cn('text-muted', open && 'bg-accent-soft text-accent hover:text-accent')}
        onClick={toggleAbout}
      >
        <Info className="!size-[18px]" />
      </Button>
    </Tip>
  );
}

/** The About panel's width. */
export const ABOUT_WIDTH = 320;

/** About, to the left of everything, when shown: a header to hide it by, and what it holds. */
export function AboutAside({ children }: { readonly children: ReactNode }): ReactElement | null {
  const open = useAbout((state) => state.open);
  const setOpen = useAbout((state) => state.setOpen);
  if (!open) return null;
  return (
    <aside
      aria-label="About"
      className={cn('flex h-full shrink-0 flex-col', SHEET)}
      style={{ width: ABOUT_WIDTH }}
    >
      <div className="flex h-10 shrink-0 items-center pr-1.5 pl-3">
        <h2 className="flex-1 font-semibold">About</h2>
        <Tip label="Hide About" keys="I">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Hide About"
            onClick={() => setOpen(false)}
          >
            <PanelLeftClose />
          </Button>
        </Tip>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">{children}</div>
    </aside>
  );
}
