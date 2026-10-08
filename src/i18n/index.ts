import { useCallback } from 'react';
import { useSettings, type Lang } from '../state/settings';
import { en } from './en';
import { tr, type Key } from './tr';

export type { Key };

const DICTS: Record<Lang, Record<Key, string>> = { tr, en };

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s: string = DICTS[lang][key] ?? tr[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export type T = (key: Key, vars?: Record<string, string | number>) => string;

export function useT(): T {
  const lang = useSettings((s) => s.lang);
  return useCallback((key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
}

export const dictionaries = DICTS;
