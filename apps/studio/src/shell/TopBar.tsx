// SPDX-License-Identifier: EPL-2.0
import { Link } from '@tanstack/react-router';
import { Moon, Sun } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '../lib/cn';
import { useTheme } from '../lib/theme';
import { Button } from '../ui/button';
import { Tip } from '../ui/primitives';
import { Logo } from './Logo';

/**
 * The bar across the top of every page: the logo, the way to the Library, then the page's
 * own items, and the theme.
 */
export function TopBar({
  children,
  actions,
  className,
}: {
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly className?: string;
}): ReactElement {
  const toggleTheme = useTheme((state) => state.toggle);
  return (
    <header
      className={cn(
        'flex h-12 shrink-0 items-center gap-3 border-b border-line bg-bg px-3',
        className,
      )}
    >
      <Tip label="Library">
        <Link
          to="/"
          search={{}}
          aria-label="Library"
          className="flex items-center rounded-md text-muted hover:text-fg"
        >
          <Logo className="size-6" />
        </Link>
      </Tip>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      <div className="flex items-center gap-1">
        {actions}
        <Tip label="Light or dark" keys="T">
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Light or dark">
            <Sun className="hidden dark:block" />
            <Moon className="dark:hidden" />
          </Button>
        </Tip>
      </div>
    </header>
  );
}

/** A short upright line between groups of controls in the bar. */
export function BarDivider(): ReactElement {
  return <div aria-hidden="true" className="h-5 w-px shrink-0 bg-line" />;
}
