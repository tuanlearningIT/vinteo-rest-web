// Conference groups: org-unit tree built from directory, plus manual groups.
import { createHash } from 'node:crypto';

export const ouId = (pathStr: string): string =>
  'ou-' + createHash('sha1').update(pathStr).digest('hex').slice(0, 16);

export function buildTree(rows: any[]): any[] {
  const byId = new Map<string, any>(rows.map((r) => [r.id, { ...r, children: [] }]));
  const roots: any[] = [];
  for (const n of byId.values()) {
    const parent = n.parentId ? byId.get(n.parentId) : null;
    (parent ? parent.children : roots).push(n);
  }
  const sort = (list: any[]) => {
    list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name, 'vi'));
    list.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

export function orgPathOf(account: any): string[] {
  const info = account.ldapInfo || '';
  const ous = [...String(info).matchAll(/(?:^|,)\s*OU=([^,]+)/gi)].map((m) => m[1].trim()).filter(Boolean);
  if (ous.length) return ous.reverse();
  const g = (account.groups || []).map((x: any) => (typeof x === 'string' ? x : x?.name)).filter(Boolean);
  return g.length ? [g[0]] : [];
}

export function orgRows(directories: Array<{ mcu: string; items: any[] }>): any[] {
  const rows = new Map<string, any>();
  for (const { mcu, items } of directories) {
    for (const a of items) {
      const pathArr = orgPathOf(a);
      if (!pathArr.length) continue;
      let parentId: string | null = null;
      let key = '';
      for (const name of pathArr) {
        key = key ? `${key}/${name}` : name;
        const id = ouId(key);
        if (!rows.has(id)) rows.set(id, { id, parentId, name, members: [] });
        parentId = id;
      }
      if (parentId) rows.get(parentId).members.push({ mcu, number: a.number });
    }
  }
  return [...rows.values()];
}

export function collectMembers(rows: any[], id: string): Array<{ mcu: string; number: string }> {
  const out = new Map<string, { mcu: string; number: string }>();
  const visited = new Set<string>();
  const walk = (gid: string) => {
    if (visited.has(gid)) return;
    visited.add(gid);
    const g = rows.find((r) => r.id === gid);
    if (!g) return;
    for (const m of g.members) out.set(`${m.mcu}:${m.number}`, m);
    rows.filter((r) => r.parentId === gid).forEach((r) => walk(r.id));
  };
  walk(id);
  return [...out.values()];
}
