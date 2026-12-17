import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_GUARD_KEY = 'vinteo_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
    msg
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    let lastError: unknown;
    const delays = [0, 250, 650];

    for (const delay of delays) {
      if (delay > 0) await wait(delay);
      try {
        const mod = await importer();
        try {
          window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
        } catch {
          // ignore storage restrictions
        }
        return mod;
      } catch (err) {
        lastError = err;
        if (!isChunkLoadError(err)) throw err;
      }
    }

    try {
      const prevAt = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
      const now = Date.now();
      if (!prevAt || now - prevAt > RELOAD_COOLDOWN_MS) {
        window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
        window.location.reload();
        return new Promise<{ default: T }>(() => undefined);
      }
    } catch {
      // ignore storage errors and fall through to ErrorBoundary
    }

    throw lastError;
  });
}
