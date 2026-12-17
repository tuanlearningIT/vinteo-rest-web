import { useCallback, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import {
  BookOpen,
  BookUser,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Server,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildAddressBookEntryMenuItems, buildAddressBookGroupMenuItems } from '@/components/context-menu/contextMenuActions';
import { opsApi } from '@/services';
import type {
  AddressGroup,
  SharedAddressbook,
  VinteoAccountGroupItem,
  VinteoAccountItem,
  VinteoAddressBookItem,
} from '@/types/vinteo';
import { buildAddressBookTree, flattenAddressTree, getInvalidParentIds, type AddressTreeNode } from '@/utils/addressTree';
import { getErrorMessage } from '@/utils/formatters';

export interface AddressBookAdminViewProps {
  mcuId?: string;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
  onRefreshData: () => void;
  refreshSignal?: number;
}

type SubTab = 'mcu-accounts' | 'mcu-groups' | 'mcu-addressbook' | 'console-shared';

export const AddressBookAdminView: FC<AddressBookAdminViewProps> = ({
  mcuId = '',
  say,
  onRefreshData,
  refreshSignal = 0,
}) => {
  const [subTab, setSubTab] = useState<SubTab>(mcuId ? 'mcu-accounts' : 'console-shared');
  const [error, setError] = useState<string | null>(null);

  // --- MCU Native Accounts ---
  const [accounts, setAccounts] = useState<VinteoAccountItem[]>([]);
  const [accQuery, setAccQuery] = useState('');
  const [accSelected, setAccSelected] = useState<Set<string>>(new Set());
  const [accEditNum, setAccEditNum] = useState<string | null>(null);
  const [accForm, setAccForm] = useState({ number: '', description: '', type: 'sip', email: '', bandwidth: 2048 });
  const [accLoading, setAccLoading] = useState(false);

  // --- MCU Account Groups ---
  const [accGroups, setAccGroups] = useState<VinteoAccountGroupItem[]>([]);
  const [grpEditId, setGrpEditId] = useState<string | null>(null);
  const [grpForm, setGrpForm] = useState({ name: '', description: '', accounts: '' });

  // --- MCU Address Book ---
  const [mcuAb, setMcuAb] = useState<VinteoAddressBookItem[]>([]);
  const [mcuAbEditId, setMcuAbEditId] = useState<string | null>(null);
  const [mcuAbForm, setMcuAbForm] = useState({ name: '', number: '', protocol: 'SIP', description: '', group: '' });

  // --- Console Shared Addressbook ---
  const [ab, setAb] = useState<SharedAddressbook>({ groups: [], entries: [] });
  const [groupName, setGroupName] = useState('');
  const [groupParentId, setGroupParentId] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [entry, setEntry] = useState({ name: '', address: '', protocol: 'SIP' as 'SIP' | 'H323', groupId: '' });
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);
  const [savingEntry, setSavingEntry] = useState(false);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);
  const { menuState, openMenu, closeMenu } = useContextMenu();

  const loadConsoleAb = useCallback(async () => {
    setError(null);
    try {
      setAb(await opsApi.addressbook());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được danh bạ dùng chung'));
    }
  }, []);

  const loadMcuAccounts = useCallback(async () => {
    if (!mcuId) return;
    setAccLoading(true);
    setError(null);
    try {
      const list = await opsApi.mcuAccounts(mcuId);
      setAccounts(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(`Không tải được tài khoản MCU: ${getErrorMessage(err)}`);
    } finally {
      setAccLoading(false);
    }
  }, [mcuId]);

  const loadMcuGroups = useCallback(async () => {
    if (!mcuId) return;
    setError(null);
    try {
      const list = await opsApi.mcuAccountGroups(mcuId);
      setAccGroups(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(`Không tải được nhóm tài khoản MCU: ${getErrorMessage(err)}`);
    }
  }, [mcuId]);

  const loadMcuAb = useCallback(async () => {
    if (!mcuId) return;
    setError(null);
    try {
      const list = await opsApi.mcuAddressBook(mcuId);
      setMcuAb(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(`Không tải được sổ địa chỉ MCU: ${getErrorMessage(err)}`);
    }
  }, [mcuId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (subTab === 'console-shared') void loadConsoleAb();
      else if (subTab === 'mcu-accounts') void loadMcuAccounts();
      else if (subTab === 'mcu-groups') void loadMcuGroups();
      else if (subTab === 'mcu-addressbook') void loadMcuAb();
    }, 0);
    return () => window.clearTimeout(t);
  }, [subTab, refreshSignal, loadConsoleAb, loadMcuAccounts, loadMcuGroups, loadMcuAb]);

  const filteredAccounts = useMemo(() => {
    const q = accQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) =>
      `${a.number} ${a.description || ''} ${a.name || ''} ${a.type || ''} ${a.email || ''}`.toLowerCase().includes(q)
    );
  }, [accounts, accQuery]);

  // --- MCU Accounts Handlers ---
  const saveMcuAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !accForm.number.trim()) return;
    setError(null);
    try {
      const body: Partial<VinteoAccountItem> = {
        number: accForm.number.trim(),
        description: accForm.description.trim() || accForm.number.trim(),
        name: accForm.description.trim() || accForm.number.trim(),
        type: accForm.type,
        email: accForm.email.trim() || undefined,
        bandwidth: Number(accForm.bandwidth) || 2048,
      };
      if (accEditNum) {
        await opsApi.updateMcuAccount(mcuId, accEditNum, body);
        say?.(`Đã cập nhật tài khoản MCU ${accEditNum}`);
      } else {
        await opsApi.createMcuAccount(mcuId, body);
        say?.(`Đã tạo tài khoản MCU ${body.number}`);
      }
      setAccEditNum(null);
      setAccForm({ number: '', description: '', type: 'sip', email: '', bandwidth: 2048 });
      await loadMcuAccounts();
      onRefreshData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const bulkDeleteAccounts = async (numbers: string[]) => {
    if (!mcuId || numbers.length === 0) return;
    setError(null);
    try {
      await opsApi.deleteMcuAccounts(mcuId, numbers);
      setAccSelected(new Set());
      say?.(`Đã xóa ${numbers.length} tài khoản MCU`);
      await loadMcuAccounts();
      onRefreshData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // --- MCU Account Groups Handlers ---
  const saveMcuGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !grpForm.name.trim()) return;
    setError(null);
    try {
      const payload: Partial<VinteoAccountGroupItem> = {
        name: grpForm.name.trim(),
        description: grpForm.description.trim() || undefined,
        accounts: grpForm.accounts
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (grpEditId) {
        await opsApi.updateMcuAccountGroup(mcuId, grpEditId, payload);
        say?.(`Đã cập nhật nhóm "${payload.name}"`);
      } else {
        await opsApi.createMcuAccountGroup(mcuId, payload);
        say?.(`Đã tạo nhóm tài khoản MCU "${payload.name}"`);
      }
      setGrpEditId(null);
      setGrpForm({ name: '', description: '', accounts: '' });
      await loadMcuGroups();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // --- MCU Address Book Handlers ---
  const saveMcuContact = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcuId || !mcuAbForm.name.trim() || !mcuAbForm.number.trim()) return;
    setError(null);
    try {
      const payload: Partial<VinteoAddressBookItem> = {
        name: mcuAbForm.name.trim(),
        number: mcuAbForm.number.trim(),
        protocol: mcuAbForm.protocol,
        description: mcuAbForm.description.trim() || undefined,
        group: mcuAbForm.group.trim() || undefined,
      };
      if (mcuAbEditId) {
        await opsApi.updateMcuAddressBookContact(mcuId, mcuAbEditId, payload);
        say?.(`Đã cập nhật danh bạ MCU "${payload.name}"`);
      } else {
        await opsApi.createMcuAddressBookContact(mcuId, payload);
        say?.(`Đã thêm "${payload.name}" vào Sổ địa chỉ MCU`);
      }
      setMcuAbEditId(null);
      setMcuAbForm({ name: '', number: '', protocol: 'SIP', description: '', group: '' });
      await loadMcuAb();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // --- Console Shared Addressbook Memos & Handlers ---
  const tree = useMemo(() => buildAddressBookTree(ab.groups, ab.entries), [ab]);
  const flatNodes = useMemo(() => flattenAddressTree(tree.roots), [tree.roots]);
  const invalidParentSet = useMemo(
    () => (editingGroupId ? getInvalidParentIds(ab.groups, editingGroupId) : new Set<string>()),
    [ab.groups, editingGroupId]
  );

  const visibleEntries = useMemo(() => {
    if (!selectedGroupId) return ab.entries;
    const node = flatNodes.find((n) => n.group.id === selectedGroupId);
    return node ? node.allEntries : ab.entries.filter((e) => e.groupId === selectedGroupId);
  }, [ab.entries, flatNodes, selectedGroupId]);

  const handleSaveGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (savingGroup || !groupName.trim()) return;
    setError(null);
    setSavingGroup(true);
    try {
      await opsApi.saveAddressGroup({
        ...(editingGroupId ? { id: editingGroupId } : {}),
        name: groupName.trim(),
        parentId: groupParentId || null,
      });
      setGroupName('');
      setGroupParentId('');
      setEditingGroupId(null);
      onRefreshData();
      await loadConsoleAb();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingGroup(false);
    }
  };

  const handleDeleteGroup = async (g: AddressGroup) => {
    setError(null);
    try {
      await opsApi.deleteAddressGroup(g.id);
      if (selectedGroupId === g.id) setSelectedGroupId(null);
      if (entry.groupId === g.id) setEntry((cur) => ({ ...cur, groupId: '' }));
      onRefreshData();
      await loadConsoleAb();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleSaveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (savingEntry || !entry.name.trim() || !entry.address.trim()) return;
    setError(null);
    setSavingEntry(true);
    try {
      await opsApi.saveAddressEntry(
        editingEntryId
          ? { id: editingEntryId, ...entry, groupId: entry.groupId || null }
          : { ...entry, groupId: entry.groupId || null }
      );
      setEntry({ name: '', address: '', protocol: 'SIP', groupId: selectedGroupId || '' });
      setEditingEntryId(null);
      onRefreshData();
      await loadConsoleAb();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingEntry(false);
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
                onDelete: () => void handleDeleteGroup(node.group),
              })
            )
          }
        >
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--ghost"
            style={{ width: 16, height: 16, padding: 0 }}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed((c) => ({ ...c, [node.group.id]: !c[node.group.id] }));
            }}
          >
            {node.children.length > 0 ? (isCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />) : <span style={{ width: 11 }} />}
          </button>
          {isCollapsed ? <Folder size={12} color="var(--text-muted)" /> : <FolderOpen size={12} color="var(--text-accent)" />}
          <span style={{ flex: 1, fontSize: 11.5, fontWeight: isSel ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {node.group.name}
          </span>
          <span className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)' }}>{node.allEntries.length}</span>
        </div>
        {!isCollapsed && node.children.map(renderHierarchyNode)}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, minHeight: 0 }}>
      <div className="ops-workbench-tabs">
        {mcuId && (
          <>
            <button
              type="button"
              className={`ops-workbench-tab${subTab === 'mcu-accounts' ? ' ops-workbench-tab--active' : ''}`}
              onClick={() => setSubTab('mcu-accounts')}
            >
              <Server size={12} /> Tài khoản MCU ({accounts.length})
            </button>
            <button
              type="button"
              className={`ops-workbench-tab${subTab === 'mcu-groups' ? ' ops-workbench-tab--active' : ''}`}
              onClick={() => setSubTab('mcu-groups')}
            >
              <Users size={12} /> Nhóm tài khoản MCU ({accGroups.length})
            </button>
            <button
              type="button"
              className={`ops-workbench-tab${subTab === 'mcu-addressbook' ? ' ops-workbench-tab--active' : ''}`}
              onClick={() => setSubTab('mcu-addressbook')}
            >
              <BookOpen size={12} /> Sổ địa chỉ MCU ({mcuAb.length})
            </button>
          </>
        )}
        <button
          type="button"
          className={`ops-workbench-tab${subTab === 'console-shared' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setSubTab('console-shared')}
        >
          <BookUser size={12} /> Danh bạ dùng chung Console ({ab.entries.length})
        </button>
      </div>

      {error && <div className="ops-error-box">{error}</div>}

      {/* SUB-TAB 1: MCU NATIVE ACCOUNTS */}
      {subTab === 'mcu-accounts' && mcuId && (
        <>
          <form
            className="ops-subpanel"
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
            onSubmit={(e) => void saveMcuAccount(e)}
          >
            <input
              className="ops-input ops-input--sm"
              style={{ width: 110 }}
              placeholder="Số (VD: 3001)"
              value={accForm.number}
              disabled={!!accEditNum}
              onChange={(e) => setAccForm((f) => ({ ...f, number: e.target.value }))}
              required
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 160 }}
              placeholder="Tên / Mô tả thiết bị"
              value={accForm.description}
              onChange={(e) => setAccForm((f) => ({ ...f, description: e.target.value }))}
            />
            <select
              className="ops-select ops-select--sm"
              value={accForm.type}
              onChange={(e) => setAccForm((f) => ({ ...f, type: e.target.value }))}
            >
              <option value="sip">SIP</option>
              <option value="h323">H.323</option>
              <option value="ws">WebRTC</option>
            </select>
            <input
              className="ops-input ops-input--sm"
              style={{ width: 160 }}
              placeholder="Email (tùy chọn)"
              value={accForm.email}
              onChange={(e) => setAccForm((f) => ({ ...f, email: e.target.value }))}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary">
              {accEditNum ? <Save size={12} /> : <Plus size={12} />} {accEditNum ? 'Lưu' : 'Tạo tài khoản'}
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
                <X size={12} /> Hủy
              </button>
            )}
          </form>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div className="ops-search-box" style={{ width: 260, height: 26 }}>
              <Search size={12} color="var(--text-dim)" />
              <input
                className="ops-bare-input"
                placeholder={`Tìm trong ${accounts.length} tài khoản MCU...`}
                value={accQuery}
                onChange={(e) => setAccQuery(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {accSelected.size > 0 && (
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--danger"
                  onClick={() => void bulkDeleteAccounts(Array.from(accSelected))}
                >
                  <Trash2 size={11} /> Xóa {accSelected.size} đã chọn
                </button>
              )}
              <button type="button" className="ops-btn ops-btn--xs" disabled={accLoading} onClick={() => void loadMcuAccounts()}>
                <RefreshCw size={11} className={accLoading ? 'ops-spin' : ''} /> Làm mới
              </button>
            </div>
          </div>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 220, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th style={{ width: 28 }}></th>
                  <th>Số máy</th>
                  <th>Tên / Mô tả</th>
                  <th>Loại</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.slice(0, 200).map((a) => {
                  const checked = accSelected.has(a.number);
                  return (
                    <tr key={a.number}>
                      <td>
                        <input
                          type="checkbox"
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
                      <td className="ops-mono">{(a.type || 'SIP').toUpperCase()}</td>
                      <td>
                        <span className={`ops-badge ${a.online ? 'ops-badge--emerald' : ''}`}>
                          {a.online ? 'Online' : 'Offline'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs"
                          style={{ marginRight: 4 }}
                          onClick={() => {
                            setAccEditNum(a.number);
                            setAccForm({
                              number: a.number,
                              description: a.description || a.name || '',
                              type: (a.type || 'sip').toLowerCase(),
                              email: a.email || '',
                              bandwidth: a.bandwidth || 2048,
                            });
                          }}
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          onClick={() => void bulkDeleteAccounts([a.number])}
                        >
                          <Trash2 size={11} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredAccounts.length > 200 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', padding: 8 }}>
                      Đang hiển thị 200/{filteredAccounts.length} tài khoản — hãy nhập từ khóa để lọc nhanh hơn.
                    </td>
                  </tr>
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
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
            onSubmit={(e) => void saveMcuGroup(e)}
          >
            <input
              className="ops-input ops-input--sm"
              style={{ width: 180 }}
              placeholder="Tên nhóm tài khoản MCU"
              value={grpForm.name}
              onChange={(e) => setGrpForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 160 }}
              placeholder="Mô tả"
              value={grpForm.description}
              onChange={(e) => setGrpForm((f) => ({ ...f, description: e.target.value }))}
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 160 }}
              placeholder="Số thành viên (cách nhau dấu phẩy)"
              value={grpForm.accounts}
              onChange={(e) => setGrpForm((f) => ({ ...f, accounts: e.target.value }))}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary">
              {grpEditId ? <Save size={12} /> : <Plus size={12} />} {grpEditId ? 'Lưu nhóm' : 'Thêm nhóm'}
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
                <X size={12} /> Hủy
              </button>
            )}
          </form>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 200, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Tên nhóm</th>
                  <th>Mô tả</th>
                  <th>Thành viên</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {accGroups.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      Chưa có nhóm tài khoản MCU nào.
                    </td>
                  </tr>
                ) : (
                  accGroups.map((g) => (
                    <tr key={g.id}>
                      <td style={{ fontWeight: 700 }}>{g.name}</td>
                      <td>{g.description || '—'}</td>
                      <td className="ops-mono" style={{ fontSize: 11 }}>
                        {g.accounts?.length ? g.accounts.join(', ') : `${g.count ?? 0} tài khoản`}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs"
                          style={{ marginRight: 4 }}
                          onClick={() => {
                            setGrpEditId(g.id);
                            setGrpForm({
                              name: g.name,
                              description: g.description || '',
                              accounts: (g.accounts || []).join(', '),
                            });
                          }}
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          onClick={async () => {
                            try {
                              await opsApi.deleteMcuAccountGroup(mcuId, g.id);
                              say?.(`Đã xóa nhóm "${g.name}"`);
                              await loadMcuGroups();
                            } catch (err) {
                              setError(getErrorMessage(err));
                            }
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </td>
                    </tr>
                  ))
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
            style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
            onSubmit={(e) => void saveMcuContact(e)}
          >
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 150 }}
              placeholder="Tên liên hệ MCU"
              value={mcuAbForm.name}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <input
              className="ops-input ops-input--sm"
              style={{ flex: 1, minWidth: 150 }}
              placeholder="Số / SIP URI / IP"
              value={mcuAbForm.number}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, number: e.target.value }))}
              required
            />
            <select
              className="ops-select ops-select--sm"
              value={mcuAbForm.protocol}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, protocol: e.target.value }))}
            >
              <option value="SIP">SIP</option>
              <option value="H323">H.323</option>
            </select>
            <input
              className="ops-input ops-input--sm"
              style={{ width: 130 }}
              placeholder="Nhóm"
              value={mcuAbForm.group}
              onChange={(e) => setMcuAbForm((f) => ({ ...f, group: e.target.value }))}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary">
              {mcuAbEditId ? <Save size={12} /> : <Plus size={12} />} {mcuAbEditId ? 'Lưu' : 'Thêm liên hệ'}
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
                <X size={12} /> Hủy
              </button>
            )}
          </form>

          <div className="rmx-table-wrap" style={{ flex: 1, minHeight: 200, overflow: 'auto' }}>
            <table className="rmx-table rmx-grid">
              <thead>
                <tr>
                  <th>Tên liên hệ</th>
                  <th>Số / Địa chỉ</th>
                  <th>Giao thức</th>
                  <th>Nhóm</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {mcuAb.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                      Sổ địa chỉ MCU Vinteo đang trống.
                    </td>
                  </tr>
                ) : (
                  mcuAb.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 700 }}>{c.name}</td>
                      <td className="ops-mono">{c.number}</td>
                      <td className="ops-mono">{c.protocol || 'SIP'}</td>
                      <td>{c.group || '—'}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs"
                          style={{ marginRight: 4 }}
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
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          className="ops-btn ops-btn--xs ops-btn--red-soft"
                          onClick={async () => {
                            try {
                              await opsApi.deleteMcuAddressBookContact(mcuId, c.id);
                              say?.(`Đã xóa "${c.name}" khỏi sổ địa chỉ MCU`);
                              await loadMcuAb();
                            } catch (err) {
                              setError(getErrorMessage(err));
                            }
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </td>
                    </tr>
                  ))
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
            style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
            onSubmit={(e) => void handleSaveGroup(e)}
          >
            <input
              className="ops-input ops-input--sm"
              placeholder="Tên thư mục / đơn vị..."
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <select
              className="ops-select ops-select--sm"
              value={groupParentId}
              onChange={(e) => setGroupParentId(e.target.value)}
              aria-label="Nhóm cha"
            >
              <option value="">(Nhóm gốc)</option>
              {flatNodes
                .filter((n) => !invalidParentSet.has(n.group.id))
                .map((n) => (
                  <option key={n.group.id} value={n.group.id}>
                    {'— '.repeat(n.depth)}{n.group.name}
                  </option>
                ))}
            </select>
            <button type="submit" className="ops-btn ops-btn--sm" disabled={savingGroup || !groupName.trim()}>
              {savingGroup ? <Loader2 size={12} className="ops-spin" /> : <FolderPlus size={12} />} {savingGroup ? 'Đang lưu...' : editingGroupId ? 'Lưu nhóm' : 'Tạo nhóm'}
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
                <X size={12} /> Hủy
              </button>
            )}
          </form>

          <div style={{ display: 'grid', gridTemplateColumns: '250px minmax(0, 1fr)', gap: 10, minHeight: 320 }}>
            <div className="ops-subpanel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="rmx-pane-header" style={{ height: 28 }}>
                <span>Hierarchy ({ab.groups.length})</span>
                {selectedGroupId && (
                  <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={() => setSelectedGroupId(null)}>
                    Tất cả
                  </button>
                )}
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 4 }}>
                {tree.roots.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 11.5, color: 'var(--text-muted)' }}>Chưa có nhóm phân cấp nào.</div>
                ) : (
                  tree.roots.map(renderHierarchyNode)
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
              <form
                className="ops-subpanel"
                style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                onSubmit={(e) => void handleSaveEntry(e)}
              >
                <input className="ops-input ops-input--sm" placeholder="Tên điểm cầu" value={entry.name} onChange={(e) => setEntry({ ...entry, name: e.target.value })} required />
                <input className="ops-input ops-input--sm" placeholder="Địa chỉ IP / SIP URI" value={entry.address} onChange={(e) => setEntry({ ...entry, address: e.target.value })} required />
                <select className="ops-select ops-select--sm" value={entry.protocol} onChange={(e) => setEntry({ ...entry, protocol: e.target.value as 'SIP' | 'H323' })}>
                  <option value="SIP">SIP</option>
                  <option value="H323">H323</option>
                </select>
                <select className="ops-select ops-select--sm" value={entry.groupId} onChange={(e) => setEntry({ ...entry, groupId: e.target.value })}>
                  <option value="">(Không thuộc nhóm)</option>
                  {flatNodes.map((n) => (
                    <option key={n.group.id} value={n.group.id}>{'— '.repeat(n.depth)}{n.group.name}</option>
                  ))}
                </select>
                <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={savingEntry || !entry.name.trim() || !entry.address.trim()}>
                  {savingEntry ? <Loader2 size={12} className="ops-spin" /> : <Plus size={12} />} {savingEntry ? 'Đang lưu...' : editingEntryId ? 'Lưu điểm cầu' : 'Thêm điểm cầu'}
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
                    <X size={12} /> Hủy
                  </button>
                )}
              </form>

              <div className="rmx-table-wrap" style={{ flex: 1 }}>
                <table className="rmx-table rmx-grid">
                  <thead>
                    <tr>
                      <th>Tên điểm cầu</th>
                      <th>Địa chỉ</th>
                      <th>Giao thức</th>
                      <th>Nhóm</th>
                      <th style={{ textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                          Chưa có điểm cầu nào trong nhánh này.
                        </td>
                      </tr>
                    ) : (
                      visibleEntries.map((item) => (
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
                                onDelete: () =>
                                  void opsApi.deleteAddressEntry(item.id).then(() => {
                                    onRefreshData();
                                    return loadConsoleAb();
                                  }),
                              })
                            )
                          }
                        >
                          <td style={{ fontWeight: 600 }}>{item.name}</td>
                          <td className="ops-mono">{item.address}</td>
                          <td className="ops-mono">{item.protocol}</td>
                          <td>{ab.groups.find((g) => g.id === item.groupId)?.name || '—'}</td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs"
                              style={{ marginRight: 4 }}
                              title={`Sửa "${item.name}"`}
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
                              <Pencil size={11} />
                            </button>
                            <button
                              type="button"
                              className="ops-btn ops-btn--xs ops-btn--red-soft"
                              disabled={deletingEntryId === item.id}
                              onClick={async () => {
                                if (deletingEntryId) return;
                                setDeletingEntryId(item.id);
                                try {
                                  await opsApi.deleteAddressEntry(item.id);
                                  onRefreshData();
                                  await loadConsoleAb();
                                } catch (err) {
                                  setError(getErrorMessage(err));
                                } finally {
                                  setDeletingEntryId(null);
                                }
                              }}
                            >
                              {deletingEntryId === item.id ? <Loader2 size={11} className="ops-spin" /> : <Trash2 size={11} />}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <ContextMenu open={menuState.open} x={menuState.x} y={menuState.y} items={menuState.items} onClose={closeMenu} />
        </>
      )}
    </div>
  );
};

export default AddressBookAdminView;
