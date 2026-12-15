// SPDX-License-Identifier: EPL-2.0
import {
  Dialog as D,
  DropdownMenu as M,
  Popover as P,
  Slider as S,
  Switch as W,
  Tabs as T,
  ToggleGroup as G,
  Tooltip as TT,
} from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import { useRef, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { cn } from '../lib/cn';

/* Tooltip */

export const TooltipProvider = (props: ComponentProps<typeof TT.Provider>): ReactElement => (
  <TT.Provider delayDuration={350} skipDelayDuration={150} {...props} />
);

/** A short label shown on hover and focus; `keys` adds a shortcut hint. */
export function Tip({
  label,
  keys,
  side = 'top',
  children,
}: {
  readonly label: ReactNode;
  readonly keys?: string | undefined;
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly children: ReactElement;
}): ReactElement {
  return (
    <TT.Root>
      <TT.Trigger asChild>{children}</TT.Trigger>
      <TT.Portal>
        <TT.Content
          side={side}
          sideOffset={6}
          className="z-50 flex max-w-72 items-center gap-2 rounded-md bg-fg px-2 py-1 text-small text-bg shadow-pop"
        >
          {label}
          {keys && <Kbd className="border-bg/30 bg-transparent text-bg/80">{keys}</Kbd>}
        </TT.Content>
      </TT.Portal>
    </TT.Root>
  );
}

/* Keyboard hint */

export function Kbd({ className, ...props }: ComponentProps<'kbd'>): ReactElement {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-field px-1 text-small font-medium text-muted',
        className,
      )}
      {...props}
    />
  );
}

/* Popover */

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverAnchor = P.Anchor;
export const PopoverClose = P.Close;

export function PopoverContent({
  className,
  align = 'end',
  sideOffset = 6,
  ...props
}: ComponentProps<typeof P.Content>): ReactElement {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(
          'z-50 max-h-[var(--radix-popover-content-available-height)] overflow-auto rounded-lg border border-line bg-surface p-3 text-fg shadow-pop outline-none scrollbar-thin',
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}

/* Dialog */

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;
export const DialogTitle = D.Title;
export const DialogDescription = D.Description;

export function DialogContent({
  className,
  children,
  ...props
}: ComponentProps<typeof D.Content>): ReactElement {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
      <D.Content
        className={cn(
          'fixed top-[12vh] left-1/2 z-50 w-[min(92vw,560px)] -translate-x-1/2 rounded-xl border border-line bg-surface text-fg shadow-pop outline-none',
          className,
        )}
        {...props}
      >
        {children}
      </D.Content>
    </D.Portal>
  );
}

/* Menu */

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({
  className,
  align = 'end',
  ...props
}: ComponentProps<typeof M.Content>): ReactElement {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={6}
        className={cn(
          'z-50 min-w-48 rounded-lg border border-line bg-surface p-1 text-fg shadow-pop',
          className,
        )}
        {...props}
      />
    </M.Portal>
  );
}

const MENU_ITEM =
  'flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-ui outline-none select-none data-[disabled]:opacity-40 data-[highlighted]:bg-accent-soft [&_svg]:size-4 [&_svg]:text-muted';

export function MenuItem({ className, ...props }: ComponentProps<typeof M.Item>): ReactElement {
  return <M.Item className={cn(MENU_ITEM, className)} {...props} />;
}

/**
 * A choice among values, shown as the chosen value's text. A click opens
 * Studio's menu of the values, with the chosen one checked; the chevron shows
 * under the pointer, on focus and while the menu is open.
 */
