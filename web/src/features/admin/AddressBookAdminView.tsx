import { useDeferredValue, useEffect, useMemo, useRef, useState, type FC, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  BookUser,
  ChevronDown,
  ChevronRight,
  Clock,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildAddressBookEntryMenuItems, buildAddressBookGroupMenuItems } from '@/components/context-menu/contextMenuActions';
import { useListVirtualizer } from '@/hooks';
import { useViewportTier } from '@/hooks/useViewportTier';
import { opsApi } from '@/services';
import {
  useAddressbookQuery,
  useDeleteAddressEntryMutation,
  useDeleteAddressGroupMutation,
  useDeleteMcuAccountGroupMutation,
  useDeleteMcuAccountsMutation,
  useDeleteMcuAddressBookContactMutation,
  useMcuAccountGroupsQuery,
  useMcuAccountsQuery,
  useMcuAddressBookQuery,
  useSaveAddressEntryMutation,
  useSaveAddressGroupMutation,
  useSaveMcuAccountGroupMutation,
  useSaveMcuAccountMutation,
  useSaveMcuAddressBookContactMutation,
} from '@/queries';
import type {
  AddressEntry,
  AddressGroup,
  CdrRecord,
  SharedAddressbook,
  VinteoAccountGroupItem,
  VinteoAccountItem,
  VinteoAddressBookItem,
} from '@/types/vinteo';
import { buildAddressBookTree, flattenAddressTree, getInvalidParentIds, type AddressTreeNode } from '@/utils/addressTree';
import { getErrorMessage } from '@/utils/formatters';
import {
  clearPhoneHistory,
  formatPhoneCallTime,
  loadPhoneHistory,
  mergeCdrIntoHistory,
  removePhoneCall,
  subscribePhoneHistory,
} from '@/utils/phoneHistory';

export interface AddressBookAdminViewProps {
  mcuId?: string;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  onRefreshData: () => void;
}

type SubTab = 'mcu-accounts' | 'mcu-groups' | 'mcu-addressbook' | 'console-shared';
const RECENT_CALLS_NODE_ID = '__recent__';

function formatProtocolLabel(raw?: string | null): string {
  const v = String(raw || 'SIP').trim().toUpperCase();
  if (v === 'WS' || v === 'WEBRTC') return 'WebRTC';
  if (v === 'H323' || v === 'H.323') return 'H.323';
  return v || 'SIP';
}

function normalizeFormProtocol(raw?: string | null): 'sip' | 'h323' | 'ws' {
  const v = String(raw || 'sip').trim().toLowerCase();
  if (v === 'ws' || v === 'webrtc') return 'ws';
  if (v === 'h323' || v === 'h.323') return 'h323';
  return 'sip';
}

