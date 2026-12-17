// Mocked MySQL store (delegates to in-memory store in AI Studio environment).
import { createFileStore } from './fileStore.ts';

export async function createMysqlStore(_config: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  auditLimit?: number;
}) {
  console.warn('[AI Studio] MySQL not connected — using in-memory mock store');
  const mem = await createFileStore({ auditLimit: _config?.auditLimit });
  return {
    ...mem,
    kind: 'mysql-mock',
  };
}