export function ChoiceMenu<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  className,
  align = 'start',
}: {
  readonly id?: string;
  /** What is chosen, for the button's name: `Type`. */
  readonly label: string;
  /** The chosen value, or '' for none yet. */
  readonly value: T | '';
  readonly options: readonly { readonly value: T; readonly label: string }[];
  /** The new value, and the button, where a refusal is shown. */
  readonly onChange: (value: T, element: Element) => void;
  readonly className?: string;
  readonly align?: 'start' | 'end';
}): ReactElement {
  const trigger = useRef<HTMLButtonElement>(null);
  const shown = options.find((option) => option.value === value)?.label ?? '—';
  return (
    <M.Root>
      <M.Trigger asChild>
        <button
          ref={trigger}
          id={id}
          type="button"
          aria-label={`${label}: ${shown}`}
          className={cn(
            'group/choice flex min-w-0 items-center gap-1 text-left disabled:cursor-default',
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate">{shown}</span>
          <ChevronDown
            className="size-3 shrink-0 text-faint opacity-0 group-hover/choice:opacity-100 group-focus-visible/choice:opacity-100 group-disabled/choice:opacity-0 group-data-[state=open]/choice:opacity-100"
            aria-hidden="true"
          />
        </button>
      </M.Trigger>
      <MenuContent
        align={align}
        className="min-w-[max(8rem,var(--radix-dropdown-menu-trigger-width))]"
      >
        <M.RadioGroup
          value={value}
          onValueChange={(next) => {
            if (next !== value && trigger.current) onChange(next as T, trigger.current);
          }}
        >
          {options.map((option) => (
            <M.RadioItem
              key={option.value}
              value={option.value}
              className={cn(MENU_ITEM, 'relative pl-7')}
            >
              <M.ItemIndicator className="absolute left-2 grid place-items-center">
                <Check className="size-3.5" />
              </M.ItemIndicator>
              {option.label}
            </M.RadioItem>
          ))}
        </M.RadioGroup>
      </MenuContent>
    </M.Root>
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof M.Label>): ReactElement {
  return (
    <M.Label
      className={cn('px-2 pt-1.5 pb-1 text-small font-medium text-muted', className)}
      {...props}
    />
  );
}

export const MenuSeparator = (): ReactElement => <M.Separator className="my-1 h-px bg-line" />;

/* Tabs */

export const Tabs = T.Root;
export const TabsContent = T.Content;

/** Tabs in a row, each as tall as the row, so the current tab's line sits on the row's lower edge. */
export function TabsList({ className, ...props }: ComponentProps<typeof T.List>): ReactElement {
  return <T.List className={cn('flex items-stretch gap-1', className)} {...props} />;
}

/** A tab: its name, with a 2 px line under it while it is the current one. */
export function TabsTrigger({
  className,
  ...props
}: ComponentProps<typeof T.Trigger>): ReactElement {
  return (
    <T.Trigger
      className={cn(
        "relative inline-flex items-center gap-1.5 px-2 text-ui font-medium text-muted transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-transparent after:content-[''] hover:text-fg data-[state=active]:text-fg data-[state=active]:after:bg-fg",
        className,
      )}
      {...props}
    />
  );
}

/* Switch */

export function Switch({ className, ...props }: ComponentProps<typeof W.Root>): ReactElement {
  return (
    <W.Root
      className={cn(
        'relative inline-flex h-[18px] w-8 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-line transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:opacity-40',
        className,
      )}
      {...props}
    >
      <W.Thumb className="block size-3 translate-x-[2px] rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[15px]" />
    </W.Root>
  );
}

/* Slider */

/** A slider with one thumb, or two for a range; `marks` draws periods (for example the default). */
export function Slider({
  className,
  marks,
  thumbLabels,
  ...props
}: ComponentProps<typeof S.Root> & {
  readonly marks?: readonly { value: number; label: string }[];
  readonly thumbLabels?: readonly string[];
}): ReactElement {
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  const count = (props.value ?? props.defaultValue ?? [0]).length;
  return (
    <S.Root
      className={cn(
        'relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-40',
        className,
      )}
      {...props}
    >
      <S.Track className="relative h-1 grow overflow-hidden rounded-full bg-line">
        <S.Range className="absolute h-full bg-accent/70" />
      </S.Track>
      {marks?.map((mark) => (
        <span
          key={mark.label}
          title={mark.label}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-muted"
          style={{ left: `${((mark.value - min) / (max - min || 1)) * 100}%` }}
        />
      ))}
      {Array.from({ length: count }, (_, i) => (
        <S.Thumb
          key={i}
          aria-label={thumbLabels?.[i]}
          className="block size-4 rounded-full bg-white shadow-[0_0_0_0.5px_oklch(0_0_0/0.2),0_1px_3px_oklch(0_0_0/0.25)] transition-transform hover:scale-110 focus-visible:scale-110 focus-visible:outline-2 focus-visible:outline-accent"
        />
      ))}
    </S.Root>
  );
}

/* Segmented control */

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = 'sm',
}: {
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly options: readonly { value: T; label: ReactNode; title?: string }[];
  readonly label: string;
  readonly className?: string;
  readonly size?: 'sm' | 'xs';
}): ReactElement {
  return (
    <G.Root
      type="single"
      value={value}
      aria-label={label}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
      className={cn('inline-flex rounded-md border border-line bg-field p-0.5', className)}
    >
      {options.map((option) => (
        <G.Item
          key={option.value}
          value={option.value}
          title={option.title}
          className={cn(
            'inline-flex items-center gap-1 rounded-[5px] px-2 font-medium whitespace-nowrap text-muted transition-colors hover:text-fg data-[state=on]:bg-surface data-[state=on]:text-fg data-[state=on]:shadow-[0_0_0_1px_var(--line)] [&_svg]:size-3.5',
            size === 'sm' ? 'h-6 text-small' : 'h-5 text-small',
          )}
        >
          {option.label}
        </G.Item>
      ))}
    </G.Root>
  );
}

/* Small pieces */

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: ComponentProps<'span'> & {
  readonly tone?: 'neutral' | 'accent' | 'warn' | 'ok';
}): ReactElement {
  const tones = {
    neutral: 'border-line text-muted bg-field',
    accent: 'border-accent/30 text-accent bg-accent-soft',
    warn: 'border-warn/40 text-fg bg-warn-soft',
    ok: 'border-ok/40 text-ok bg-ok/10',
  };
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-full border px-2 text-small font-medium whitespace-nowrap [&_svg]:size-3',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

/**
 * A value at rest: text with no box. A fill shows under the pointer, and the
 * field's edge while it has focus or its value is refused.
 */
export const QUIET_FIELD =
  'border border-transparent bg-transparent text-fg hover:bg-field focus:border-accent focus:bg-surface focus:outline-none aria-[invalid=true]:border-danger disabled:text-muted disabled:hover:bg-transparent';

/**
 * A text field: boxed where something is to be typed (a search, a new
 * element's label), quiet where it shows a value that can be changed.
 */
export function Input({
  className,
  quiet = false,
  ...props
}: ComponentProps<'input'> & { readonly quiet?: boolean }): ReactElement {
  return (
    <input
      className={cn(
        'h-8 w-full rounded-md px-2.5 text-ui placeholder:text-faint',
        quiet
          ? QUIET_FIELD
          : 'border border-line bg-surface text-fg focus:border-accent focus:outline-none aria-[invalid=true]:border-danger',
        className,
      )}
      {...props}
    />
  );
}
