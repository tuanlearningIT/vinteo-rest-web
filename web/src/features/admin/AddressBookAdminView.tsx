import { useCallback, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, FolderPlus, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ContextMenu, useContextMenu } from '@/components/context-menu';
import { buildAddressBookEntryMenuItems, buildAddressBookGroupMenuItems } from '@/components/context-menu/contextMenuActions';
import { opsApi } from '@/services';
import type { AddressGroup, SharedAddressbook } from '@/types/vinteo';
import { buildAddressBookTree, flattenAddressTree, getInvalidParentIds, type AddressTreeNode } from '@/utils/addressTree';
import { getErrorMessage } from '@/utils/formatters';

export interface AddressBookAdminViewProps {
  onRefreshData: () => void;
  refreshSignal?: number;
}

export const AddressBookAdminView: FC<AddressBookAdminViewProps> = ({ onRefreshData, refreshSignal = 0 }) => {
  const [ab, setAb] = useState<SharedAddressbook>({ groups: [], entries: [] });
  const [error, setError] = useState<string | null>(null);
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

  const load = useCallback(async () => {
    setError(null);
    try {
      setAb(await opsApi.addressbook());
    } catch (err) {
      setError(getErrorMessage(err, 'Không tải được danh bạ dùng chung'));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load, refreshSignal]);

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
      await load();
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
      await load();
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
      await load();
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
      {error && <div className="ops-error-box">{error}</div>}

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

      <div style={{ display: 'grid', gridTemplateColumns: '250px minmax(0, 1fr)', gap: 10, minHeight: 340 }}>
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
                                return load();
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
                              await load();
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
    </div>
  );
};

export default AddressBookAdminView;
