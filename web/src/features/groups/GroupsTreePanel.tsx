import { memo, useEffect, useMemo, useRef, useState, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  CornerLeftUp,
  Folder,
  FolderPlus,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PromptDialog } from '@/components/PromptDialog';
import { RmxModal } from '@/components/RmxModal';
import { opsApi } from '@/services';
import { Z_INDEX } from '@/styles/zIndex';
import type { ConferenceGroupNode, ConferenceSummary, DirectoryEntry } from '@/types/vinteo';
import { allowDrop, clearDrag, getDrag, hasDragPayload, hasGroupDragPayload, setDrag } from '@/utils/dnd';

export interface GroupsTreePanelProps {
  mcuId: string;
  confId: string;
  conf: ConferenceSummary | null;
  groups: ConferenceGroupNode[];
  callingIds?: Set<string>;
  directory?: DirectoryEntry[];
  onGroupsChanged?: () => Promise<void>;
  onInviteGroup?: (groupId: string, label?: string) => void;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | null>;
}

const collectUniqueMemberKeys = (node: ConferenceGroupNode, out = new Set<string>()): Set<string> => {
  for (const m of node.members || []) out.add(`${m.mcu}:${m.number}`);
  for (const ch of node.children || []) collectUniqueMemberKeys(ch, out);
  return out;
};

const countRecursiveMembers = (node: ConferenceGroupNode): number => collectUniqueMemberKeys(node).size;

const findGroupNode = (nodes: ConferenceGroupNode[], id: string): ConferenceGroupNode | null => {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children?.length) {
      const found = findGroupNode(n.children, id);
      if (found) return found;
    }
  }
  return null;
};

const isSelfOrDescendant = (nodes: ConferenceGroupNode[], ancestorId: string, candidateId: string): boolean => {
  if (ancestorId === candidateId) return true;
  const ancestor = findGroupNode(nodes, ancestorId);
  if (!ancestor?.children?.length) return false;
  return findGroupNode(ancestor.children, candidateId) !== null;
};

const findAncestorNodes = (
  nodes: ConferenceGroupNode[],
  targetId: string,
  trail: ConferenceGroupNode[] = []
): ConferenceGroupNode[] | null => {
  for (const n of nodes) {
    if (n.id === targetId) return trail;
    if (n.children?.length) {
      const found = findAncestorNodes(n.children, targetId, [...trail, n]);
      if (found) return found;
    }
  }
  return null;
};

const collectDescendantMembers = (
  node: ConferenceGroupNode,
  map: Map<string, string>,
  t: TFunction
): void => {
  for (const ch of node.children || []) {
    for (const m of ch.members || []) {
      const num = String(m.number);
      if (!map.has(num)) map.set(num, t('groups.inSubgroupTag', { name: ch.name }));
    }
    collectDescendantMembers(ch, map, t);
  }
};

const collectBranchMemberReasons = (
  groups: ConferenceGroupNode[],
  target: ConferenceGroupNode,
  t: TFunction
): Map<string, string> => {
  const map = new Map<string, string>();
  for (const m of target.members || []) map.set(String(m.number), t('groups.alreadyAddedTag'));
  const ancestors = findAncestorNodes(groups, target.id) || [];
  for (const anc of ancestors) {
    for (const m of anc.members || []) {
      const num = String(m.number);
      if (!map.has(num)) map.set(num, t('groups.inParentTag', { name: anc.name }));
    }
  }
  collectDescendantMembers(target, map, t);
  return map;
};

