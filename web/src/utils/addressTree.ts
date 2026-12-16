import type { AddressEntry, AddressGroup } from '@/types/vinteo';

export interface AddressTreeNode {
  group: AddressGroup;
  depth: number;
  children: AddressTreeNode[];
  directEntries: AddressEntry[];
  allEntries: AddressEntry[];
}

export function getInvalidParentIds(groups: AddressGroup[], targetId: string): Set<string> {
  const invalid = new Set<string>([targetId]);
  let added = true;
  while (added) {
    added = false;
    for (const g of groups) {
      if (g.parentId && invalid.has(g.parentId) && !invalid.has(g.id)) {
        invalid.add(g.id);
        added = true;
      }
    }
  }
  return invalid;
}

export function buildAddressBookTree(
  groups: AddressGroup[],
  entries: AddressEntry[],
  query = ''
): { roots: AddressTreeNode[]; ungrouped: AddressEntry[] } {
  const q = query.trim().toLowerCase();
  const groupIds = new Set(groups.map((g) => g.id));
  const entriesByGroup = new Map<string, AddressEntry[]>();
  const ungrouped: AddressEntry[] = [];

  for (const e of entries) {
    if (q && !`${e.name} ${e.address} ${e.protocol}`.toLowerCase().includes(q)) continue;
    if (e.groupId && groupIds.has(e.groupId)) {
      const list = entriesByGroup.get(e.groupId);
      if (list) list.push(e);
      else entriesByGroup.set(e.groupId, [e]);
    } else {
      ungrouped.push(e);
    }
  }

  const childrenByParent = new Map<string | null, AddressGroup[]>();
  for (const g of groups) {
    const pid = g.parentId && groupIds.has(g.parentId) && g.parentId !== g.id ? g.parentId : null;
    const list = childrenByParent.get(pid);
    if (list) list.push(g);
    else childrenByParent.set(pid, [g]);
  }

  const visited = new Set<string>();
  const buildNode = (g: AddressGroup, depth: number): AddressTreeNode | null => {
    if (visited.has(g.id)) return null;
    visited.add(g.id);
    const directEntries = entriesByGroup.get(g.id) ?? [];
    const childGroups = childrenByParent.get(g.id) ?? [];
    const children = childGroups
      .map((cg) => buildNode(cg, depth + 1))
      .filter((n): n is AddressTreeNode => n !== null);
    const allEntries = [...directEntries, ...children.flatMap((c) => c.allEntries)];
    if (q && allEntries.length === 0 && !g.name.toLowerCase().includes(q)) {
      return null;
    }
    return { group: g, depth, children, directEntries, allEntries };
  };

  const roots = (childrenByParent.get(null) ?? [])
    .map((g) => buildNode(g, 0))
    .filter((n): n is AddressTreeNode => n !== null);

  return { roots, ungrouped };
}

export function flattenAddressTree(nodes: AddressTreeNode[]): AddressTreeNode[] {
  const out: AddressTreeNode[] = [];
  const walk = (list: AddressTreeNode[]) => {
    for (const n of list) {
      out.push(n);
      walk(n.children);
    }
  };
  walk(nodes);
  return out;
}