export const AddressBookAdminView: FC<AddressBookAdminViewProps> = ({
  mcuId = '',
  say,
  onRefreshData,
}) => {
  const { t, i18n } = useTranslation();
  const { isNarrowViewport } = useViewportTier();
  const [subTab, setSubTab] = useState<SubTab>(mcuId ? 'mcu-accounts' : 'console-shared');
  const [actionError, setActionError] = useState<string | null>(null);

  // --- MCU Native Accounts ---
  const {
    data: accounts = [],
    isLoading: accLoading,
    error: accQueryError,
  } = useMcuAccountsQuery(mcuId, subTab === 'mcu-accounts' && !!mcuId);
  const saveAccMut = useSaveMcuAccountMutation(mcuId);
  const deleteAccsMut = useDeleteMcuAccountsMutation(mcuId);
  const [accQuery, setAccQuery] = useState('');
  const deferredAccQuery = useDeferredValue(accQuery);
  const [accSelectedRaw, setAccSelected] = useState<Set<string>>(new Set());
  const [accEditNum, setAccEditNum] = useState<string | null>(null);
  const [accForm, setAccForm] = useState({ number: '', description: '', type: 'sip', email: '', bandwidth: 2048 });
  const accSaving = saveAccMut.isPending;
  const [deleteAccTargets, setDeleteAccTargets] = useState<string[] | null>(null);
  const headCheckRef = useRef<HTMLInputElement | null>(null);

  // --- MCU Account Groups ---
  const {
    data: accGroups = [],
    isLoading: grpLoading,
    error: grpQueryError,
  } = useMcuAccountGroupsQuery(mcuId, subTab === 'mcu-groups' && !!mcuId);
  const saveGrpMut = useSaveMcuAccountGroupMutation(mcuId);
  const deleteGrpMut = useDeleteMcuAccountGroupMutation(mcuId);
  const [grpQuery, setGrpQuery] = useState('');
  const deferredGrpQuery = useDeferredValue(grpQuery);
  const grpSaving = saveGrpMut.isPending;
  const [grpEditId, setGrpEditId] = useState<string | null>(null);
  const [grpForm, setGrpForm] = useState({ name: '', description: '', accounts: '' });
  const [deleteGrpTarget, setDeleteGrpTarget] = useState<VinteoAccountGroupItem | null>(null);

  // --- MCU Address Book ---
  const {
    data: mcuAb = [],
    isLoading: mcuAbLoading,
    error: mcuAbQueryError,
  } = useMcuAddressBookQuery(mcuId, subTab === 'mcu-addressbook' && !!mcuId);
  const saveMcuAbMut = useSaveMcuAddressBookContactMutation(mcuId);
  const deleteMcuAbMut = useDeleteMcuAddressBookContactMutation(mcuId);
  const [mcuAbQuery, setMcuAbQuery] = useState('');
  const deferredMcuAbQuery = useDeferredValue(mcuAbQuery);
  const mcuAbSaving = saveMcuAbMut.isPending;
  const [mcuAbEditId, setMcuAbEditId] = useState<string | null>(null);
  const [mcuAbForm, setMcuAbForm] = useState({ name: '', number: '', protocol: 'SIP', description: '', group: '' });
  const [deleteMcuAbTarget, setDeleteMcuAbTarget] = useState<VinteoAddressBookItem | null>(null);

  // --- Console Shared Addressbook ---
  const {
    data: abData,
    isLoading: sharedLoading,
    error: sharedQueryError,
  } = useAddressbookQuery(subTab === 'console-shared');
  const ab: SharedAddressbook = useMemo(() => abData ?? { groups: [], entries: [] }, [abData]);
  const saveSharedGroupMut = useSaveAddressGroupMutation();
  const deleteSharedGroupMut = useDeleteAddressGroupMutation();
  const saveSharedEntryMut = useSaveAddressEntryMutation();
  const deleteSharedEntryMut = useDeleteAddressEntryMutation();
  const [sharedQuery, setSharedQuery] = useState('');
  const deferredSharedQuery = useDeferredValue(sharedQuery);
  const [groupName, setGroupName] = useState('');
  const [groupParentId, setGroupParentId] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [entry, setEntry] = useState({ name: '', address: '', protocol: 'SIP' as 'SIP' | 'H323', groupId: '' });
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const savingGroup = saveSharedGroupMut.isPending;
  const savingEntry = saveSharedEntryMut.isPending;
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);
  const [deleteSharedGroupTarget, setDeleteSharedGroupTarget] = useState<AddressGroup | null>(null);
  const [deleteSharedEntryTarget, setDeleteSharedEntryTarget] = useState<AddressEntry | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [cdrRecords, setCdrRecords] = useState<CdrRecord[]>([]);
  const [loadingCdr, setLoadingCdr] = useState(false);
  const [confirmClearRecent, setConfirmClearRecent] = useState(false);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const error =
    actionError ||
    (subTab === 'mcu-accounts' && accQueryError
      ? `${t('admin.addressbook.loadAccountsError')}: ${getErrorMessage(accQueryError)}`
      : null) ||
    (subTab === 'mcu-groups' && grpQueryError
      ? `${t('admin.addressbook.loadGroupsError')}: ${getErrorMessage(grpQueryError)}`
      : null) ||
    (subTab === 'mcu-addressbook' && mcuAbQueryError
      ? `${t('admin.addressbook.loadContactsError')}: ${getErrorMessage(mcuAbQueryError)}`
      : null) ||
    (subTab === 'console-shared' && sharedQueryError
      ? getErrorMessage(sharedQueryError, t('admin.addressbook.loadSharedError'))
      : null);

  const validAccNumbers = useMemo(() => new Set(accounts.map((a) => a.number)), [accounts]);
  const accSelected = useMemo(() => {
    if (accSelectedRaw.size === 0) return accSelectedRaw;
    const pruned = new Set(Array.from(accSelectedRaw).filter((n) => validAccNumbers.has(n)));
    return pruned.size === accSelectedRaw.size ? accSelectedRaw : pruned;
  }, [accSelectedRaw, validAccNumbers]);

  const filteredAccounts = useMemo(() => {
    const q = deferredAccQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) =>
      `${a.number} ${a.description || ''} ${a.name || ''} ${formatProtocolLabel(a.type)} ${a.email || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [accounts, deferredAccQuery]);

  const filteredGroups = useMemo(() => {
    const q = deferredGrpQuery.trim().toLowerCase();
    if (!q) return accGroups;
    return accGroups.filter((g) =>
      `${g.name} ${g.description || ''} ${(g.accounts || []).join(' ')}`.toLowerCase().includes(q)
    );
  }, [accGroups, deferredGrpQuery]);

  const filteredMcuAb = useMemo(() => {
    const q = deferredMcuAbQuery.trim().toLowerCase();
    if (!q) return mcuAb;
    return mcuAb.filter((c) =>
      `${c.name} ${c.number} ${c.protocol || ''} ${c.group || ''} ${c.description || ''}`.toLowerCase().includes(q)
    );
  }, [mcuAb, deferredMcuAbQuery]);

  // --- Select-All state for MCU Accounts ---
  const filteredAccountNums = useMemo(() => filteredAccounts.map((a) => a.number), [filteredAccounts]);
  const selectedFilteredCount = useMemo(
    () => filteredAccountNums.reduce((cnt, num) => cnt + (accSelected.has(num) ? 1 : 0), 0),
    [filteredAccountNums, accSelected]
  );
  const allAccChecked = filteredAccountNums.length > 0 && selectedFilteredCount === filteredAccountNums.length;
  const someAccChecked = selectedFilteredCount > 0 && selectedFilteredCount < filteredAccountNums.length;

  useEffect(() => {
    if (headCheckRef.current) {
      headCheckRef.current.indeterminate = someAccChecked;
    }
  }, [someAccChecked]);

  const toggleAllAccounts = () => {
    setAccSelected((prev) => {
      const next = new Set(prev);
      if (allAccChecked) {
        for (const num of filteredAccountNums) next.delete(num);
      } else {
        for (const num of filteredAccountNums) next.add(num);
      }
      return next;
    });
  };

  // --- MCU Accounts Handlers ---
  const saveMcuAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || accSaving || !accForm.number.trim()) return;
    setActionError(null);
    try {
      const body: Partial<VinteoAccountItem> = {
        number: accForm.number.trim(),
        description: accForm.description.trim() || accForm.number.trim(),
        name: accForm.description.trim() || accForm.number.trim(),
        type: accForm.type,
        email: accForm.email.trim() || undefined,
        bandwidth: Number(accForm.bandwidth) || 2048,
      };
      await saveAccMut.mutateAsync({ editNumber: accEditNum, body });
      if (accEditNum) {
        say?.(t('admin.addressbook.accUpdated', { number: accEditNum }));
      } else {
        say?.(t('admin.addressbook.accCreated', { number: body.number }));
      }
      setAccEditNum(null);
      setAccForm({ number: '', description: '', type: 'sip', email: '', bandwidth: 2048 });
      onRefreshData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const bulkDeleteAccounts = async (numbers: string[]) => {
    if (!mcuId || numbers.length === 0) return;
    setActionError(null);
    try {
      await deleteAccsMut.mutateAsync(numbers);
      setAccSelected((prev) => {
        const next = new Set(prev);
        for (const n of numbers) next.delete(n);
        return next;
      });
      if (accEditNum && numbers.includes(accEditNum)) {
        setAccEditNum(null);
        setAccForm({ number: '', description: '', type: 'sip', email: '', bandwidth: 2048 });
      }
      say?.(t('admin.addressbook.accBulkDeleted', { count: numbers.length }));
      onRefreshData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  // --- MCU Account Groups Handlers ---
  const saveMcuGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || grpSaving || !grpForm.name.trim()) return;
    setActionError(null);
    try {
      const uniqueAccounts = Array.from(
        new Set(
          grpForm.accounts
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      const payload: Partial<VinteoAccountGroupItem> = {
        name: grpForm.name.trim(),
        description: grpForm.description.trim() || undefined,
        accounts: uniqueAccounts,
      };
      await saveGrpMut.mutateAsync({ editId: grpEditId, body: payload });
      say?.(grpEditId ? t('admin.addressbook.grpUpdated', { name: payload.name }) : t('admin.addressbook.grpCreated', { name: payload.name }));
      setGrpEditId(null);
      setGrpForm({ name: '', description: '', accounts: '' });
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  // --- MCU Address Book Handlers ---
  const saveMcuContact = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || mcuAbSaving || !mcuAbForm.name.trim() || !mcuAbForm.number.trim()) return;
    setActionError(null);
    try {
      const payload: Partial<VinteoAddressBookItem> = {
        name: mcuAbForm.name.trim(),
        number: mcuAbForm.number.trim(),
        protocol: mcuAbForm.protocol,
        description: mcuAbForm.description.trim() || undefined,
        group: mcuAbForm.group.trim() || undefined,
      };
      await saveMcuAbMut.mutateAsync({ editId: mcuAbEditId, body: payload });
      say?.(mcuAbEditId ? t('admin.addressbook.ctUpdated', { name: payload.name }) : t('admin.addressbook.ctCreated', { name: payload.name }));
      setMcuAbEditId(null);
      setMcuAbForm({ name: '', number: '', protocol: 'SIP', description: '', group: '' });
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  // --- Console Shared Addressbook Memos & Handlers ---
  const tree = useMemo(() => buildAddressBookTree(ab.groups, ab.entries), [ab]);
  const flatNodes = useMemo(() => flattenAddressTree(tree.roots), [tree.roots]);
  const groupNameMap = useMemo(() => new Map(ab.groups.map((g) => [g.id, g.name])), [ab.groups]);
  const invalidParentSet = useMemo(
    () => (editingGroupId ? getInvalidParentIds(ab.groups, editingGroupId) : new Set<string>()),
    [ab.groups, editingGroupId]
  );

  const visibleEntries = useMemo(() => {
    const base =
      !selectedGroupId || selectedGroupId === RECENT_CALLS_NODE_ID
        ? ab.entries
        : flatNodes.find((n) => n.group.id === selectedGroupId)?.allEntries ||
          ab.entries.filter((e) => e.groupId === selectedGroupId);
    const q = deferredSharedQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((item) => {
      const grp = item.groupId ? groupNameMap.get(item.groupId) || '' : '';
      return `${item.name} ${item.address} ${item.protocol} ${grp}`.toLowerCase().includes(q);
    });
  }, [ab.entries, flatNodes, selectedGroupId, deferredSharedQuery, groupNameMap]);

  useEffect(() => {
    if (!mcuId) return;
    return subscribePhoneHistory(mcuId, () => {
      setHistoryVersion((v) => v + 1);
    });
  }, [mcuId]);

  useEffect(() => {
    if (subTab !== 'console-shared' || !mcuId) return;
    let cancelled = false;
    void opsApi
      .cdr(mcuId, { limit: '40' })
      .then((res) => {
        if (cancelled) return;
        const items = Array.isArray(res) ? res : res?.data || res?.items || [];
        setCdrRecords(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setCdrRecords([]);
      });
    return () => {
      cancelled = true;
    };
  }, [subTab, mcuId]);

  const localRecentHistory = useMemo(() => {
    void historyVersion;
    return mcuId ? loadPhoneHistory(mcuId) : [];
  }, [mcuId, historyVersion]);

  const localRecentIdSet = useMemo(
    () => new Set(localRecentHistory.map((h) => h.id)),
    [localRecentHistory]
  );

  const mergedRecentCalls = useMemo(
    () => mergeCdrIntoHistory(localRecentHistory, cdrRecords),
    [localRecentHistory, cdrRecords]
  );

  const filteredRecentCalls = useMemo(() => {
    const q = deferredSharedQuery.trim().toLowerCase();
    if (!q) return mergedRecentCalls;
    return mergedRecentCalls.filter((item) =>
      `${item.name} ${item.target} ${item.protocol}`.toLowerCase().includes(q)
    );
  }, [mergedRecentCalls, deferredSharedQuery]);

  const refreshRecentCdr = async () => {
    if (!mcuId || loadingCdr) return;
    setLoadingCdr(true);
    try {
      const res = await opsApi.cdr(mcuId, { limit: '40' });
      const items = Array.isArray(res) ? res : res?.data || res?.items || [];
      setCdrRecords(Array.isArray(items) ? items : []);
    } catch {
      // keep existing local history if CDR endpoint is unavailable
    } finally {
      setLoadingCdr(false);
    }
  };

  // --- Window Virtualizers (matching ParticipantGroupPanel pattern) ---
  const {
    containerRef: accTableRef,
    isVirtualized: accIsVirtualized,
    handleScroll: accHandleScroll,
    visibleItems: accVisibleItems,
    topSpacerHeight: accTopSpacerHeight,
    bottomSpacerHeight: accBottomSpacerHeight,
    rowHeight: accRowHeight,
  } = useListVirtualizer(filteredAccounts, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `acc:${mcuId}:${deferredAccQuery}`,
  });

  const {
    containerRef: grpTableRef,
    isVirtualized: grpIsVirtualized,
    handleScroll: grpHandleScroll,
    visibleItems: grpVisibleItems,
    topSpacerHeight: grpTopSpacerHeight,
    bottomSpacerHeight: grpBottomSpacerHeight,
    rowHeight: grpRowHeight,
  } = useListVirtualizer(filteredGroups, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `grp:${mcuId}:${deferredGrpQuery}`,
  });

  const {
    containerRef: mcuAbTableRef,
    isVirtualized: mcuAbIsVirtualized,
    handleScroll: mcuAbHandleScroll,
    visibleItems: mcuAbVisibleItems,
    topSpacerHeight: mcuAbTopSpacerHeight,
    bottomSpacerHeight: mcuAbBottomSpacerHeight,
    rowHeight: mcuAbRowHeight,
  } = useListVirtualizer(filteredMcuAb, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `mcuab:${mcuId}:${deferredMcuAbQuery}`,
  });

  const {
    containerRef: sharedTableRef,
    isVirtualized: sharedIsVirtualized,
    handleScroll: sharedHandleScroll,
    visibleItems: sharedVisibleItems,
    topSpacerHeight: sharedTopSpacerHeight,
    bottomSpacerHeight: sharedBottomSpacerHeight,
    rowHeight: sharedRowHeight,
  } = useListVirtualizer(visibleEntries, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `shared:${selectedGroupId || 'all'}:${deferredSharedQuery}`,
  });

  const {
    containerRef: recentTableRef,
    isVirtualized: recentIsVirtualized,
    handleScroll: recentHandleScroll,
    visibleItems: recentVisibleItems,
    topSpacerHeight: recentTopSpacerHeight,
    bottomSpacerHeight: recentBottomSpacerHeight,
    rowHeight: recentRowHeight,
  } = useListVirtualizer(filteredRecentCalls, {
    rowHeight: 44,
    threshold: 30,
    resetKey: `recent:${mcuId}:${deferredSharedQuery}`,
  });

  const handleSaveGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (savingGroup || !groupName.trim()) return;
    setActionError(null);
    try {
      await saveSharedGroupMut.mutateAsync({
        ...(editingGroupId ? { id: editingGroupId } : {}),
        name: groupName.trim(),
        parentId: groupParentId || null,
      });
      setGroupName('');
      setGroupParentId('');
      setEditingGroupId(null);
      onRefreshData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleDeleteGroup = async (g: AddressGroup) => {
    setActionError(null);
    try {
      await deleteSharedGroupMut.mutateAsync(g.id);
      if (selectedGroupId === g.id) setSelectedGroupId(null);
      if (entry.groupId === g.id) setEntry((cur) => ({ ...cur, groupId: '' }));
      onRefreshData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleSaveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (savingEntry || !entry.name.trim() || !entry.address.trim()) return;
    setActionError(null);
    try {
      await saveSharedEntryMut.mutateAsync(
        editingEntryId
          ? { id: editingEntryId, ...entry, groupId: entry.groupId || null }
          : { ...entry, groupId: entry.groupId || null }
      );
      setEntry({
        name: '',
        address: '',
        protocol: 'SIP',
        groupId: selectedGroupId && selectedGroupId !== RECENT_CALLS_NODE_ID ? selectedGroupId : '',
      });
      setEditingEntryId(null);
      onRefreshData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleDeleteEntry = async (item: AddressEntry) => {
    if (deletingEntryId) return;
    setDeletingEntryId(item.id);
    setActionError(null);
    try {
      await deleteSharedEntryMut.mutateAsync(item.id);
      if (editingEntryId === item.id) {
        setEditingEntryId(null);
        setEntry({
          name: '',
          address: '',
          protocol: 'SIP',
          groupId: selectedGroupId && selectedGroupId !== RECENT_CALLS_NODE_ID ? selectedGroupId : '',
        });
      }
      onRefreshData();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setDeletingEntryId(null);
    }
  };

  const renderHierarchyNode = (node: AddressTreeNode) => {
    const isCollapsed = !!collapsed[node.group.id];
    const isSel = selectedGroupId === node.group.id;
    return (
      <div key={node.group.id}>
        <div
          className={`rmx-tree-header${isSel ? ' rmx-row--selected' : ''}`}
          style={{ paddingLeft: 6 + node.depth * 14, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}
          onClick={() => {
            setSelectedGroupId(isSel ? null : node.group.id);
            if (!isSel) setEntry((cur) => ({ ...cur, groupId: node.group.id }));
          }}
          onContextMenu={(e) =>
            openMenu(
              e,
              buildAddressBookGroupMenuItems(node.group, false, node.allEntries.length, {
                onDialGroup: () => {},
                onNewSubgroup: () => {
                  setEditingGroupId(null);
                  setGroupParentId(node.group.id);
                  setGroupName('');
                },
                onRename: () => {
                  setEditingGroupId(node.group.id);
                  setGroupName(node.group.name);
                  setGroupParentId(node.group.parentId || '');
                },
                onMove: () => {
                  setEditingGroupId(node.group.id);
                  setGroupName(node.group.name);
                  setGroupParentId(node.group.parentId || '');
                },
                onDelete: () => setDeleteSharedGroupTarget(node.group),
              })
            )
          }
        >
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--ghost"
            style={{ width: 16, height: 16, padding: 0 }}
            aria-label={isCollapsed ? t('admin.addressbook.sharedExpandAria', { name: node.group.name }) : t('admin.addressbook.sharedCollapseAria', { name: node.group.name })}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed((c) => ({ ...c, [node.group.id]: !c[node.group.id] }));
            }}
          >
            {node.children.length > 0 ? (isCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />) : <span style={{ width: 11 }} />}
          </button>
          {isCollapsed ? (
            <Folder size={12} color="var(--icon-amber)" />
          ) : (
            <FolderOpen size={12} color="var(--icon-amber)" />
          )}
          <span
            style={{ flex: 1, fontSize: 11.5, fontWeight: isSel ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            title={node.group.name}
          >
            {node.group.name}
          </span>
          <span className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)' }}>{node.allEntries.length}</span>
        </div>
        {!isCollapsed && node.children.map(renderHierarchyNode)}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div className="ops-workbench-tabs" style={{ flexShrink: 0 }}>
        {mcuId && (
          <>
            <button
              type="button"
              className={`ops-workbench-tab${subTab === 'mcu-accounts' ? ' ops-workbench-tab--active' : ''}`}
              onClick={() => setSubTab('mcu-accounts')}
            >
              <Server size={12} color="var(--icon-sky)" /> {t('admin.addressbook.subMcuAccounts', { count: accounts.length })}
            </button>
            <button
              type="button"
              className={`ops-workbench-tab${subTab === 'mcu-groups' ? ' ops-workbench-tab--active' : ''}`}
              onClick={() => setSubTab('mcu-groups')}
            >
              <Users size={12} color="var(--icon-amber)" /> {t('admin.addressbook.subMcuGroups', { count: accGroups.length })}
            </button>
            <button
              type="button"
              className={`ops-workbench-tab${subTab === 'mcu-addressbook' ? ' ops-workbench-tab--active' : ''}`}
              onClick={() => setSubTab('mcu-addressbook')}
            >
              <BookOpen size={12} color="var(--icon-teal)" /> {t('admin.addressbook.subMcuContacts', { count: mcuAb.length })}
            </button>
          </>
        )}
        <button
          type="button"
          className={`ops-workbench-tab${subTab === 'console-shared' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setSubTab('console-shared')}
        >
          <BookUser size={12} color="var(--icon-teal)" /> {t('admin.addressbook.subConsoleShared', { count: ab.entries.length })}
        </button>
      </div>

      {error && <div className="ops-error-box" style={{ flexShrink: 0 }}>{error}</div>}

      {/* SUB-TAB 1: MCU NATIVE ACCOUNTS */}
      {subTab === 'mcu-accounts' && mcuId && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', flexShrink: 0 }}
            onSubmit={(e) => void saveMcuAccount(e)}
          >
            <input
              className="ops-input ops-input--sm"
              style={{ width: 120 }}
              placeholder={t('admin.addressbook.accNumberPlaceholder')}
              value={accForm.number}
              disabled={!!accEditNum}
              onChange={(e) => setAccForm((f) => ({ ...f, number: e.target.value }))}
              required
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 160 }}
              placeholder={t('admin.addressbook.accNamePlaceholder')}
              value={accForm.description}
              onChange={(e) => setAccForm((f) => ({ ...f, description: e.target.value }))}
            />
            <select
              className="ops-select ops-select--sm"
              aria-label={t('admin.addressbook.accProtoAria')}
              value={accForm.type}
              onChange={(e) => setAccForm((f) => ({ ...f, type: e.target.value }))}
            >
              <option value="sip">SIP</option>
              <option value="h323">H.323</option>
              <option value="ws">WebRTC</option>
            </select>
            <input
              className="ops-input ops-input--sm"
              style={{ width: 170 }}
              placeholder={t('admin.addressbook.accEmailPlaceholder')}
              value={accForm.email}
              onChange={(e) => setAccForm((f) => ({ ...f, email: e.target.value }))}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={accSaving}>
              {accSaving ? <Loader2 size={12} className="ops-spin" /> : accEditNum ? <Save size={12} /> : <Plus size={12} />}{' '}
              {accEditNum ? t('admin.addressbook.accSaveShortBtn') : t('admin.addressbook.accAddBtn')}
            </button>
            {accEditNum && (
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--ghost"
                onClick={() => {
                  setAccEditNum(null);
                  setAccForm({ number: '', description: '', type: 'sip', email: '', bandwidth: 2048 });
                }}
              >
                <X size={12} /> {t('common.cancel')}
              </button>
            )}
          </form>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="ops-search-box" style={{ width: 270 }}>
                <Search size={12} color="var(--icon-sky)" />
                <input
                  className="ops-bare-input"
                  placeholder={t('admin.addressbook.accSearchPlaceholder', { count: accounts.length })}
                  value={accQuery}
                  onChange={(e) => setAccQuery(e.target.value)}
                />
              </div>
              {accQuery.trim() && (
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t('admin.addressbook.accShowingCount', { shown: filteredAccounts.length, total: accounts.length })}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {accSelected.size > 0 && (
                <>
                  <button
                    type="button"
                    className="ops-btn ops-btn--sm"
                    onClick={() => setAccSelected(new Set())}
                  >
                    {t('common.clearSelection')}
                  </button>
                  <button
                    type="button"
                    className="ops-btn ops-btn--sm ops-btn--danger"
                    onClick={() => setDeleteAccTargets(Array.from(accSelected))}
                  >
                    <Trash2 size={12} /> {t('admin.addressbook.accBulkDelete', { count: accSelected.size })}
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            ref={accTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={accIsVirtualized ? accHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th style={{ width: 36, textAlign: 'center' }}>
                    <input
                      ref={headCheckRef}
                      type="checkbox"
                      aria-label={t('admin.addressbook.accSelectAllAria')}
                      checked={allAccChecked}
                      disabled={filteredAccounts.length === 0}
                      onChange={toggleAllAccounts}
                    />
                  </th>
                  <th>{t('admin.addressbook.accColNumber')}</th>
                  <th>{t('admin.addressbook.accColName')}</th>
                  <th>{t('admin.addressbook.accColProtocol')}</th>
                  <th>{t('admin.addressbook.accColStatus')}</th>
                  <th style={{ width: 96, textAlign: 'right' }}>{t('admin.addressbook.accColActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {accLoading
                        ? t('admin.addressbook.accLoading')
                        : accounts.length === 0
                          ? t('admin.addressbook.accEmpty')
                          : t('admin.addressbook.accEmptyFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={accTopSpacerHeight} colSpan={6} rowHeight={accRowHeight} />
                    {accVisibleItems.map((a) => {
                      const checked = accSelected.has(a.number);
                      return (
                        <tr key={a.number} className={checked ? 'rmx-row--selected' : undefined}>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              aria-label={t('admin.addressbook.accSelectOneAria', { number: a.number })}
                              checked={checked}
                              onChange={() =>
                                setAccSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(a.number)) next.delete(a.number);
                                  else next.add(a.number);
                                  return next;
                                })
                              }
                            />
                          </td>
                          <td className="ops-mono" style={{ fontWeight: 700 }}>{a.number}</td>
                          <td>{a.description || a.name || '—'}</td>
                          <td className="ops-mono">{formatProtocolLabel(a.type)}</td>
                          <td>
                            <span className={`ops-badge ${a.online ? 'ops-badge--emerald' : ''}`}>
                              {a.online ? t('common.online') : t('common.offline')}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                title={t('admin.addressbook.accEditAria', { number: a.number })}
                                aria-label={t('admin.addressbook.accEditAria', { number: a.number })}
                                onClick={() => {
                                  setAccEditNum(a.number);
                                  setAccForm({
                                    number: a.number,
                                    description: a.description || a.name || '',
                                    type: normalizeFormProtocol(a.type),
                                    email: a.email || '',
                                    bandwidth: a.bandwidth || 2048,
                                  });
                                }}
                              >
                                <Pencil size={11} color="var(--icon-amber)" />
                              </button>
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                title={t('admin.addressbook.accDeleteAria', { number: a.number })}
                                aria-label={t('admin.addressbook.accDeleteAria', { number: a.number })}
                                onClick={() => setDeleteAccTargets([a.number])}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    <VirtualSpacerRow height={accBottomSpacerHeight} colSpan={6} rowHeight={accRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SUB-TAB 2: MCU ACCOUNT GROUPS */}
      {subTab === 'mcu-groups' && mcuId && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', flexShrink: 0 }}
            onSubmit={(e) => void saveMcuGroup(e)}
          >
            <input
              className="ops-input ops-input--sm"
              style={{ width: 190 }}
              placeholder={t('admin.addressbook.grpNamePlaceholder')}
              value={grpForm.name}
              onChange={(e) => setGrpForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 160 }}
              placeholder={t('admin.addressbook.grpDescPlaceholder')}
              value={grpForm.description}
              onChange={(e) => setGrpForm((f) => ({ ...f, description: e.target.value }))}
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 180 }}
              placeholder={t('admin.addressbook.grpAccountsPlaceholder')}
              value={grpForm.accounts}
              onChange={(e) => setGrpForm((f) => ({ ...f, accounts: e.target.value }))}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={grpSaving}>
              {grpSaving ? <Loader2 size={12} className="ops-spin" /> : grpEditId ? <Save size={12} /> : <Plus size={12} />}{' '}
              {grpEditId ? t('admin.addressbook.grpSaveBtn') : t('admin.addressbook.grpAddBtn')}
            </button>
            {grpEditId && (
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--ghost"
                onClick={() => {
                  setGrpEditId(null);
                  setGrpForm({ name: '', description: '', accounts: '' });
                }}
              >
                <X size={12} /> {t('common.cancel')}
              </button>
            )}
          </form>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
            <div className="ops-search-box" style={{ flex: '1 1 180px', maxWidth: 270, minWidth: 0 }}>
              <Search size={12} color="var(--icon-sky)" />
              <input
                className="ops-bare-input"
                placeholder={t('admin.addressbook.grpSearchPlaceholder', { count: accGroups.length })}
                value={grpQuery}
                onChange={(e) => setGrpQuery(e.target.value)}
              />
            </div>
          </div>

          <div
            ref={grpTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={grpIsVirtualized ? grpHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.addressbook.grpColName')}</th>
                  <th>{t('admin.addressbook.grpColDesc')}</th>
                  <th>{t('admin.addressbook.grpMembersCol')}</th>
                  <th style={{ width: 96, textAlign: 'right' }}>{t('admin.addressbook.grpColActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredGroups.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {grpLoading
                        ? t('admin.addressbook.grpLoading')
                        : accGroups.length === 0
                          ? t('admin.addressbook.grpEmpty')
                          : t('admin.addressbook.grpEmptyFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={grpTopSpacerHeight} colSpan={4} rowHeight={grpRowHeight} />
                    {grpVisibleItems.map((g) => (
                      <tr key={g.id}>
                        <td style={{ fontWeight: 700 }}>{g.name}</td>
                        <td>{g.description || '—'}</td>
                        <td className="ops-mono" style={{ fontSize: 11 }}>
                          {g.accounts?.length ? g.accounts.join(', ') : t('admin.addressbook.grpAccountsCount', { count: g.count ?? 0 })}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title={t('admin.addressbook.grpEditAria', { name: g.name })}
                              aria-label={t('admin.addressbook.grpEditAria', { name: g.name })}
                              onClick={() => {
                                setGrpEditId(g.id);
                                setGrpForm({
                                  name: g.name,
                                  description: g.description || '',
                                  accounts: (g.accounts || []).join(', '),
                                });
                              }}
                            >
                              <Pencil size={11} color="var(--icon-amber)" />
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              title={t('admin.addressbook.grpDeleteAria', { name: g.name })}
                              aria-label={t('admin.addressbook.grpDeleteAria', { name: g.name })}
                              onClick={() => setDeleteGrpTarget(g)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={grpBottomSpacerHeight} colSpan={4} rowHeight={grpRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SUB-TAB 3: MCU ADDRESS BOOK */}
      {subTab === 'mcu-addressbook' && mcuId && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', flexShrink: 0 }}
            onSubmit={(e) => void saveMcuContact(e)}
          >
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 150 }}
              placeholder={t('admin.addressbook.ctNamePlaceholder')}
              value={mcuAbForm.name}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 150 }}
              placeholder={t('admin.addressbook.ctNumberPlaceholder')}
              value={mcuAbForm.number}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, number: e.target.value }))}
              required
            />
            <select
              className="ops-select ops-select--sm"
              aria-label={t('admin.addressbook.ctProtoAria')}
              value={mcuAbForm.protocol}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, protocol: e.target.value }))}
            >
              <option value="SIP">SIP</option>
              <option value="H323">H.323</option>
            </select>
            <input
              className="ops-input ops-input--sm"
              style={{ width: 140 }}
              placeholder={t('admin.addressbook.ctGroupPlaceholder')}
              value={mcuAbForm.group}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, group: e.target.value }))}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={mcuAbSaving}>
              {mcuAbSaving ? <Loader2 size={12} className="ops-spin" /> : mcuAbEditId ? <Save size={12} /> : <Plus size={12} />}{' '}
              {mcuAbEditId ? t('admin.addressbook.ctSaveBtn') : t('admin.addressbook.ctAddBtn')}
            </button>
            {mcuAbEditId && (
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--ghost"
                onClick={() => {
                  setMcuAbEditId(null);
                  setMcuAbForm({ name: '', number: '', protocol: 'SIP', description: '', group: '' });
                }}
              >
                <X size={12} /> {t('common.cancel')}
              </button>
            )}
          </form>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
            <div className="ops-search-box" style={{ flex: '1 1 180px', maxWidth: 270, minWidth: 0 }}>
              <Search size={12} color="var(--icon-sky)" />
              <input
                className="ops-bare-input"
                placeholder={t('admin.addressbook.ctSearchPlaceholder', { count: mcuAb.length })}
                value={mcuAbQuery}
                onChange={(e) => setMcuAbQuery(e.target.value)}
              />
            </div>
          </div>

          <div
            ref={mcuAbTableRef}
            className="rmx-table-wrap"
            style={{ flex: 1, minHeight: 180, overflow: 'auto' }}
            onScroll={mcuAbIsVirtualized ? mcuAbHandleScroll : undefined}
          >
            <table className="rmx-table rmx-grid rmx-table--vrow-44">
              <thead>
                <tr>
                  <th>{t('admin.addressbook.ctColName')}</th>
                  <th>{t('admin.addressbook.ctColAddress')}</th>
                  <th>{t('admin.addressbook.ctColProto')}</th>
                  <th>{t('admin.addressbook.ctColGroup')}</th>
                  <th style={{ width: 96, textAlign: 'right' }}>{t('admin.addressbook.ctColActions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredMcuAb.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      {mcuAbLoading
                        ? t('admin.addressbook.ctLoading')
                        : mcuAb.length === 0
                          ? t('admin.addressbook.ctEmpty')
                          : t('admin.addressbook.ctEmptyFiltered')}
                    </td>
                  </tr>
                ) : (
                  <>
                    <VirtualSpacerRow height={mcuAbTopSpacerHeight} colSpan={5} rowHeight={mcuAbRowHeight} />
                    {mcuAbVisibleItems.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 700 }}>{c.name}</td>
                        <td className="ops-mono">{c.number}</td>
                        <td className="ops-mono">{formatProtocolLabel(c.protocol)}</td>
                        <td>{c.group || '—'}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              title={t('admin.addressbook.ctEditAria', { name: c.name })}
                              aria-label={t('admin.addressbook.ctEditAria', { name: c.name })}
                              onClick={() => {
                                setMcuAbEditId(c.id);
                                setMcuAbForm({
                                  name: c.name,
                                  number: c.number,
                                  protocol: c.protocol || 'SIP',
                                  description: c.description || '',
                                  group: c.group || '',
                                });
                              }}
                            >
                              <Pencil size={11} color="var(--icon-amber)" />
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              title={t('admin.addressbook.ctDeleteAria', { name: c.name })}
                              aria-label={t('admin.addressbook.ctDeleteAria', { name: c.name })}
                              onClick={() => setDeleteMcuAbTarget(c)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    <VirtualSpacerRow height={mcuAbBottomSpacerHeight} colSpan={5} rowHeight={mcuAbRowHeight} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SUB-TAB 4: CONSOLE SHARED ADDRESSBOOK */}
      {subTab === 'console-shared' && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}
            onSubmit={(e) => void handleSaveGroup(e)}
          >
            <input
              className="ops-input ops-input--sm"
              placeholder={t('admin.addressbook.sharedNewGroupPlaceholder')}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <select
              className="ops-select ops-select--sm"
              value={groupParentId}
              onChange={(e) => setGroupParentId(e.target.value)}
              aria-label={t('admin.addressbook.sharedGroupParentAria')}
            >
              <option value="">{t('admin.addressbook.sharedRootOption')}</option>
              {flatNodes
                .filter((n) => !invalidParentSet.has(n.group.id))
                .map((n) => (
                  <option key={n.group.id} value={n.group.id}>
                    {'— '.repeat(n.depth)}{n.group.name}
                  </option>
                ))}
            </select>
            <button type="submit" className="ops-btn ops-btn--sm" disabled={savingGroup || !groupName.trim()}>
              {savingGroup ? <Loader2 size={12} className="ops-spin" color="var(--icon-sky)" /> : <FolderPlus size={12} color="var(--icon-amber)" />}{' '}
              {savingGroup ? t('common.saving') : editingGroupId ? t('admin.addressbook.sharedSaveGroupBtn') : t('admin.addressbook.sharedAddGroupBtn')}
            </button>
            {editingGroupId && (
              <button
                type="button"
                className="ops-btn ops-btn--sm ops-btn--ghost"
                onClick={() => {
                  setEditingGroupId(null);
                  setGroupName('');
                  setGroupParentId('');
                }}
              >
                <X size={12} /> {t('common.cancel')}
              </button>
            )}
          </form>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isNarrowViewport ? '1fr' : '250px minmax(0, 1fr)',
              gap: 10,
              flex: 1,
              minHeight: 200,
              overflow: isNarrowViewport ? 'auto' : 'hidden',
            }}
          >
            <div className="ops-subpanel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: isNarrowViewport ? 140 : 0 }}>
              <div className="rmx-pane-header" style={{ height: 28, flexShrink: 0 }}>
                <span>{t('admin.addressbook.sharedTreeHeading', { count: ab.groups.length })}</span>
                {selectedGroupId && (
                  <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setSelectedGroupId(null)}>
                    {t('common.all')}
                  </button>
                )}
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
                <div
                  className={`rmx-tree-header${selectedGroupId === RECENT_CALLS_NODE_ID ? ' rmx-row--selected' : ''}`}
                  style={{ paddingLeft: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}
                  onClick={() => setSelectedGroupId((cur) => (cur === RECENT_CALLS_NODE_ID ? null : RECENT_CALLS_NODE_ID))}
                >
                  <Clock size={12} color="var(--icon-orange)" />
                  <span
                    style={{
                      flex: 1,
                      fontSize: 11.5,
                      fontWeight: selectedGroupId === RECENT_CALLS_NODE_ID ? 700 : 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t('admin.addressbook.recentCallsNode')}
                  </span>
                  <span className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)' }}>{mergedRecentCalls.length}</span>
                </div>
                {tree.roots.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 11.5, color: 'var(--text-muted)' }}>{t('admin.addressbook.sharedEmptyTree')}</div>
                ) : (
                  tree.roots.map(renderHierarchyNode)
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
              <form
                className="ops-subpanel"
                style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}
                onSubmit={(e) => void handleSaveEntry(e)}
              >
                <input className="ops-input ops-input--sm" placeholder={t('admin.addressbook.sharedEntryNamePlaceholder')} value={entry.name} onChange={(e) => setEntry({ ...entry, name: e.target.value })} required />
                <input className="ops-input ops-input--sm" placeholder={t('admin.addressbook.sharedEntryAddrPlaceholder')} value={entry.address} onChange={(e) => setEntry({ ...entry, address: e.target.value })} required />
                <select className="ops-select ops-select--sm" aria-label={t('admin.addressbook.sharedEntryProtoAria')} value={entry.protocol} onChange={(e) => setEntry({ ...entry, protocol: e.target.value as 'SIP' | 'H323' })}>
                  <option value="SIP">SIP</option>
                  <option value="H323">H.323</option>
                </select>
                <select className="ops-select ops-select--sm" aria-label={t('admin.addressbook.sharedEntryGroupAria')} value={entry.groupId} onChange={(e) => setEntry({ ...entry, groupId: e.target.value })}>
                  <option value="">{t('admin.addressbook.sharedNoGroupOption')}</option>
                  {flatNodes.map((n) => (
                    <option key={n.group.id} value={n.group.id}>{'— '.repeat(n.depth)}{n.group.name}</option>
                  ))}
                </select>
                <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={savingEntry || !entry.name.trim() || !entry.address.trim()}>
                  {savingEntry ? <Loader2 size={12} className="ops-spin" /> : editingEntryId ? <Save size={12} /> : <Plus size={12} />}{' '}
                  {savingEntry ? t('common.saving') : editingEntryId ? t('admin.addressbook.sharedSaveEntryBtn') : t('admin.addressbook.sharedAddEntryBtn')}
                </button>
                {editingEntryId && (
                  <button
                    type="button"
                    className="ops-btn ops-btn--sm ops-btn--ghost"
                    onClick={() => {
                      setEditingEntryId(null);
                      setEntry({ name: '', address: '', protocol: 'SIP', groupId: '' });
                    }}
                  >
                    <X size={12} /> {t('common.cancel')}
                  </button>
                )}
              </form>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexShrink: 0 }}>
                <div className="ops-search-box" style={{ flex: '1 1 180px', maxWidth: 280, minWidth: 0 }}>
                  <Search size={12} color="var(--icon-sky)" />
                  <input
                    className="ops-bare-input"
                    placeholder={
                      selectedGroupId === RECENT_CALLS_NODE_ID
                        ? t('admin.addressbook.recentSearchPlaceholder')
                        : t('admin.addressbook.sharedSearchPlaceholder')
                    }
                    value={sharedQuery}
                    onChange={(e) => setSharedQuery(e.target.value)}
                  />
                </div>
                {selectedGroupId === RECENT_CALLS_NODE_ID && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {mcuId && (
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs"
                        disabled={loadingCdr}
                        onClick={() => void refreshRecentCdr()}
                      >
                        <RefreshCw size={11} className={loadingCdr ? 'ops-spin' : ''} color="var(--icon-sky)" /> {t('admin.addressbook.recentRefreshBtn')}
                      </button>
                    )}
                    {localRecentHistory.length > 0 && mcuId && (
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                        onClick={() => setConfirmClearRecent(true)}
                      >
                        <Trash2 size={11} /> {t('admin.addressbook.recentClearBtn')}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {selectedGroupId === RECENT_CALLS_NODE_ID ? (
                <div
                  ref={recentTableRef}
                  className="rmx-table-wrap"
                  style={{ flex: 1, minHeight: 160, overflow: 'auto' }}
                  onScroll={recentIsVirtualized ? recentHandleScroll : undefined}
                >
                  <table className="rmx-table rmx-grid rmx-table--vrow-44">
                    <thead>
                      <tr>
                        <th style={{ width: 40, textAlign: 'center' }}>{t('admin.addressbook.recentColType')}</th>
                        <th>{t('admin.addressbook.recentColName')}</th>
                        <th>{t('admin.addressbook.recentColTarget')}</th>
                        <th style={{ width: 130 }}>{t('admin.addressbook.recentColTime')}</th>
                        <th style={{ width: 54, textAlign: 'center' }}>{t('admin.addressbook.recentColCount')}</th>
                        <th style={{ width: 92, textAlign: 'right' }}>{t('admin.addressbook.recentColActions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRecentCalls.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                            {t('admin.addressbook.recentEmpty')}
                          </td>
                        </tr>
                      ) : (
                        <>
                          <VirtualSpacerRow height={recentTopSpacerHeight} colSpan={6} rowHeight={recentRowHeight} />
                          {recentVisibleItems.map((item) => {
                            const isMissed = Boolean(item.failed || item.direction === 'missed');
                            const isLocal = localRecentIdSet.has(item.id);
                            return (
                              <tr key={item.id}>
                                <td style={{ textAlign: 'center' }}>
                                  {isMissed ? (
                                    <PhoneMissed size={13} color="var(--icon-red)" />
                                  ) : item.direction === 'incoming' ? (
                                    <PhoneIncoming size={13} color="var(--icon-emerald)" />
                                  ) : (
                                    <PhoneOutgoing size={13} color="var(--icon-sky)" />
                                  )}
                                </td>
                                <td style={{ fontWeight: 600 }}>{item.name}</td>
                                <td className="ops-mono">
                                  {item.target}{' '}
                                  <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                    ({formatProtocolLabel(item.protocol)})
                                  </span>
                                </td>
                                <td className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                  {formatPhoneCallTime(item.ts, i18n.language)}
                                </td>
                                <td className="ops-mono ops-tabular" style={{ textAlign: 'center' }}>
                                  {item.count || 1}
                                </td>
                                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <div style={{ display: 'inline-flex', gap: 4 }}>
                                    <button
                                      type="button"
                                      className="ops-btn ops-btn--xs ops-btn--sky-soft"
                                      title={t('admin.addressbook.recentAddToSharedTitle')}
                                      aria-label={t('admin.addressbook.recentAddToSharedTitle')}
                                      onClick={() => {
                                        setEditingEntryId(null);
                                        setEntry({
                                          name: item.name,
                                          address: item.target,
                                          protocol: item.protocol === 'H323' ? 'H323' : 'SIP',
                                          groupId: '',
                                        });
                                        say?.(t('admin.addressbook.recentPrefilledToast', { name: item.name }));
                                      }}
                                    >
                                      <UserPlus size={11} />
                                    </button>
                                    {isLocal && mcuId && (
                                      <button
                                        type="button"
                                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                                        title={t('admin.addressbook.recentRemoveTitle')}
                                        aria-label={t('admin.addressbook.recentRemoveTitle')}
                                        onClick={() => removePhoneCall(mcuId, item.id)}
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          <VirtualSpacerRow height={recentBottomSpacerHeight} colSpan={6} rowHeight={recentRowHeight} />
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
              <div
                ref={sharedTableRef}
                className="rmx-table-wrap"
                style={{ flex: 1, minHeight: 160, overflow: 'auto' }}
                onScroll={sharedIsVirtualized ? sharedHandleScroll : undefined}
              >
                <table className="rmx-table rmx-grid rmx-table--vrow-44">
                  <thead>
                    <tr>
                      <th>{t('admin.addressbook.sharedColName')}</th>
                      <th>{t('admin.addressbook.sharedColAddr')}</th>
                      <th>{t('admin.addressbook.sharedColProto')}</th>
                      <th>{t('admin.addressbook.sharedColGroup')}</th>
                      <th style={{ width: 96, textAlign: 'right' }}>{t('admin.addressbook.sharedColActions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                          {sharedLoading
                            ? t('admin.addressbook.sharedLoading')
                            : ab.entries.length === 0
                              ? t('admin.addressbook.sharedEmpty')
                              : t('admin.addressbook.sharedEmptyFiltered')}
                        </td>
                      </tr>
                    ) : (
                      <>
                        <VirtualSpacerRow height={sharedTopSpacerHeight} colSpan={5} rowHeight={sharedRowHeight} />
                        {sharedVisibleItems.map((item) => (
                          <tr
                            key={item.id}
                            onContextMenu={(e) =>
                              openMenu(
                                e,
                                buildAddressBookEntryMenuItems(item, false, {
                                  onDial: () => {},
                                  onEdit: () => {
                                    setEditingEntryId(item.id);
                                    setEntry({
                                      name: item.name,
                                      address: item.address,
                                      protocol: item.protocol === 'H323' ? 'H323' : 'SIP',
                                      groupId: item.groupId || '',
                                    });
                                  },
                                  onDelete: () => setDeleteSharedEntryTarget(item),
                                })
                              )
                            }
                          >
                            <td style={{ fontWeight: 600 }}>{item.name}</td>
                            <td className="ops-mono">{item.address}</td>
                            <td className="ops-mono">{formatProtocolLabel(item.protocol)}</td>
                            <td>{(item.groupId && groupNameMap.get(item.groupId)) || '—'}</td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', gap: 4 }}>
                                <button
                                  type="button"
                                  className="ops-btn ops-btn--xs"
                                  title={t('admin.addressbook.sharedEditAria', { name: item.name })}
                                  aria-label={t('admin.addressbook.sharedEditAria', { name: item.name })}
                                  onClick={() => {
                                    setEditingEntryId(item.id);
                                    setEntry({
                                      name: item.name,
                                      address: item.address,
                                      protocol: item.protocol === 'H323' ? 'H323' : 'SIP',
                                      groupId: item.groupId || '',
                                    });
                                  }}
                                >
                                  <Pencil size={11} color="var(--icon-amber)" />
                                </button>
                                <button
                                  type="button"
                                  className="ops-btn ops-btn--xs ops-btn--red-soft"
                                  title={t('admin.addressbook.sharedDeleteAria', { name: item.name })}
                                  aria-label={t('admin.addressbook.sharedDeleteAria', { name: item.name })}
                                  disabled={deletingEntryId === item.id}
                                  onClick={() => setDeleteSharedEntryTarget(item)}
                                >
                                  {deletingEntryId === item.id ? <Loader2 size={11} className="ops-spin" /> : <Trash2 size={11} />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        <VirtualSpacerRow height={sharedBottomSpacerHeight} colSpan={5} rowHeight={sharedRowHeight} />
                      </>
                    )}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          </div>
          <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
        </>
      )}

      {deleteAccTargets && (
        <ConfirmDialog
          title={deleteAccTargets.length > 1 ? t('admin.addressbook.accDeleteManyTitle') : t('admin.addressbook.accDeleteOneTitle')}
          message={
            deleteAccTargets.length > 1
              ? t('admin.addressbook.accDeleteManyMsg', { count: deleteAccTargets.length })
              : t('admin.addressbook.accDeleteOneMsg', { number: deleteAccTargets[0] })
          }
          confirmLabel={deleteAccTargets.length > 1 ? t('admin.addressbook.accDeleteManyBtn', { count: deleteAccTargets.length }) : t('admin.addressbook.accDeleteOneBtn')}
          danger
          onCancel={() => setDeleteAccTargets(null)}
          onConfirm={async () => {
            const targets = deleteAccTargets;
            setDeleteAccTargets(null);
            await bulkDeleteAccounts(targets);
          }}
        />
      )}

      {deleteGrpTarget && (
        <ConfirmDialog
          title={t('admin.addressbook.grpDeleteTitle')}
          message={t('admin.addressbook.grpDeleteMsg', { name: deleteGrpTarget.name })}
          confirmLabel={t('admin.addressbook.grpDeleteConfirmBtn')}
          danger
          onCancel={() => setDeleteGrpTarget(null)}
          onConfirm={async () => {
            const target = deleteGrpTarget;
            setDeleteGrpTarget(null);
            setActionError(null);
            try {
              await deleteGrpMut.mutateAsync(target.id);
              if (grpEditId === target.id) {
                setGrpEditId(null);
                setGrpForm({ name: '', description: '', accounts: '' });
              }
              say?.(t('admin.addressbook.grpDeleted', { name: target.name }));
            } catch (err) {
              setActionError(getErrorMessage(err));
            }
          }}
        />
      )}

      {deleteMcuAbTarget && (
        <ConfirmDialog
          title={t('admin.addressbook.ctDeleteTitle')}
          message={t('admin.addressbook.ctDeleteMsg', { name: deleteMcuAbTarget.name, number: deleteMcuAbTarget.number })}
          confirmLabel={t('admin.addressbook.ctDeleteConfirmBtn')}
          danger
          onCancel={() => setDeleteMcuAbTarget(null)}
          onConfirm={async () => {
            const target = deleteMcuAbTarget;
            setDeleteMcuAbTarget(null);
            setActionError(null);
            try {
              await deleteMcuAbMut.mutateAsync(target.id);
              if (mcuAbEditId === target.id) {
                setMcuAbEditId(null);
                setMcuAbForm({ name: '', number: '', protocol: 'SIP', description: '', group: '' });
              }
              say?.(t('admin.addressbook.ctDeleted', { name: target.name }));
            } catch (err) {
              setActionError(getErrorMessage(err));
            }
          }}
        />
      )}

      {deleteSharedGroupTarget && (
        <ConfirmDialog
          title={t('admin.addressbook.sharedDeleteGroupTitle')}
          message={t('admin.addressbook.sharedDeleteGroupMsg', { name: deleteSharedGroupTarget.name })}
          confirmLabel={t('admin.addressbook.sharedDeleteGroupBtn')}
          danger
          onCancel={() => setDeleteSharedGroupTarget(null)}
          onConfirm={async () => {
            const target = deleteSharedGroupTarget;
            setDeleteSharedGroupTarget(null);
            await handleDeleteGroup(target);
          }}
        />
      )}

      {deleteSharedEntryTarget && (
        <ConfirmDialog
          title={t('admin.addressbook.sharedDeleteEntryTitle')}
          message={t('admin.addressbook.sharedDeleteEntryMsg', { name: deleteSharedEntryTarget.name })}
          confirmLabel={t('admin.addressbook.sharedDeleteEntryBtn')}
          danger
          onCancel={() => setDeleteSharedEntryTarget(null)}
          onConfirm={async () => {
            const target = deleteSharedEntryTarget;
            setDeleteSharedEntryTarget(null);
            await handleDeleteEntry(target);
          }}
        />
      )}

      {confirmClearRecent && mcuId && (
        <ConfirmDialog
          title={t('admin.addressbook.recentClearTitle')}
          message={t('admin.addressbook.recentClearMsg')}
          confirmLabel={t('admin.addressbook.recentClearConfirmBtn')}
          danger
          onCancel={() => setConfirmClearRecent(false)}
          onConfirm={() => {
            setConfirmClearRecent(false);
            clearPhoneHistory(mcuId);
          }}
        />
      )}
    </div>
  );
};

export default AddressBookAdminView;
