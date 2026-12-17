'use client';
import type { Icon as PhIcon, IconWeight } from '@phosphor-icons/react';

export type IconType = PhIcon;
/** Phosphor wrapper so every icon in the app shares one size and weight. */
export default function Icon({ i: I, s = 16, w = 'regular', className, style }: { i: PhIcon; s?: number; w?: IconWeight; className?: string; style?: React.CSSProperties }) {
  return <I size={s} weight={w} className={className} style={style} aria-hidden />;
}
