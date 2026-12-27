import { useEffect, useState } from 'react';
import { api } from '../platform/api';

const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

/** Loads a project asset (image) as a data URL, cached per project+path. */
export function useAsset(root: string, rel: string | undefined): string | null {
  const key = rel ? `${root}\u0000${rel}` : '';
  const [, setLoaded] = useState('');
  useEffect(() => {
    if (!key || !rel || cache.has(key)) return;
    let alive = true;
    let job = pending.get(key);
    if (!job) {
      job = api.readAsset(root, rel);
      pending.set(key, job);
    }
    job
      .then((u) => {
        cache.set(key, u);
        if (alive) setLoaded(key); // draws it
      })
      .catch(() => {})
      .finally(() => pending.delete(key));
    return () => {
      alive = false;
    };
  }, [key, root, rel]);
  return cache.get(key) || null; // never the image of the entry before
}
