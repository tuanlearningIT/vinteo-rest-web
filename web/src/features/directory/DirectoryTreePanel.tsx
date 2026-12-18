import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState, type CSSProperties, type FC, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronRight, Clock, Folder, FolderOpen, FolderPlus, Loader2, Phone, Plus, Search, UserPlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCurrentUiZoom } from '@/constants/layout';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PromptDialog } from '@/components/PromptDialog';
import { RmxModal } from '@/components/RmxModal';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildAddressBookEntryMenuItems, buildAddressBookGroupMenuItems } from '@/components/context-menu/contextMenuActions';
import { StatusDot } from '@/components/StatusDot';
import { useOpsDirectory, useOpsInfra } from '@/context';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type { AddressEntry, ConferenceGroupNode, ConferenceSummary, DirectoryEntry, DragPayload, ParticipantInfo, SharedAddressbook } from '@/types/vinteo';
import { buildAddressBookTree, flattenAddressTree, type AddressTreeNode } from '@/utils/addressTree';
import { setDrag } from '@/utils/dnd';
import { canonicalCallTargetId, isEphemeralBrowserParticipant, stripProtoPrefix } from '@/utils/participantList';
import { UngroupedPhonePanel } from './UngroupedPhonePanel';
import { loadPhoneHistory, subscribePhoneHistory } from '@/utils/phoneHistory';

interface FolderItem {
  key: string;
  entryId?: string;
  groupId?: string | null;
  kind: 'account' | 'address';
  name: string;
  number?: string;
  address: string;
  protocol: string;
  online: boolean | null;
}

export interface DirectoryTreePanelProps {
  mcuId?: string;
  conf: ConferenceSummary | null;
  parts?: ParticipantInfo[];
  onlineIdSet?: Set<string>;
  callingIds?: Set<string>;
  directory: DirectoryEntry[];
  groups?: ConferenceGroupNode[];
  sharedAddressbook: SharedAddressbook;
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onInviteNumber?: (num: string) => void;
  onInviteGroup?: (groupId: string, label?: string) => void;
  onDialAddress?: (addr: string, proto: string) => void;
  onCancelCalling?: (id: string) => void;
}

const EMPTY_GROUPS: ConferenceGroupNode[] = [];

