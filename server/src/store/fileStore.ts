// Console data (conference groups, audit log) in memory, optionally persisted to a JSON file.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { HttpError } from '../domain/errors.ts';
import { atomicWriteJson } from '../infra/jsonStore.ts';

export async function createFileStore({ file = null, auditLimit = 5000 }: { file?: string | null; auditLimit?: number } = {}) {
  let data: { groups: any[]; audit: any[] } = { groups: [], audit: [] };
  if (file) {
    try {
      data = { ...data, ...JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) };
    } catch (e: any) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  let saving = Promise.resolve();
  const save = () => {
    if (!file) return Promise.resolve();
    const snap = structuredClone(data);
    saving = saving
      .then(() => atomicWriteJson(file, snap))
      .catch((e: any) => console.error('store save failed:', e.message));
    return saving;
  };
  const byId = (id: string) => data.groups.find((g) => g.id === id);
  const descendants = (id: string) => {
    const out: string[] = [];
    const visited = new Set<string>([id]);
    const walk = (p: string) =>
      data.groups
        .filter((g) => g.parentId === p && !visited.has(g.id))
        .forEach((g) => {
          visited.add(g.id);
          out.push(g.id);
          walk(g.id);
        });
    walk(id);
    return out;
  };

  return {
    kind: file ? 'file' : 'memory',
    async listGroups() { return structuredClone(data.groups); },
    async createGroup({ name, parentId = null, auto = false, id }: { name: string; parentId?: string | null; auto?: boolean; id?: string }) {
      if (parentId && !byId(parentId)) throw new HttpError(400, 'Nhóm cha không tồn tại');
      const g = { id: id || randomUUID(), parentId, name, auto: !!auto, sort: data.groups.length, members: [] };
      data.groups.push(g);
      await save();
      return structuredClone(g);
    },
    async updateGroup(id: string, patch: { name?: string; parentId?: string | null }) {
      const g = byId(id);
      if (!g) return null;
      if (patch.name !== undefined) g.name = patch.name;
      if (patch.parentId !== undefined) g.parentId = patch.parentId;
      await save();
      return structuredClone(g);
    },
    async deleteGroup(id: string) {
      const ids = new Set([id, ...descendants(id)]);
      const before = data.groups.length;
      data.groups = data.groups.filter((g) => !ids.has(g.id));
      await save();
      return before - data.groups.length;
    },
    async isDescendant(ancestorId: string, id: string) { return descendants(ancestorId).includes(id); },
    async addMembers(id: string, members: Array<{ mcu: string; number: string }>) {
      const g = byId(id);
      if (!g) return null;
      for (const m of members) if (!g.members.some((x: any) => x.mcu === m.mcu && x.number === m.number)) g.members.push({ mcu: m.mcu, number: String(m.number) });
      await save();
      return structuredClone(g);
    },
    async removeMember(id: string, mcu: string, number: string) {
      const g = byId(id);
      if (!g) return null;
      g.members = g.members.filter((m: any) => !(m.mcu === mcu && m.number === String(number)));
      await save();
      return structuredClone(g);
    },
    async replaceAutoGroups(rows: any[]) {
      const manual = data.groups.filter((g) => !g.auto);
      const ids = new Set(rows.map((r) => r.id));
      for (const g of manual) if (g.parentId && !ids.has(g.parentId) && !manual.some((m) => m.id === g.parentId)) g.parentId = null;
      data.groups = [...rows.map((r, i) => ({ ...r, auto: true, sort: i })), ...manual];
      await save();
      return data.groups.length;
    },
    async addAudit(entry: Record<string, any>) {
      const e = { id: randomUUID(), at: new Date().toISOString(), ...entry };
      data.audit.unshift(e);
      if (data.audit.length > auditLimit) data.audit.length = auditLimit;
      await save();
      return e;
    },
    async listAudit(limit = 100) { return data.audit.slice(0, limit); },
    async close() { await saving; },
  };
}