const GroupsTreePanelComponent: FC<GroupsTreePanelProps> = ({
  mcuId,
  confId,
  conf,
  groups,
  callingIds,
  directory = [],
  onGroupsChanged,
  onInviteGroup,
  run,
}) => {
  const { t } = useTranslation();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [dropGroupId, setDropGroupId] = useState<string | null>(null);
  const [dropRootOver, setDropRootOver] = useState(false);

  // Dialog states
  const [createParent, setCreateParent] = useState<{ open: boolean; parentId: string | null; parentName?: string }>({
    open: false,
    parentId: null,
  });
  const [renameTarget, setRenameTarget] = useState<ConferenceGroupNode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConferenceGroupNode | null>(null);

  // Right-click context menu
  const [ctxMenu, setCtxMenu] = useState<{ node: ConferenceGroupNode; left: number; top: number } | null>(null);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);

  // Add members modal state
  const [addTargetGroup, setAddTargetGroup] = useState<ConferenceGroupNode | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [pickedNumbers, setPickedNumbers] = useState<string[]>([]);
  const [manualNumber, setManualNumber] = useState('');
  const [savingMembers, setSavingMembers] = useState(false);
  const [syncingOrg, setSyncingOrg] = useState(false);

  useEffect(() => {
    if (!ctxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (ctxMenuRef.current && e.target instanceof Node && !ctxMenuRef.current.contains(e.target)) {
        setCtxMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    const onClose = () => setCtxMenu(null);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
    };
  }, [ctxMenu]);

  const dirNameByNum = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of directory) map.set(d.number, d.name || d.number);
    return map;
  }, [directory]);

  const selectedNode = useMemo(
    () => (selectedGroupId ? findGroupNode(groups, selectedGroupId) : null),
    [groups, selectedGroupId]
  );
  const selectedTotalMembers = selectedNode ? countRecursiveMembers(selectedNode) : 0;

  const openAddMembersModal = (node: ConferenceGroupNode) => {
    setAddTargetGroup(node);
    setMemberSearch('');
    setPickedNumbers([]);
    setManualNumber('');
  };

  const openContextMenu = (e: ReactMouseEvent, node: ConferenceGroupNode) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedGroupId(node.id);
    const menuW = 210;
    const menuH = 220;
    const left = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
    const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
    setCtxMenu({ node, left, top });
  };

  const branchMemberReasons = useMemo(() => {
    if (!addTargetGroup) return new Map<string, string>();
    return collectBranchMemberReasons(groups, addTargetGroup, t);
  }, [groups, addTargetGroup, t]);

  const filteredDir = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(
      (d) =>
        String(d.name || '').toLowerCase().includes(q) ||
        String(d.number || '').toLowerCase().includes(q) ||
        String(d.org || '').toLowerCase().includes(q)
    );
  }, [directory, memberSearch]);

  const handleSaveMembers = async () => {
    if (savingMembers || !addTargetGroup || !mcuId) return;
    const extras = manualNumber
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter((x) => Boolean(x) && !branchMemberReasons.has(x));
    const allNums = [...new Set([...pickedNumbers, ...extras])].filter((x) => !branchMemberReasons.has(x));
    if (allNums.length === 0) {
      setAddTargetGroup(null);
      return;
    }
    const targetId = addTargetGroup.id;
    setSavingMembers(true);
    try {
      await run(
        t('groups.addMembersOp', { count: allNums.length }),
        () => opsApi.addGroupMembers(targetId, allNums.map((number) => ({ mcu: mcuId, number })))
      );
      setAddTargetGroup(null);
      setExpandedIds((cur) => ({ ...cur, [targetId]: true }));
      await onGroupsChanged?.();
    } finally {
      setSavingMembers(false);
    }
  };

  const renderNode = (node: ConferenceGroupNode, depth = 0) => {
    const isSel = selectedGroupId === node.id;
    const isOver = dropGroupId === node.id;
    const members = node.members || [];
    const totalCount = countRecursiveMembers(node);
    const isOpen = !!expandedIds[node.id];

    return (
      <div key={node.id}>
        <div
          className="rmx-entry-row"
          draggable={!(callingIds && (node.members || []).some((m) => callingIds.has(m.number)))}
          style={{
            paddingLeft: 6 + depth * 14,
            cursor: 'pointer',
            backgroundColor: isOver
              ? 'var(--surface-hover-drop)'
              : isSel
                ? 'var(--surface-tab-active)'
                : undefined,
            border: isOver ? '1px dashed var(--accent-primary)' : undefined,
          }}
          title={t('groups.rowTitle')}
          onClick={() => {
            setSelectedGroupId(node.id);
            setExpandedIds((cur) => ({ ...cur, [node.id]: !cur[node.id] }));
          }}
          onContextMenu={(e) => openContextMenu(e, node)}
          onDragStart={(e) => {
            e.stopPropagation();
            setDraggingGroupId(node.id);
            setDrag(e, { kind: 'group', id: node.id, label: node.name });
          }}
          onDragEnd={() => {
            setDraggingGroupId(null);
            setDropGroupId(null);
            setDropRootOver(false);
          }}
          onDragOver={(e) => {
            if (!hasDragPayload(e)) return;
            if (draggingGroupId && isSelfOrDescendant(groups, draggingGroupId, node.id)) {
              e.stopPropagation();
              return;
            }
            e.stopPropagation();
            allowDrop(e);
            setDropGroupId(node.id);
          }}
          onDragLeave={(e) => {
            if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
              return;
            }
            setDropGroupId((cur) => (cur === node.id ? null : cur));
          }}
          onDrop={async (e) => {
            e.preventDefault();
            e.stopPropagation();
            setDropGroupId(null);
            setDropRootOver(false);
            setDraggingGroupId(null);
            const d = getDrag(e);
            clearDrag();
            if (!d) return;
            if (d.kind === 'group') {
              if (isSelfOrDescendant(groups, d.id, node.id)) return;
              await run(t('groups.moveIntoGroupOp', { src: d.label || '', dst: node.name }), () =>
                opsApi.updateGroup(d.id, { parentId: node.id })
              );
              setExpandedIds((cur) => ({ ...cur, [node.id]: true }));
              await onGroupsChanged?.();
              return;
            }
            if (d.kind === 'account' && mcuId) {
              const reasons = collectBranchMemberReasons(groups, node, t);
              if (reasons.has(String(d.number))) return;
              await run(t('groups.addSingleOp'), () => opsApi.addGroupMembers(node.id, [{ mcu: mcuId, number: d.number }]));
              setExpandedIds((cur) => ({ ...cur, [node.id]: true }));
              await onGroupsChanged?.();
            } else if (d.kind === 'participant' && mcuId) {
              const reasons = collectBranchMemberReasons(groups, node, t);
              if (reasons.has(String(d.id))) return;
              await run(t('groups.addSingleOp'), () => opsApi.addGroupMembers(node.id, [{ mcu: mcuId, number: d.id }]));
              setExpandedIds((cur) => ({ ...cur, [node.id]: true }));
              await onGroupsChanged?.();
            }
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 }}>
            {isOpen ? (
              <ChevronDown size={11} color="var(--text-muted)" style={{ flexShrink: 0 }} />
            ) : (
              <ChevronRight size={11} color="var(--text-muted)" style={{ flexShrink: 0 }} />
            )}
            <Folder size={12} color="var(--icon-amber)" style={{ flexShrink: 0 }} />
            <span
              style={{ fontSize: 11.5, fontWeight: isSel ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              title={node.name}
            >
              {node.name}
            </span>
            <span className="ops-badge">{totalCount}</span>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <button
              type="button"
              className="ops-icon-btn"
              style={{ width: 22, height: 22 }}
              disabled={!mcuId}
              title={t('groups.addMembersTitle', { name: node.name })}
              onClick={(e) => {
                e.stopPropagation();
                openAddMembersModal(node);
              }}
            >
              <UserPlus size={11} color="var(--icon-emerald)" />
            </button>
            <button
              type="button"
              className="ops-btn ops-btn--xs"
              disabled={!conf?.active || totalCount === 0}
              title={
                totalCount === 0
                  ? t('groups.inviteDisabledNoMembers')
                  : !conf?.active
                    ? t('groups.inviteDisabledInactive')
                    : t('groups.inviteMembersTitle', { count: totalCount, name: node.name })
              }
              onClick={async (e) => {
                e.stopPropagation();
                if (!mcuId || !confId || totalCount === 0) return;
                if (onInviteGroup) {
                  onInviteGroup(node.id, node.name);
                  return;
                }
                await run(t('groups.inviteGroupOp', { name: node.name }), () => opsApi.inviteGroup(node.id, mcuId, confId));
              }}
            >
              <Phone size={10} color="var(--icon-emerald)" /> {callingIds && (node.members || []).some((m) => callingIds.has(m.number)) ? t('groups.callingBtn') : t('groups.inviteBtn')}
            </button>
          </div>
        </div>

        {isOpen && (
          <div style={{ paddingLeft: 16 + depth * 14, display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 2, paddingBottom: 4 }}>
            {members.length === 0 && !(node.children && node.children.length > 0) ? (
              <div style={{ fontSize: 10.5, color: 'var(--text-dim)', padding: '3px 6px', fontStyle: 'italic' }}>
                {t('groups.emptyMembersHint')}
              </div>
            ) : (
              members.map((m) => (
                <div
                  key={`${m.mcu}:${m.number}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '3px 6px',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--surface-sub)',
                    fontSize: 11,
                  }}
                >
                  <div
                    style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={
                      dirNameByNum.has(m.number) && dirNameByNum.get(m.number) !== m.number
                        ? `${dirNameByNum.get(m.number)} (${m.number})`
                        : dirNameByNum.get(m.number) || m.number
                    }
                  >
                    <span style={{ fontWeight: 600 }}>{dirNameByNum.get(m.number) || m.number}</span>
                    {dirNameByNum.has(m.number) && dirNameByNum.get(m.number) !== m.number && (
                      <span className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)', marginLeft: 5 }}>
                        {m.number}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ops-btn ops-btn--xs ops-btn--ghost"
                    style={{ width: 18, height: 18, padding: 0, color: 'var(--text-dim)' }}
                    title={t('groups.removeMemberTitle', { num: m.number })}
                    onClick={async () => {
                      await run(t('groups.removeMemberOp'), () => opsApi.removeGroupMember(node.id, m.mcu, m.number));
                      await onGroupsChanged?.();
                    }}
                  >
                    <X size={10} color="var(--icon-red)" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {(node.children || []).map((ch) => renderNode(ch, depth + 1))}
      </div>
    );
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="rmx-pane-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
          <button
            type="button"
            className="ops-icon-btn"
            style={{ width: 24, height: 24 }}
            title={t('groups.createRootTitle')}
            onClick={() => setCreateParent({ open: true, parentId: null })}
          >
            <Plus size={13} color="var(--icon-emerald)" />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={{ width: 24, height: 24 }}
            disabled={!selectedNode}
            title={selectedNode ? t('groups.createSubInTitle', { name: selectedNode.name }) : t('groups.createSubSelectHint')}
            onClick={() =>
              selectedNode && setCreateParent({ open: true, parentId: selectedNode.id, parentName: selectedNode.name })
            }
          >
            <FolderPlus size={12} color="var(--icon-amber)" />
          </button>
          <button
            type="button"
            className="ops-icon-btn"
            style={{ width: 24, height: 24 }}
            disabled={syncingOrg}
            title={t('groups.syncOrgTitle')}
            onClick={async () => {
              if (syncingOrg) return;
              setSyncingOrg(true);
              try {
                await run(t('groups.syncOrgOp'), () => opsApi.syncOrgGroups());
                await onGroupsChanged?.();
              } finally {
                setSyncingOrg(false);
              }
            }}
          >
            <RefreshCw size={12} color="var(--icon-sky)" className={syncingOrg ? 'ops-spin' : ''} />
          </button>
          <span className="ops-divider-v" />
          <button
            type="button"
            className="ops-icon-btn"
            style={{ width: 24, height: 24 }}
            disabled={!selectedNode || !mcuId}
            title={t('groups.addMembersSelectedTitle')}
            onClick={() => selectedNode && openAddMembersModal(selectedNode)}
          >
            <UserPlus size={12} color="var(--icon-emerald)" />
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--emerald-soft"
            style={{ width: 24, height: 24, padding: 0 }}
            disabled={!selectedGroupId || !conf?.active || selectedTotalMembers === 0}
            title={
              selectedTotalMembers === 0
                ? t('groups.inviteSelectedEmpty')
                : t('groups.inviteSelectedTitle')
            }
            onClick={async () => {
              if (!selectedGroupId || !mcuId || !confId || selectedTotalMembers === 0) return;
              await run(t('groups.inviteAllOp'), () => opsApi.inviteGroup(selectedGroupId, mcuId, confId));
            }}
          >
            <Phone size={12} />
          </button>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--red-soft"
            style={{ width: 24, height: 24, padding: 0 }}
            disabled={!selectedNode}
            title={t('groups.deleteSelectedTitle')}
            onClick={() => selectedNode && setDeleteTarget(selectedNode)}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          outline: dropRootOver ? '1px dashed var(--accent-primary)' : undefined,
          outlineOffset: -3,
        }}
        onDragOver={(e) => {
          if (!hasGroupDragPayload(e)) return;
          allowDrop(e);
          setDropRootOver(true);
        }}
        onDragLeave={(e) => {
          if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
            return;
          }
          setDropRootOver(false);
        }}
        onDrop={async (e) => {
          e.preventDefault();
          setDropRootOver(false);
          const d = getDrag(e);
          clearDrag();
          if (d?.kind === 'group') {
            await run(t('groups.moveToRootOp', { name: d.label || '' }), () => opsApi.updateGroup(d.id, { parentId: null }));
            await onGroupsChanged?.();
          }
        }}
      >
        {groups.length === 0 ? (
          <div style={{ padding: '16px 10px', textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            {t('groups.emptyTreeHint')}
          </div>
        ) : (
          groups.map((g) => renderNode(g, 0))
        )}
      </div>

      {ctxMenu &&
        createPortal(
          <div
            ref={ctxMenuRef}
            className="ops-popover"
            style={{
              position: 'fixed',
              left: ctxMenu.left,
              top: ctxMenu.top,
              width: 210,
              padding: 4,
              zIndex: Z_INDEX.dialog + 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <div
              style={{ padding: '4px 8px 5px', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', marginBottom: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              title={ctxMenu.node.name}
            >
              {ctxMenu.node.name}
            </div>
            <button
              type="button"
              className="ops-menu-item"
              style={ctxItemStyle}
              disabled={!conf?.active || countRecursiveMembers(ctxMenu.node) === 0}
              onClick={async () => {
                const n = ctxMenu.node;
                setCtxMenu(null);
                if (!mcuId || !confId) return;
                await run(t('groups.inviteGroupOp', { name: n.name }), () => opsApi.inviteGroup(n.id, mcuId, confId));
              }}
            >
              <Phone size={12} color="var(--icon-emerald)" /> {t('groups.ctxInviteAll', { count: countRecursiveMembers(ctxMenu.node) })}
            </button>
            <button
              type="button"
              className="ops-menu-item"
              style={ctxItemStyle}
              disabled={!mcuId}
              onClick={() => {
                const n = ctxMenu.node;
                setCtxMenu(null);
                openAddMembersModal(n);
              }}
            >
              <UserPlus size={12} color="var(--icon-emerald)" /> {t('groups.ctxAddMembers')}
            </button>
            <button
              type="button"
              className="ops-menu-item"
              style={ctxItemStyle}
              onClick={() => {
                const n = ctxMenu.node;
                setCtxMenu(null);
                setCreateParent({ open: true, parentId: n.id, parentName: n.name });
              }}
            >
              <FolderPlus size={12} color="var(--icon-amber)" /> {t('groups.ctxCreateSub')}
            </button>
            <button
              type="button"
              className="ops-menu-item"
              style={ctxItemStyle}
              onClick={() => {
                const n = ctxMenu.node;
                setCtxMenu(null);
                setRenameTarget(n);
              }}
            >
              <Pencil size={12} color="var(--icon-amber)" /> {t('groups.ctxRename')}
            </button>
            {ctxMenu.node.parentId && (
              <button
                type="button"
                className="ops-menu-item"
                style={ctxItemStyle}
                onClick={async () => {
                  const n = ctxMenu.node;
                  setCtxMenu(null);
                  await run(t('groups.moveToRootOp', { name: n.name }), () => opsApi.updateGroup(n.id, { parentId: null }));
                  await onGroupsChanged?.();
                }}
              >
                <CornerLeftUp size={12} color="var(--icon-indigo)" /> {t('groups.moveToRootBtn')}
              </button>
            )}
            <div style={{ height: 1, backgroundColor: 'var(--border-subtle)', margin: '3px 0' }} />
            <button
              type="button"
              className="ops-menu-item"
              style={{ ...ctxItemStyle, color: 'var(--badge-red-text)' }}
              onClick={() => {
                const n = ctxMenu.node;
                setCtxMenu(null);
                setDeleteTarget(n);
              }}
            >
              <Trash2 size={12} color="var(--icon-red)" /> {t('groups.ctxDelete')}
            </button>
          </div>,
          document.body
        )}

      {addTargetGroup && (
        <RmxModal
          title={
            <>
              <UserPlus size={14} color="var(--icon-emerald)" />
              {t('groups.addMembersModalTitle', { name: addTargetGroup.name })}
            </>
          }
          ariaLabel={t('groups.addMembersTitle', { name: addTargetGroup.name })}
          width={440}
          maxHeight="80vh"
          onClose={() => setAddTargetGroup(null)}
          bodyStyle={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
          footer={
            <>
              <button type="button" className="ops-btn ops-btn--sm" disabled={savingMembers} onClick={() => setAddTargetGroup(null)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--primary"
                disabled={savingMembers || (pickedNumbers.length === 0 && !manualNumber.trim())}
                onClick={() => void handleSaveMembers()}
              >
                <Plus size={12} /> {savingMembers ? t('common.saving') : t('groups.addToGroupBtn')}
              </button>
            </>
          }
        >
          <div className="ops-search-box" style={{ height: 30 }}>
            <Search size={12} color="var(--icon-sky)" />
            <input
              className="ops-bare-input"
              style={{ fontSize: 12 }}
              placeholder={t('groups.searchDirPlaceholder')}
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
            />
            {memberSearch && (
              <button type="button" className="ops-search-clear" onClick={() => setMemberSearch('')}>
                <X size={11} />
              </button>
            )}
          </div>

          <div style={{ flex: 1, minHeight: 140, maxHeight: 260, overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {filteredDir.length === 0 ? (
              <div style={{ padding: 16, textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
                {t('groups.noMatchingDir')}
              </div>
            ) : (
              filteredDir.map((d) => {
                const reason = branchMemberReasons.get(d.number);
                const already = Boolean(reason);
                const checked = already || pickedNumbers.includes(d.number);
                return (
                  <label
                    key={d.number}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-sm)',
                      cursor: already ? 'default' : 'pointer',
                      opacity: already ? 0.6 : 1,
                      backgroundColor: checked && !already ? 'var(--surface-tab-active)' : 'transparent',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={already}
                      onChange={() =>
                        setPickedNumbers((cur) =>
                          cur.includes(d.number) ? cur.filter((x) => x !== d.number) : [...cur, d.number]
                        )
                      }
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        title={d.name || d.number}
                      >
                        {d.name || d.number}
                      </div>
                      <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>
                        {d.number}{d.org ? ` · ${d.org}` : ''}
                      </div>
                    </div>
                    {reason && <span className="ops-badge">{reason}</span>}
                  </label>
                );
              })
            )}
          </div>

          <input
            className="ops-input ops-input--sm"
            style={{ width: '100%', height: 32 }}
            placeholder={t('groups.manualNumberPlaceholder')}
            value={manualNumber}
            onChange={(e) => setManualNumber(e.target.value)}
          />
        </RmxModal>
      )}

      {createParent.open && (
        <PromptDialog
          title={
            createParent.parentName
              ? t('groups.createSubPromptTitle', { name: createParent.parentName })
              : t('groups.createGroupPromptTitle')
          }
          label={t('groups.groupNameLabel')}
          placeholder={t('groups.groupNamePlaceholder')}
          onCancel={() => setCreateParent({ open: false, parentId: null })}
          onSubmit={async (name) => {
            const parentId = createParent.parentId;
            setCreateParent({ open: false, parentId: null });
            await run(parentId ? t('groups.createSubOp') : t('groups.createGroupOp'), () => opsApi.createGroup(name, parentId));
            if (parentId) setExpandedIds((cur) => ({ ...cur, [parentId]: true }));
            await onGroupsChanged?.();
          }}
        />
      )}

      {renameTarget && (
        <PromptDialog
          title={t('groups.renamePromptTitle', { name: renameTarget.name })}
          label={t('groups.renameLabel')}
          initialValue={renameTarget.name}
          submitLabel={t('groups.renameSaveBtn')}
          onCancel={() => setRenameTarget(null)}
          onSubmit={async (name) => {
            const id = renameTarget.id;
            setRenameTarget(null);
            await run(t('groups.renameOp'), () => opsApi.updateGroup(id, { name }));
            await onGroupsChanged?.();
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={t('groups.deleteModalTitle')}
          message={
            (deleteTarget.children?.length || 0) > 0
              ? t('groups.deleteWithSubsMsg', { name: deleteTarget.name, count: deleteTarget.children?.length || 0 })
              : t('groups.deleteSimpleMsg', { name: deleteTarget.name })
          }
          confirmLabel={t('groups.deleteConfirmBtn')}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            const id = deleteTarget.id;
            setDeleteTarget(null);
            await run(t('groups.deleteOp'), () => opsApi.deleteGroup(id));
            if (selectedGroupId === id) setSelectedGroupId(null);
            await onGroupsChanged?.();
          }}
        />
      )}
    </div>
  );
};

const ctxItemStyle = {
  width: '100%',
  padding: '6px 9px',
  border: 'none',
  borderRadius: 'var(--radius-sm)',
  background: 'transparent',
  color: 'var(--text-primary)',
  fontSize: 12,
  fontWeight: 500,
  textAlign: 'left' as const,
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  cursor: 'pointer',
};

export const GroupsTreePanel = memo(GroupsTreePanelComponent);
