import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** joins class names and lets a later Tailwind class win over an earlier one (used by the reUI components) */
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }
