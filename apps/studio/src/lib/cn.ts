// SPDX-License-Identifier: EPL-2.0
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Studio's four text sizes (styles.css), so `text-small text-muted` keeps both.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['small', 'ui', 'large', 'title'] } },
});

/** Joins class names, letting later Tailwind classes override earlier ones. */
export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));