const DirectoryTreePanelComponent: FC<DirectoryTreePanelProps> = ({
  mcuId = '',
  conf,
  parts,
  onlineIdSet,
  callingIds,
  directory,
  groups = EMPTY_GROUPS,
  sharedAddressbook,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onInviteNumber,
  onInviteGroup,
  onDialAddress,
  onCancelCalling,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [selectedEntryKey, setSelectedEntryKey] = useState<string>('');
  const [groupPrompt, setGroupPrompt] = useState<{ scope: 'ab' | 'conf'; mode: 'create' | 'rename'; parentId?: string | null; id?: string; initial?: string; title: string } | null>(null);
  const [entryModal, setEntryModal] = useState<{ id?: string; name: string; address: string; protocol: 'SIP' | 'H323'; groupId: string | null } | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  const [confirmDel, setConfirmDel] = useState<{ kind: 'ab-group' | 'conf-group' | 'entry'; id: string; name: string } | null>(null);
  const { refreshGroups } = useOpsDirectory();
  const { activeMcu, refreshAll } = useOpsInfra();
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const reloadDirectory = async () => {
    await Promise.all([refreshGroups(), refreshAll()]);
  };

  const [hierarchyWidth, setHierarchyWidth] = useState<number>(() => {
    const raw = Number(localStorage.getItem('vinteo.abHierarchyWidth'));
    return Number.isFinite(raw) && raw >= 90 && raw <= 360 ? raw : 148;
  });

  const onHierarchyResizeDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const zoom = getCurrentUiZoom();
      const startX = e.clientX;
      const startW = hierarchyWidth;
      let latest = startW;
      let rafId = 0;

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: PointerEvent) => {
        latest = Math.max(90, Math.min(360, Math.round(startW + (ev.clientX - startX) / zoom)));
        if (rafId === 0) {
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            setHierarchyWidth(latest);
          });
        }
      };

      const finish = () => {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        setHierarchyWidth(latest);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        window.removeEventListener('blur', finish);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        try {
          localStorage.setItem('vinteo.abHierarchyWidth', String(latest));
        } catch {
          // ignore storage errors
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      window.addEventListener('blur', finish);
    },
    [hierarchyWidth]
  );

  const effectiveOnlineSet = useMemo(() => {
    if (onlineIdSet) return onlineIdSet;
    const s = new Set<string>();
    if (parts) {
      for (const p of parts) {
        if (!p.online || isEphemeralBrowserParticipant(p)) continue;
        const id = String(p.id);
        s.add(id);
        s.add(stripProtoPrefix(id));
        s.add(canonicalCallTargetId(id));
      }
    }
    return s;
  }, [onlineIdSet, parts]);

  const abTree = useMemo(
    () => buildAddressBookTree(sharedAddressbook?.groups || [], sharedAddressbook?.entries || [], deferredQuery),
    [sharedAddressbook, deferredQuery]
  );

  const flatAbGroups = useMemo(
    () => flattenAddressTree(buildAddressBookTree(sharedAddressbook?.groups || [], [], '').roots),
    [sharedAddressbook?.groups]
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string>('mcu_dir');
  const [historyVersion, setHistoryVersion] = useState(0);

  useEffect(() => {
    return subscribePhoneHistory(mcuId, () => {
      setHistoryVersion((v) => v + 1);
    });
  }, [mcuId]);

  const recentCallCount = useMemo(
    () => loadPhoneHistory(mcuId).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- historyVersion refreshes count on call history changes
    [mcuId, historyVersion]
  );

  const folders = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const out: Array<{ id: string; name: string; items: FolderItem[]; badgeCount: number }> = [];

    const mcuItems: FolderItem[] = directory
      .filter((d) => !q || `${d.name || ''} ${d.number || ''} ${d.protocol || ''}`.toLowerCase().includes(q))
      .map((d) => ({
        key: `mcu:${d.number}`,
        kind: 'account',
        name: d.name || d.number,
        number: String(d.number),
        address: String(d.number),
        protocol: d.protocol || 'H323',
        online: !!d.online,
      }));
    out.push({ id: 'mcu_dir', name: t('directory.mcuDirName'), items: mcuItems, badgeCount: mcuItems.length });

    out.push({
      id: 'ab_other',
      name: t('directory.ungroupedName'),
      items: abTree.ungrouped.map((e) => ({
        key: `ab:${e.id}`,
        entryId: e.id,
        groupId: e.groupId ?? null,
        kind: 'address',
        name: e.name,
        address: e.address,
        protocol: e.protocol || 'SIP',
        online: null,
      })),
      badgeCount: recentCallCount,
    });

    return out;
  }, [abTree.ungrouped, directory, deferredQuery, recentCallCount, t]);

  const toFolderItem = (e: AddressEntry): FolderItem => ({
    key: `ab:${e.id}`,
    entryId: e.id,
    groupId: e.groupId ?? null,
    kind: 'address',
    name: e.name,
    address: e.address,
    protocol: e.protocol || 'SIP',
    online: null,
  });

  const abBranchItemsMap = useMemo(() => {
    const map = new Map<string, FolderItem[]>();
    const walk = (nodes: AddressTreeNode[]) => {
      for (const n of nodes) {
        map.set(`abg_${n.group.id}`, n.allEntries.map(toFolderItem));
        if (n.children.length) walk(n.children);
      }
    };
    walk(abTree.roots);
    return map;
  }, [abTree.roots]);

  const dirMap = useMemo(() => {
    const m = new Map<string, DirectoryEntry>();
    for (const d of directory) m.set(String(d.number), d);
    return m;
  }, [directory]);

  const groupMemberItems = useMemo(() => {
    const collect = (node: ConferenceGroupNode): FolderItem[] => {
      const own = (node.members || [])
        .filter((m) => !mcuId || !m.mcu || m.mcu === mcuId)
        .map((m) => {
          const d = dirMap.get(String(m.number));
          return {
            key: `grp:${node.id}:${m.number}`,
            kind: 'account' as const,
            name: d?.name || m.number,
            number: String(m.number),
            address: String(m.number),
            protocol: d?.protocol || 'H323',
            online: d ? !!d.online : null,
          };
        });
      const sub = (node.children || []).flatMap(collect);
      return [...own, ...sub];
    };
    const map = new Map<string, { node: ConferenceGroupNode; items: FolderItem[] }>();
    const walk = (nodes: ConferenceGroupNode[]) => {
      for (const n of nodes) {
        map.set(`cgrp_${n.id}`, { node: n, items: collect(n) });
        if (n.children?.length) walk(n.children);
      }
    };
    walk(groups);
    return map;
  }, [dirMap, groups, mcuId]);

  const handlePhoneDialTarget = useCallback(
    (target: string, protocol: 'SIP' | 'H323') => {
      if (dirMap.has(target)) {
        onInviteNumber?.(target);
      } else {
        onDialAddress?.(target, protocol);
      }
    },
    [dirMap, onDialAddress, onInviteNumber]
  );
  const effectiveNodeId = useMemo(() => {
    if (selectedNodeId === 'mcu_dir' || selectedNodeId === 'ab_other' || groupMemberItems.has(selectedNodeId)) {
      return selectedNodeId;
    }
    const exists = abTree.roots.some(function hasId(n: AddressTreeNode): boolean {
      return `abg_${n.group.id}` === selectedNodeId || n.children.some(hasId);
    });
    if (exists) return selectedNodeId;
    if (abTree.roots.length > 0) return `abg_${abTree.roots[0].group.id}`;
    if (groups.length > 0) return `cgrp_${groups[0].id}`;
    return 'mcu_dir';
  }, [abTree.roots, groupMemberItems, groups, selectedNodeId]);

  const selectedItems = useMemo(() => {
    if (groupMemberItems.has(effectiveNodeId)) return groupMemberItems.get(effectiveNodeId)!.items;
    if (effectiveNodeId === 'ab_other') return abTree.ungrouped.map(toFolderItem);
    if (effectiveNodeId === 'mcu_dir') return folders.find((f) => f.id === 'mcu_dir')?.items ?? [];
    const findNode = (nodes: AddressTreeNode[]): AddressTreeNode | null => {
      for (const n of nodes) {
        if (`abg_${n.group.id}` === effectiveNodeId) return n;
        const hit = findNode(n.children);
        if (hit) return hit;
      }
      return null;
    };
    const node = findNode(abTree.roots);
    return node ? node.allEntries.map(toFolderItem) : [];
  }, [abTree.roots, abTree.ungrouped, effectiveNodeId, folders, groupMemberItems]);

  const selectedTitle = useMemo(() => {
    if (groupMemberItems.has(effectiveNodeId)) return groupMemberItems.get(effectiveNodeId)!.node.name;
    if (effectiveNodeId === 'ab_other') return t('directory.ungroupedName');
    if (effectiveNodeId === 'mcu_dir') return t('directory.mcuDirName');
    const findNode = (nodes: AddressTreeNode[]): AddressTreeNode | null => {
      for (const n of nodes) {
        if (`abg_${n.group.id}` === effectiveNodeId) return n;
        const hit = findNode(n.children);
        if (hit) return hit;
      }
      return null;
    };
    return findNode(abTree.roots)?.group.name || t('directory.defaultTitle');
  }, [abTree.roots, effectiveNodeId, groupMemberItems, t]);

  const {
    containerRef: dirTableRef,
    isVirtualized: dirVirtualized,
    handleScroll: handleDirScroll,
    visibleItems: visibleDirItems,
    topSpacerHeight: dirTopPad,
    bottomSpacerHeight: dirBottomPad,
  } = useListVirtualizer(selectedItems, {
    rowHeight: 26,
    threshold: 30,
    resetKey: `${effectiveNodeId}:${deferredQuery}`,
  });

  const isItemDialable = useCallback(
    (it: FolderItem) => {
      const canon = canonicalCallTargetId(it.address);
      return (
        !effectiveOnlineSet.has(it.address) &&
        !effectiveOnlineSet.has(canon) &&
        !(callingIds && (callingIds.has(it.address) || callingIds.has(canon)))
      );
    },
    [callingIds, effectiveOnlineSet]
  );

  type HierarchyRow =
    | { kind: 'ab'; key: string; node: AddressTreeNode }
    | { kind: 'conf'; key: string; gNode: ConferenceGroupNode; depth: number; count: number }
    | { kind: 'folder'; key: string; folder: (typeof folders)[number] };

  const hierarchyRows = useMemo<HierarchyRow[]>(() => {
    const rows: HierarchyRow[] = [];
    const walkAb = (nodes: AddressTreeNode[]) => {
      for (const node of nodes) {
        const fid = `abg_${node.group.id}`;
        rows.push({ kind: 'ab', key: fid, node });
        if (!collapsedFolders[fid] && node.children.length > 0) {
          walkAb(node.children);
        }
      }
    };
    walkAb(abTree.roots);

    const walkConf = (nodes: ConferenceGroupNode[], depth: number) => {
      for (const gNode of nodes) {
        const gid = `cgrp_${gNode.id}`;
        const count = groupMemberItems.get(gid)?.items.length ?? 0;
        rows.push({ kind: 'conf', key: gid, gNode, depth, count });
        if (!collapsedFolders[gid] && gNode.children?.length) {
          walkConf(gNode.children, depth + 1);
        }
      }
    };
    walkConf(groups, 0);

    for (const folder of folders) {
      rows.push({ kind: 'folder', key: folder.id, folder });
    }
    return rows;
  }, [abTree.roots, collapsedFolders, folders, groupMemberItems, groups]);

  const {
    containerRef: hierListRef,
    isVirtualized: hierVirtualized,
    handleScroll: handleHierScroll,
    visibleItems: visibleHierRows,
    topSpacerHeight: hierTopPad,
    bottomSpacerHeight: hierBottomPad,
  } = useListVirtualizer(hierarchyRows, {
    rowHeight: 24,
    threshold: 35,
    resetKey: deferredQuery,
  });

  return (
    <div style={{ flex: 1, minHeight: 0, minWidth: 0, width: '100%', display: 'flex', flexDirection: 'column' }}>
      <div className="rmx-pane-toolbar" style={{ padding: '4px 6px', minWidth: 0 }}>
        <div className="ops-search-box" style={{ height: 22, width: '100%', minWidth: 0 }}>
          <Search size={11} color="var(--icon-sky)" />
          <input
            className="ops-bare-input"
            style={{ fontSize: 11 }}
            placeholder={t('directory.searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="ops-search-clear" onClick={() => setQuery('')}>
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {/* 2-Column Split: Hierarchy (left) + Draggable Splitter + Endpoints Table (right) */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', borderTop: '1px solid var(--border-default)' }}>
        {/* Left: Hierarchy */}
        <div style={{ width: hierarchyWidth, flexShrink: 0, display: 'flex', flexDirection: 'column', minHeight: 0, backgroundColor: 'var(--surface-panel-alt)' }}>
          <div style={{ padding: '4px 6px', fontSize: 10.5, fontWeight: 700, borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <span>{t('directory.hierarchyTitle')}</span>
          </div>
          <div
            ref={hierListRef}
            onScroll={hierVirtualized ? handleHierScroll : undefined}
            style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '2px 0' }}
            onContextMenu={(e) => {
              if ((e.target as HTMLElement).closest('.rmx-tree-header')) return;
              openMenu(e, [
                {
                  id: 'abg-root-create',
                  label: t('directory.addGroupMenu'),
                  icon: <FolderPlus size={13} color="var(--icon-amber)" />,
                  onSelect: () => setGroupPrompt({ scope: 'ab', mode: 'create', parentId: null, title: t('directory.createAbGroupTitle') }),
                },
              ]);
            }}
          >
            {hierTopPad > 0 && <div style={{ height: hierTopPad, flexShrink: 0 }} aria-hidden="true" />}
            {visibleHierRows.map((row) => {
              if (row.kind === 'ab') {
                const { node, key: fid } = row;
                const isCollapsed = !!collapsedFolders[fid];
                const isSel = effectiveNodeId === fid;
                const branchItems = abBranchItemsMap.get(fid) ?? [];
                const canCheckDialable = !!conf?.active && branchItems.length > 0;
                const hasDialableBranch = canCheckDialable && branchItems.some(isItemDialable);
                const canDragBranch = hasDialableBranch && !touchMode;
                return (
                  <div
                    key={fid}
                    className={`rmx-tree-header${isSel ? ' rmx-row--selected' : ''}`}
                    draggable={canDragBranch}
                    style={{
                      paddingLeft: 4 + node.depth * 10,
                      paddingRight: 4,
                      height: 24,
                      cursor: canDragBranch ? 'grab' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 3,
                    }}
                    onClick={() => setSelectedNodeId(fid)}
                    onDoubleClick={() => setCollapsedFolders((m) => ({ ...m, [fid]: !m[fid] }))}
                    onContextMenu={(e) => {
                      e.stopPropagation();
                      const dialableBranch = canCheckDialable ? branchItems.filter(isItemDialable) : [];
                      openMenu(
                        e,
                        buildAddressBookGroupMenuItems(node.group, !!conf?.active, dialableBranch.length, {
                          onDialGroup: () => {
                            dialableBranch.forEach((it) => onDialAddress?.(it.address, it.protocol));
                          },
                          onNewSubgroup: () =>
                            setGroupPrompt({
                              scope: 'ab',
                              mode: 'create',
                              parentId: node.group.id,
                              title: t('directory.addSubgroupTitle', { name: node.group.name }),
                            }),
                          onRename: () =>
                            setGroupPrompt({
                              scope: 'ab',
                              mode: 'rename',
                              id: node.group.id,
                              parentId: node.group.parentId ?? null,
                              initial: node.group.name,
                              title: t('directory.renameGroupTitle'),
                            }),
                          onDelete: () => setConfirmDel({ kind: 'ab-group', id: node.group.id, name: node.group.name }),
                        })
                      );
                    }}
                    onDragStart={(e) => {
                      const dialableBranch = canDragBranch ? branchItems.filter(isItemDialable) : [];
                      if (dialableBranch.length === 0) {
                        e.preventDefault();
                        return;
                      }
                      setDrag(e, {
                        kind: 'folder',
                        label: node.group.name,
                        items: dialableBranch.map((it) => ({
                          kind: it.kind,
                          address: it.address,
                          protocol: it.protocol,
                          label: it.name,
                        })),
                      });
                    }}
                  >
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--ghost"
                      style={{ width: 14, height: 14, padding: 0, flexShrink: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedFolders((m) => ({ ...m, [fid]: !m[fid] }));
                      }}
                    >
                      {node.children.length > 0 ? (isCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />) : null}
                    </button>
                    {isCollapsed ? (
                      <Folder size={11} color="var(--icon-amber)" />
                    ) : (
                      <FolderOpen size={11} color="var(--icon-amber)" />
                    )}
                    <span
                      style={{ flex: 1, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={node.group.name}
                    >
                      {node.group.name}
                    </span>
                    <span className="ops-mono" style={{ fontSize: 9.5, color: 'var(--text-dim)' }}>{node.allEntries.length}</span>
                  </div>
                );
              }

              if (row.kind === 'conf') {
                const { gNode, depth, count, key: gid } = row;
                const isCollapsed = !!collapsedFolders[gid];
                const isSel = effectiveNodeId === gid;
                const canDragGrp = !!conf?.active && !touchMode && count > 0;
                return (
                  <div
                    key={gid}
                    className={`rmx-tree-header${isSel ? ' rmx-row--selected' : ''}`}
                    draggable={canDragGrp}
                    style={{ paddingLeft: 4 + depth * 10, paddingRight: 4, height: 24, cursor: canDragGrp ? 'grab' : 'pointer', display: 'flex', alignItems: 'center', gap: 3 }}
                    onClick={() => setSelectedNodeId(gid)}
                    onContextMenu={(e) => {
                      e.stopPropagation();
                      openMenu(
                        e,
                        buildAddressBookGroupMenuItems({ id: gNode.id, name: gNode.name }, !!conf?.active, count, {
                          onDialGroup: () => onInviteGroup?.(gNode.id, gNode.name),
                          onNewSubgroup: () =>
                            setGroupPrompt({
                              scope: 'conf',
                              mode: 'create',
                              parentId: gNode.id,
                              title: t('directory.addSubgroupTitle', { name: gNode.name }),
                            }),
                          onRename: () =>
                            setGroupPrompt({
                              scope: 'conf',
                              mode: 'rename',
                              id: gNode.id,
                              initial: gNode.name,
                              title: t('directory.renameGenericTitle'),
                            }),
                          ...(!gNode.auto
                            ? { onDelete: () => setConfirmDel({ kind: 'conf-group', id: gNode.id, name: gNode.name }) }
                            : {}),
                        })
                      );
                    }}
                    onDragStart={(e) => {
                      if (!canDragGrp) {
                        e.preventDefault();
                        return;
                      }
                      setDrag(e, { kind: 'group', id: gNode.id, label: gNode.name });
                    }}
                  >
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs ops-btn--ghost"
                      style={{ width: 14, height: 14, padding: 0, flexShrink: 0 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedFolders((m) => ({ ...m, [gid]: !m[gid] }));
                      }}
                    >
                      {gNode.children?.length ? (isCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />) : null}
                    </button>
                    {isCollapsed ? (
                      <Folder size={11} color="var(--icon-amber)" />
                    ) : (
                      <FolderOpen size={11} color="var(--icon-amber)" />
                    )}
                    <span
                      style={{ flex: 1, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={gNode.name}
                    >
                      {gNode.name}
                    </span>
                    <span className="ops-mono" style={{ fontSize: 9.5, color: 'var(--text-dim)' }}>{count}</span>
                  </div>
                );
              }

              const { folder } = row;
              const isSel = effectiveNodeId === folder.id;
              const canCheckFolder = folder.id !== 'ab_other' && !!conf?.active && folder.items.length > 0;
              const canDragFolder = canCheckFolder && !touchMode && folder.items.some(isItemDialable);
              return (
                <div
                  key={folder.id}
                  className={`rmx-tree-header${isSel ? ' rmx-row--selected' : ''}`}
                  draggable={canDragFolder}
                  style={{ paddingLeft: 4, paddingRight: 4, height: 24, cursor: canDragFolder ? 'grab' : 'pointer', display: 'flex', alignItems: 'center', gap: 3 }}
                  onClick={() => setSelectedNodeId(folder.id)}
                  onDragStart={(e) => {
                    const dialableFolder = canDragFolder ? folder.items.filter(isItemDialable) : [];
                    if (dialableFolder.length === 0) {
                      e.preventDefault();
                      return;
                    }
                    setDrag(e, {
                      kind: 'folder',
                      label: folder.name,
                      items: dialableFolder.map((it) => ({
                        kind: it.kind,
                        number: it.number,
                        address: it.address,
                        protocol: it.protocol,
                        label: it.name,
                      })),
                    });
                  }}
                  onContextMenu={(e) => {
                    e.stopPropagation();
                    if (folder.id === 'ab_other') {
                      openMenu(e, [
                        {
                          id: 'ab-other-new-group',
                          label: t('directory.addGroupMenu'),
                          icon: <FolderPlus size={13} color="var(--icon-amber)" />,
                          onSelect: () =>
                            setGroupPrompt({ scope: 'ab', mode: 'create', parentId: null, title: t('directory.createAbGroupTitle') }),
                        },
                      ]);
                      return;
                    }
                    const dialableFolder = canCheckFolder ? folder.items.filter(isItemDialable) : [];
                    const baseItems = buildAddressBookGroupMenuItems(
                      { id: folder.id, name: folder.name },
                      !!conf?.active,
                      dialableFolder.length,
                      {
                        onDialGroup: () => {
                          dialableFolder.forEach((it) => {
                            if (it.kind === 'account' && it.number) onInviteNumber?.(it.number);
                            else onDialAddress?.(it.address, it.protocol);
                          });
                        },
                      }
                    );
                    openMenu(e, baseItems);
                  }}
                >
                  <span style={{ width: 14, height: 14, flexShrink: 0 }} aria-hidden="true" />
                  {folder.id === 'ab_other' ? (
                    <Clock size={11} color="var(--icon-orange)" />
                  ) : (
                    <Folder size={11} color="var(--icon-teal)" />
                  )}
                  <span
                    style={{ flex: 1, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={folder.name}
                  >
                    {folder.name}
                  </span>
                  <span className="ops-mono" style={{ fontSize: 9.5, color: 'var(--text-dim)' }}>{folder.badgeCount}</span>
                </div>
              );
            })}
            {hierBottomPad > 0 && <div style={{ height: hierBottomPad, flexShrink: 0 }} aria-hidden="true" />}
          </div>
        </div>

        {/* Resizable Splitter */}
        <div
          role="separator"
          aria-orientation="vertical"
          className="rmx-v-resizer"
          title={t('directory.resizeHierarchyTitle')}
          onPointerDown={onHierarchyResizeDown}
          onDoubleClick={() => {
            setHierarchyWidth(148);
            try {
              localStorage.removeItem('vinteo.abHierarchyWidth');
            } catch {
              // ignore storage errors
            }
          }}
        />

        {/* Right: Recent Calls Table or Endpoints Table */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
          {effectiveNodeId === 'ab_other' ? (
            <UngroupedPhonePanel
              mcuId={mcuId}
              activeMcu={activeMcu}
              conf={conf}
              query={deferredQuery}
              onlineIdSet={effectiveOnlineSet}
              callingIds={callingIds}
              directory={directory}
              touchMode={touchMode}
              touchPick={touchPick}
              onTouchPick={onTouchPick}
              onDialTarget={handlePhoneDialTarget}
              onCancelCalling={onCancelCalling}
            />
          ) : (
            <>
          <div style={{ padding: '4px 6px', fontSize: 10.5, fontWeight: 700, borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
            <span
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              title={`${selectedTitle} (${selectedItems.length})`}
            >
              {selectedTitle} ({selectedItems.length})
            </span>
          </div>
          <div
            ref={dirTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
            onScroll={dirVirtualized ? handleDirScroll : undefined}
            onContextMenu={(e) => {
              if ((e.target as HTMLElement).closest('tbody tr[data-ab-entry="true"]')) return;
              if (!effectiveNodeId.startsWith('abg_')) return;
              const activeGroupId = effectiveNodeId.slice(4);
              openMenu(e, [
                {
                  id: 'ab-empty-add-entry',
                  label: t('directory.addEntryMenu'),
                  icon: <UserPlus size={13} color="var(--icon-emerald)" />,
                  onSelect: () => setEntryModal({ name: '', address: '', protocol: 'SIP', groupId: activeGroupId }),
                },
                {
                  id: 'ab-empty-add-group',
                  label: t('directory.addGroupMenu'),
                  icon: <FolderPlus size={13} color="var(--icon-amber)" />,
                  onSelect: () => setGroupPrompt({ scope: 'ab', mode: 'create', parentId: activeGroupId, title: t('directory.createAbGroupTitle') }),
                },
              ]);
            }}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-26">
              <thead>
                <tr>
                  <th style={{ width: 28 }}>{t('directory.colType')}</th>
                  <th>{t('directory.colName')}</th>
                  <th>{t('directory.colAddress')}</th>
                  <th>{t('directory.colProto')}</th>
                  <th>{t('directory.colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {selectedItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 12, textAlign: 'center', color: 'var(--text-muted)', fontSize: 11 }}>
                      {t('directory.emptyTable')}
                    </td>
                  </tr>
                ) : (
                  <>
                  {dirTopPad > 0 && (
                    <tr aria-hidden="true" className="rmx-virtual-spacer-row">
                      <td
                        colSpan={5}
                        className="rmx-virtual-skeleton"
                        style={{ height: dirTopPad, '--rmx-skel-row-h': '26px' } as CSSProperties}
                      />
                    </tr>
                  )}
                  {visibleDirItems.map((item) => {
                    const canonAddr = canonicalCallTargetId(item.address);
                    const isOnlineInRoom =
                      !!conf?.active && (effectiveOnlineSet.has(item.address) || effectiveOnlineSet.has(canonAddr));
                    const isCalling =
                      !!conf?.active &&
                      !!callingIds &&
                      (callingIds.has(item.address) ||
                        callingIds.has(canonAddr) ||
                        (item.number ? callingIds.has(item.number) : false));
                    const canDrag = !!conf?.active && !touchMode && !isOnlineInRoom && !isCalling;
                    const isPicked =
                      touchMode &&
                      ((item.kind === 'account' && touchPick?.kind === 'account' && touchPick.number === item.number) ||
                        (item.kind === 'address' && touchPick?.kind === 'address' && touchPick.address === item.address));

                    return (
                      <tr
                        key={item.key}
                        data-ab-entry="true"
                        className={selectedEntryKey === item.key ? 'rmx-row--selected' : undefined}
                        draggable={canDrag}
                        style={{
                          cursor: canDrag ? 'grab' : conf?.active ? 'pointer' : 'default',
                          backgroundColor: isPicked ? 'var(--surface-tab-active)' : undefined,
                        }}
                        title={conf?.active ? t('directory.rowTitleActive', { name: item.name }) : item.name}
                        onContextMenu={(e) => {
                          e.stopPropagation();
                          setSelectedEntryKey(item.key);
                          const isSharedAbBranch = effectiveNodeId.startsWith('abg_');
                          const activeGroupId = isSharedAbBranch
                            ? effectiveNodeId.slice(4)
                            : flatAbGroups[0]?.group.id ?? null;
                          openMenu(
                            e,
                            buildAddressBookEntryMenuItems(
                              { name: item.name, address: item.address },
                              !!conf?.active && !isOnlineInRoom && !isCalling,
                              {
                                onDial: () => {
                                  if (item.kind === 'account' && item.number) onInviteNumber?.(item.number);
                                  else onDialAddress?.(item.address, item.protocol);
                                },
                                ...(isSharedAbBranch
                                  ? {
                                      onAddEntry: () =>
                                        setEntryModal({ name: '', address: '', protocol: 'SIP', groupId: activeGroupId }),
                                      onAddGroup: () =>
                                        setGroupPrompt({ scope: 'ab', mode: 'create', parentId: activeGroupId, title: t('directory.createAbGroupTitle') }),
                                    }
                                  : {}),
                                ...(item.entryId
                                  ? {
                                      onEdit: () =>
                                        setEntryModal({
                                          id: item.entryId,
                                          name: item.name,
                                          address: item.address,
                                          protocol: item.protocol === 'H323' ? 'H323' : 'SIP',
                                          groupId: item.groupId ?? flatAbGroups[0]?.group.id ?? null,
                                        }),
                                      onDelete: () =>
                                        setConfirmDel({ kind: 'entry', id: item.entryId!, name: item.name }),
                                    }
                                  : {}),
                              }
                            )
                          );
                        }}
                        onDoubleClick={() => {
                          if (!conf?.active || isOnlineInRoom || isCalling) return;
                          if (item.kind === 'account' && item.number) onInviteNumber?.(item.number);
                          else onDialAddress?.(item.address, item.protocol);
                        }}
                        onClick={() => {
                          setSelectedEntryKey(item.key);
                          if (!touchMode || !conf?.active) return;
                          if (isPicked) onTouchPick?.(null);
                          else if (item.kind === 'account' && item.number) onTouchPick?.({ kind: 'account', number: item.number, label: item.name });
                          else onTouchPick?.({ kind: 'address', address: item.address, protocol: item.protocol, label: item.name });
                        }}
                        onDragStart={(e) => {
                          if (!canDrag) {
                            e.preventDefault();
                            return;
                          }
                          if (item.kind === 'account' && item.number) {
                            setDrag(e, { kind: 'account', number: item.number, label: item.name });
                          } else {
                            setDrag(e, { kind: 'address', address: item.address, protocol: item.protocol, label: item.name });
                          }
                        }}
                      >
                        <td style={{ textAlign: 'center' }}>
                          {isCalling ? (
                            <Loader2 size={10} className="ops-spin" color="var(--icon-sky)" />
                          ) : isOnlineInRoom ? (
                            <StatusDot state="online" size={6} title={t('directory.statusInRoomDot')} />
                          ) : (
                            <Phone size={10} color={item.online ? 'var(--icon-emerald)' : 'var(--icon-sky)'} />
                          )}
                        </td>
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{item.name}</td>
                        <td className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {item.address}
                        </td>
                        <td className="ops-mono" style={{ fontSize: 10, whiteSpace: 'nowrap' }}>{item.protocol}</td>
                        <td style={{ fontSize: 10, whiteSpace: 'nowrap', color: isCalling ? 'var(--text-accent)' : isOnlineInRoom ? 'var(--text-success)' : item.online ? 'var(--text-success)' : 'var(--text-dim)' }}>
                          {isCalling
                            ? t('directory.statusCalling')
                            : isOnlineInRoom
                              ? t('directory.statusInRoom')
                              : item.online === true
                                ? t('directory.statusOnline')
                                : item.online === false
                                  ? t('directory.statusOffline')
                                  : t('directory.statusReady')}
                        </td>
                      </tr>
                    );
                  })}
                  {dirBottomPad > 0 && (
                    <tr aria-hidden="true" className="rmx-virtual-spacer-row">
                      <td
                        colSpan={5}
                        className="rmx-virtual-skeleton"
                        style={{ height: dirBottomPad, '--rmx-skel-row-h': '26px' } as CSSProperties}
                      />
                    </tr>
                  )}
                  </>
                )}
              </tbody>
            </table>
          </div>
            </>
          )}
        </div>
      </div>
      <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />

      {groupPrompt && (
        <PromptDialog
          title={groupPrompt.title}
          label={t('directory.promptGroupLabel')}
          initialValue={groupPrompt.initial || ''}
          placeholder={t('directory.promptGroupPlaceholder')}
          submitLabel={groupPrompt.mode === 'rename' ? t('directory.promptRenameBtn') : t('directory.promptCreateBtn')}
          onCancel={() => setGroupPrompt(null)}
          onSubmit={async (name) => {
            const cur = groupPrompt;
            if (cur.scope === 'conf') {
              if (cur.mode === 'rename' && cur.id) await opsApi.updateGroup(cur.id, { name });
              else await opsApi.createGroup(name, cur.parentId ?? null);
            } else {
              const payload =
                cur.mode === 'rename'
                  ? { id: cur.id, name, parentId: cur.parentId ?? null }
                  : { name, parentId: cur.parentId ?? null };
              await opsApi.saveAddressGroup(payload);
            }
            await reloadDirectory();
            setGroupPrompt(null);
          }}
        />
      )}

      {entryModal && (
        <RmxModal
          title={
            <>
              <Plus size={13} color={entryModal.id ? 'var(--icon-amber)' : 'var(--icon-emerald)'} />
              {entryModal.id ? t('directory.editEntryTitle') : t('directory.addEntryTitle')}
            </>
          }
          ariaLabel={entryModal.id ? t('directory.editEntryAria') : t('directory.addEntryAria')}
          width={400}
          onClose={() => setEntryModal(null)}
          rawContent
        >
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (savingEntry || !entryModal.name.trim() || !entryModal.address.trim()) return;
              const payload = { ...entryModal, name: entryModal.name.trim(), address: entryModal.address.trim() };
              setSavingEntry(true);
              try {
                await opsApi.saveAddressEntry(payload);
                await reloadDirectory();
                setEntryModal(null);
              } finally {
                setSavingEntry(false);
              }
            }}
          >
            <div className="rmx-modal-body" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                {t('directory.entryNameLabel')}
                <input
                  className="ops-input"
                  value={entryModal.name}
                  onChange={(e) => setEntryModal({ ...entryModal, name: e.target.value })}
                  placeholder={t('directory.entryNamePlaceholder')}
                  autoFocus
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                {t('directory.entryAddrLabel')}
                <input
                  className="ops-input"
                  value={entryModal.address}
                  onChange={(e) => setEntryModal({ ...entryModal, address: e.target.value })}
                  placeholder={t('directory.entryAddrPlaceholder')}
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                {t('directory.entryProtoLabel')}
                <select
                  className="ops-select"
                  value={entryModal.protocol}
                  onChange={(e) => setEntryModal({ ...entryModal, protocol: e.target.value as 'SIP' | 'H323' })}
                >
                  <option value="SIP">SIP</option>
                  <option value="H323">H.323</option>
                </select>
              </label>
              {flatAbGroups.length > 0 && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                  {t('directory.entryGroupLabel')}
                  <select
                    className="ops-select"
                    value={entryModal.groupId ?? flatAbGroups[0].group.id}
                    onChange={(e) => setEntryModal({ ...entryModal, groupId: e.target.value || null })}
                  >
                    {flatAbGroups.map((n) => (
                      <option key={n.group.id} value={n.group.id}>
                        {'\u00A0\u00A0'.repeat(n.depth)}
                        {n.group.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="ops-btn ops-btn--sm" disabled={savingEntry} onClick={() => setEntryModal(null)}>{t('common.cancel')}</button>
              <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={savingEntry || !entryModal.name.trim() || !entryModal.address.trim()}>
                {savingEntry ? t('common.saving') : entryModal.id ? t('directory.entrySaveBtn') : t('directory.entryCreateBtn')}
              </button>
            </div>
          </form>
        </RmxModal>
      )}

      {confirmDel && (
        <ConfirmDialog
          title={confirmDel.kind === 'entry' ? t('directory.delEntryTitle') : t('directory.delGroupTitle')}
          message={t('directory.delConfirmMsg', { name: confirmDel.name })}
          confirmLabel={t('common.delete')}
          danger
          onCancel={() => setConfirmDel(null)}
          onConfirm={async () => {
            const target = confirmDel;
            setConfirmDel(null);
            if (target.kind === 'ab-group') await opsApi.deleteAddressGroup(target.id);
            else if (target.kind === 'conf-group') await opsApi.deleteGroup(target.id);
            else await opsApi.deleteAddressEntry(target.id);
            await reloadDirectory();
          }}
        />
      )}
    </div>
  );
};

export const DirectoryTreePanel = memo(DirectoryTreePanelComponent);
