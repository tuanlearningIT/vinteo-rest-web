import { memo, useCallback, useMemo, useState, type FC } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, GripVertical, Loader2, Pencil, Phone, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { StatusDot } from '@/components/StatusDot';
import { opsApi } from '@/services/opsApi';
import type { ConferenceSummary, DirectoryEntry, DragPayload, ParticipantInfo, SharedAddressbook } from '@/types/vinteo';
import { setDrag } from '@/utils/dnd';

const stripProtoPrefix = (s: string): string => s.replace(/^(?:SIP|H323)\//i, '');

interface FolderItem {
  key: string;
  kind: 'account' | 'address';
  entryId?: string;
  groupId?: string | null;
  name: string;
  number?: string;
  address: string;
  protocol: string;
  note?: string;
  online: boolean | null;
}

export interface DirectoryTreePanelProps {
  conf: ConferenceSummary | null;
  parts: ParticipantInfo[];
  callingIds?: Set<string>;
  directory: DirectoryEntry[];
  sharedAddressbook: SharedAddressbook;
  onAddressbookChanged?: () => Promise<void>;
  touchMode?: boolean;
  touchPick?: DragPayload | null;
  onTouchPick?: (payload: DragPayload | null) => void;
  onInviteNumber?: (num: string) => void;
  onDialAddress?: (addr: string, proto: string) => void;
  onCancelCalling?: (id: string) => void;
}

const DirectoryTreePanelComponent: FC<DirectoryTreePanelProps> = ({
  conf,
  parts,
  callingIds,
  directory,
  sharedAddressbook,
  onAddressbookChanged,
  touchMode = false,
  touchPick = null,
  onTouchPick,
  onInviteNumber,
  onDialAddress,
  onCancelCalling,
}) => {
  const [query, setQuery] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [quickAddr, setQuickAddr] = useState('');
  const [quickProto, setQuickProto] = useState<'SIP' | 'H323'>('SIP');
  const [editingEntry, setEditingEntry] = useState<{ id: string; groupId: string | null; note?: string } | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editProto, setEditProto] = useState<'SIP' | 'H323'>('SIP');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const handleStartEdit = useCallback((item: FolderItem) => {
    if (!item.entryId) return;
    setEditError(null);
    setEditingEntry({ id: item.entryId, groupId: item.groupId ?? null, note: item.note });
    setEditName(item.name);
    setEditAddress(item.address);
    setEditProto(item.protocol === 'H323' ? 'H323' : 'SIP');
  }, []);

  const handleSaveEdit = useCallback(async () => {
    if (!editingEntry) return;
    const name = editName.trim();
    const address = editAddress.trim();
    if (!name || !address) {
      setEditError('Tên và Địa chỉ/IP không được để trống.');
      return;
    }
    setEditBusy(true);
    setEditError(null);
    try {
      await opsApi.saveAddressEntry({
        id: editingEntry.id,
        groupId: editingEntry.groupId,
        name,
        address,
        protocol: editProto,
        note: editingEntry.note,
      });
      setEditingEntry(null);
      await onAddressbookChanged?.();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Lỗi lưu danh bạ');
    } finally {
      setEditBusy(false);
    }
  }, [editAddress, editName, editProto, editingEntry, onAddressbookChanged]);

  const handleDeleteEntry = useCallback(
    async (entryId: string) => {
      setEditBusy(true);
      setEditError(null);
      try {
        await opsApi.deleteAddressEntry(entryId);
        setEditingEntry((cur) => (cur?.id === entryId ? null : cur));
        await onAddressbookChanged?.();
      } catch (err) {
        setEditError(err instanceof Error ? err.message : 'Lỗi xóa danh bạ');
      } finally {
        setEditBusy(false);
      }
    },
    [onAddressbookChanged]
  );

  const partMap = useMemo(() => {
    const m = new Map<string, ParticipantInfo>();
    for (const p of parts) {
      const id = String(p.id);
      const bare = stripProtoPrefix(id);
      if (!m.has(id) || p.online) m.set(id, p);
      if (!m.has(bare) || p.online) m.set(bare, p);
    }
    return m;
  }, [parts]);

  const folders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Array<{ id: string; name: string; items: FolderItem[] }> = [];

    const abGroups = sharedAddressbook?.groups || [];
    const abEntries = sharedAddressbook?.entries || [];
    const byGroup = new Map<string, FolderItem[]>();
    const ungroupedAb: FolderItem[] = [];
    for (const e of abEntries) {
      if (q && !`${e.name} ${e.address}`.toLowerCase().includes(q)) continue;
      const item: FolderItem = {
        key: `ab:${e.id}`,
        kind: 'address',
        entryId: e.id,
        groupId: e.groupId ?? null,
        name: e.name,
        address: e.address,
        protocol: e.protocol || 'SIP',
        note: e.note,
        online: null,
      };
      if (e.groupId) {
        const list = byGroup.get(e.groupId);
        if (list) list.push(item);
        else byGroup.set(e.groupId, [item]);
      } else {
        ungroupedAb.push(item);
      }
    }
    for (const g of abGroups) {
      const items = byGroup.get(g.id) ?? [];
      if (items.length || !q) out.push({ id: `abg_${g.id}`, name: g.name, items });
    }
    if (ungroupedAb.length) out.push({ id: 'ab_other', name: 'Danh bạ dùng chung', items: ungroupedAb });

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
    out.push({ id: 'mcu_dir', name: 'Thiết bị Vinteo MCU', items: mcuItems });

    return out;
  }, [directory, sharedAddressbook, query]);

  const allCollapsed = folders.length > 0 && folders.every((f) => collapsedFolders[f.id]);
  const toggleAllFolders = () => {
    if (allCollapsed) setCollapsedFolders({});
    else setCollapsedFolders(Object.fromEntries(folders.map((f) => [f.id, true])));
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="rmx-pane-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
        <div className="ops-search-box" style={{ height: 26 }}>
          <Search size={12} color="var(--text-dim)" />
          <input
            className="ops-bare-input"
            style={{ fontSize: 11.5 }}
            placeholder="Tìm tên, alias, IP..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="ops-search-clear" onClick={() => setQuery('')}>
              <X size={11} />
            </button>
          )}
        </div>

        <form
          style={{ display: 'flex', gap: 4 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!conf?.active || !quickAddr.trim()) return;
            onDialAddress?.(quickAddr.trim(), quickProto);
            setQuickAddr('');
          }}
        >
          <input
            className="ops-input ops-input--sm"
            style={{ flex: 1, minWidth: 0 }}
            aria-label="Địa chỉ IP hoặc SIP URI"
            placeholder="Gọi IP / SIP URI..."
            value={quickAddr}
            onChange={(e) => setQuickAddr(e.target.value)}
          />
          <select
            className="ops-select ops-select--sm"
            style={{ width: 62, padding: '0 4px' }}
            aria-label="Giao thức gọi ngoài"
            value={quickProto}
            onChange={(e) => setQuickProto(e.target.value as 'SIP' | 'H323')}
          >
            <option value="SIP">SIP</option>
            <option value="H323">H.323</option>
          </select>
          <button type="submit" className="ops-btn ops-btn--xs ops-btn--primary" disabled={!conf?.active || !quickAddr.trim()}>
            Gọi
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}>
          <span>
            {!conf?.active
              ? 'Bật phòng để gọi hoặc kéo thả'
              : touchMode
                ? 'Cây thư mục · Chạm để chọn đặt vào ô'
                : 'Cây thư mục · Kéo thả để gọi'}
          </span>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--ghost"
            style={{ height: 18, padding: '0 4px', fontSize: 10.5 }}
            onClick={toggleAllFolders}
          >
            {allCollapsed ? 'Mở tất cả' : 'Thu gọn'}
          </button>
        </div>

        {editError && (
          <div style={{ fontSize: 11, color: 'var(--status-danger)' }}>{editError}</div>
        )}

        {editingEntry && (
          <div
            style={{
              padding: 6,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--surface-sub)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 600 }}>
              <span>Sửa danh bạ</span>
              <button
                type="button"
                className="ops-icon-btn"
                style={{ width: 18, height: 18, border: 'none' }}
                onClick={() => setEditingEntry(null)}
                title="Đóng"
              >
                <X size={11} />
              </button>
            </div>
            <input
              className="ops-input ops-input--sm"
              style={{ height: 24, fontSize: 11.5, padding: '0 6px' }}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Tên hiển thị"
              disabled={editBusy}
            />
            <div style={{ display: 'flex', gap: 4 }}>
              <input
                className="ops-input ops-input--sm ops-mono"
                style={{ flex: 1, minWidth: 0, height: 24, fontSize: 11.5, padding: '0 6px' }}
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                placeholder="Alias / IP"
                disabled={editBusy}
              />
              <select
                className="ops-select ops-select--sm"
                style={{ width: 64, height: 24, fontSize: 11, padding: '0 4px' }}
                value={editProto}
                onChange={(e) => setEditProto(e.target.value as 'SIP' | 'H323')}
                disabled={editBusy}
              >
                <option value="SIP">SIP</option>
                <option value="H323">H.323</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--ghost"
                onClick={() => setEditingEntry(null)}
                disabled={editBusy}
              >
                Hủy
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--xs ops-btn--primary"
                onClick={() => void handleSaveEdit()}
                disabled={editBusy}
              >
                {editBusy ? 'Đang lưu...' : 'Lưu'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {folders.map((folder) => {
          const isCollapsed = !!collapsedFolders[folder.id];
          const dialableItems = folder.items.filter(
            (it) =>
              !partMap.get(it.address)?.online &&
              !(callingIds && (callingIds.has(it.address) || (it.number ? callingIds.has(it.number) : false)))
          );
          const canDragFolder = !!conf?.active && !touchMode && dialableItems.length > 0;
          return (
            <div key={folder.id} className="rmx-tree-group">
              <div
                role="button"
                tabIndex={0}
                className="rmx-tree-header"
                draggable={canDragFolder}
                style={{ cursor: canDragFolder ? 'grab' : 'pointer' }}
                title={
                  canDragFolder
                    ? `Nhấp để mở/thu gọn · Kéo thả "${folder.name}" vào phòng để mời ${dialableItems.length} điểm cầu`
                    : folder.name
                }
                onClick={() => setCollapsedFolders((m) => ({ ...m, [folder.id]: !m[folder.id] }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setCollapsedFolders((m) => ({ ...m, [folder.id]: !m[folder.id] }));
                  }
                }}
                onDragStart={(e) => {
                  if (!canDragFolder) {
                    e.preventDefault();
                    return;
                  }
                  setDrag(e, {
                    kind: 'folder',
                    label: folder.name,
                    items: dialableItems.map((it) => ({
                      kind: it.kind,
                      number: it.number,
                      address: it.address,
                      protocol: it.protocol,
                      label: it.name,
                    })),
                  });
                }}
              >
                {canDragFolder && <GripVertical size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />}
                {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                {isCollapsed ? <Folder size={12} color="var(--text-muted)" /> : <FolderOpen size={12} color="var(--text-accent)" />}
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{folder.name}</span>
                <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>{folder.items.length}</span>
              </div>

              {!isCollapsed && (
                <div className="rmx-tree-branch">
                  {folder.items.length === 0 ? (
                    <div style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-dim)' }}>Trống</div>
                  ) : (
                    folder.items.map((item) => {
                      const inRoom = partMap.get(item.address);
                      const isOnlineInRoom = !!inRoom?.online;
                      const isCalling = !!callingIds && (callingIds.has(item.address) || (item.number ? callingIds.has(item.number) : false));
                      const isDroppedInRoom = !!inRoom && !inRoom.online;

                      const isPicked =
                        touchMode &&
                        ((item.kind === 'account' && touchPick?.kind === 'account' && touchPick.number === item.number) ||
                          (item.kind === 'address' && touchPick?.kind === 'address' && touchPick.address === item.address));

                      const canDrag = !!conf?.active && !touchMode && !isOnlineInRoom && !isCalling;

                      return (
                        <div
                          key={item.key}
                          className="rmx-entry-row"
                          draggable={canDrag}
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
                          onClick={() => {
                            if (!touchMode || !conf?.active) return;
                            if (isPicked) {
                              onTouchPick?.(null);
                            } else if (item.kind === 'account' && item.number) {
                              onTouchPick?.({ kind: 'account', number: item.number, label: item.name });
                            } else {
                              onTouchPick?.({ kind: 'address', address: item.address, protocol: item.protocol, label: item.name });
                            }
                          }}
                          style={{
                            cursor: touchMode ? (conf?.active ? 'pointer' : 'default') : canDrag ? 'grab' : 'default',
                            backgroundColor: isPicked ? 'var(--surface-tab-active)' : undefined,
                            outline: isPicked ? '1px solid var(--accent-primary)' : undefined,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                            {canDrag && <GripVertical size={11} color="var(--text-dim)" />}
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                {item.online !== null && <StatusDot state={item.online ? 'online' : 'disconnected'} size={6} />}
                                <span style={{ fontSize: 11.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {item.name}
                                </span>
                                <span className="ops-mono" style={{ fontSize: 9.5, color: 'var(--text-dim)' }}>{item.protocol}</span>
                              </div>
                              <div className="ops-mono" style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.address}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                            {item.entryId && (
                              <>
                                <button
                                  type="button"
                                  disabled={editBusy}
                                  className="ops-icon-btn"
                                  style={{ width: 20, height: 20, border: 'none' }}
                                  title={`Sửa "${item.name}"`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartEdit(item);
                                  }}
                                >
                                  <Pencil size={10} />
                                </button>
                                <button
                                  type="button"
                                  disabled={editBusy}
                                  className="ops-icon-btn"
                                  style={{ width: 20, height: 20, border: 'none', color: 'var(--status-danger)' }}
                                  title={`Xóa "${item.name}"`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDeleteEntry(item.entryId!);
                                  }}
                                >
                                  <Trash2 size={10} />
                                </button>
                              </>
                            )}

                            {isOnlineInRoom ? (
                              <span className="ops-badge ops-badge--emerald">Trong phòng</span>
                            ) : isCalling ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="ops-btn ops-btn--xs ops-btn--sky-soft"
                                  disabled
                                  style={{ opacity: 1, cursor: 'default' }}
                                >
                                  <Loader2 size={10} className="ops-spin" /> Đang gọi
                                </button>
                                {onCancelCalling && (
                                  <button
                                    type="button"
                                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                                    title="Hủy cuộc gọi đang thực hiện"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onCancelCalling(item.number || item.address);
                                    }}
                                  >
                                    <X size={10} /> Hủy
                                  </button>
                                )}
                              </span>
                            ) : isDroppedInRoom ? (
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs ops-btn--amber-soft"
                                disabled={!conf?.active}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (item.kind === 'account' && item.number) onInviteNumber?.(item.number);
                                  else onDialAddress?.(item.address, item.protocol);
                                }}
                              >
                                <RefreshCw size={10} /> Gọi lại
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="ops-btn ops-btn--xs"
                                disabled={!conf?.active}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (item.kind === 'account' && item.number) onInviteNumber?.(item.number);
                                  else onDialAddress?.(item.address, item.protocol);
                                }}
                              >
                                <Phone size={10} /> Gọi
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const DirectoryTreePanel = memo(DirectoryTreePanelComponent);
