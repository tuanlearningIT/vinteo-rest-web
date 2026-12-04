import { createFileStore } from './fileStore.ts';

export async function createStore(cfg: Record<string, any> = {}) {
  const mode = cfg.type || cfg.kind;
  if (mode === 'mysql') {
    const { createMysqlStore } = await import('./mysqlStore.ts');
    return createMysqlStore(cfg as any);
  }
  if (mode === 'file') return createFileStore({ file: cfg.file || './data/console.json' });
  return createFileStore({});
}
