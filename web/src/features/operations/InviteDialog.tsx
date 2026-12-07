import { useEffect, useState, type FC, type FormEvent } from 'react';
import { PhoneOutgoing, Search, UserPlus, X } from 'lucide-react';
import type { DirectoryEntry } from '@/types/vinteo';

export interface InviteDialogProps {
  roomLabel: string;
  directory: DirectoryEntry[];
  onInvite: (numbers: string[]) => Promise<boolean | void>;
  onDial: (address: string, protocol: 'SIP' | 'H323') => Promise<boolean | void>;
  onClose: () => void;
}

export const InviteDialog: FC<InviteDialogProps> = ({ roomLabel, directory, onInvite, onDial, onClose }) => {
  const [invTab, setInvTab] = useState<'mcu' | 'direct'>('mcu');
  const [invSearch, setInvSearch] = useState('');
  const [invPicked, setInvPicked] = useState<string[]>([]);
  const [directAddr, setDirectAddr] = useState('');
  const [directProto, setDirectProto] = useState<'SIP' | 'H323'>('SIP');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filteredDir = directory.filter((d) => {
    const q = invSearch.trim().toLowerCase();
    if (!q) return true;
    return `${d.name || ''} ${d.number || ''}`.toLowerCase().includes(q);
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (invTab === 'mcu') {
      if (!invPicked.length) return;
      const ok = await onInvite(invPicked);
      if (ok !== false) {
        setInvPicked([]);
        onClose();
      }
    } else {
      if (!directAddr.trim()) return;
      const ok = await onDial(directAddr.trim(), directProto);
      if (ok !== false) {
        setDirectAddr('');
        onClose();
      }
    }
  };

  return (
    <div className="ops-modal-overlay" role="dialog" aria-modal="true" aria-label="Mời điểm cầu" onClick={onClose}>
      <div className="ops-panel" style={{ width: 520, maxWidth: '94vw', overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        <div className="rmx-pane-header" style={{ height: 36, padding: '0 12px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <UserPlus size={14} /> Mời điểm cầu vào phòng {roomLabel}
          </span>
          <button type="button" className="ops-btn ops-btn--xs ops-btn--ghost" onClick={onClose} aria-label="Đóng">
            <X size={14} />
          </button>
        </div>

        <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${invTab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setInvTab('mcu')}
          >
            Thiết bị Vinteo MCU ({directory.length})
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${invTab === 'direct' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setInvTab('direct')}
          >
            Gọi trực tiếp (IP / SIP / H.323)
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {invTab === 'mcu' ? (
            <>
              <div className="ops-search-box" style={{ height: 28 }}>
                <Search size={12} color="var(--text-dim)" />
                <input
                  className="ops-bare-input"
                  placeholder="Tìm thiết bị theo tên hoặc số..."
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border-subtle)' }}>
                {filteredDir.length === 0 ? (
                  <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                    Không có thiết bị nào.
                  </div>
                ) : (
                  filteredDir.map((d) => {
                    const num = String(d.number);
                    const checked = invPicked.includes(num);
                    return (
                      <label key={num} className="rmx-entry-row" style={{ cursor: 'pointer', justifyContent: 'flex-start', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setInvPicked((cur) => (checked ? cur.filter((x) => x !== num) : [...cur, num]))}
                        />
                        <span style={{ fontWeight: 600, fontSize: 12 }}>{d.name || num}</span>
                        <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{num}</span>
                        <span className="ops-badge" style={{ marginLeft: 'auto' }}>{d.protocol || 'H323'}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="ops-input"
                style={{ flex: 1 }}
                placeholder="VD: 192.168.100.94 hoặc room@domain.vn"
                value={directAddr}
                onChange={(e) => setDirectAddr(e.target.value)}
                autoFocus
              />
              <select className="ops-select" value={directProto} onChange={(e) => setDirectProto(e.target.value as 'SIP' | 'H323')}>
                <option value="SIP">SIP</option>
                <option value="H323">H.323</option>
              </select>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>Hủy</button>
            <button
              type="submit"
              className="ops-btn ops-btn--sm ops-btn--primary"
              disabled={invTab === 'mcu' ? invPicked.length === 0 : !directAddr.trim()}
            >
              <PhoneOutgoing size={13} /> {invTab === 'mcu' ? `Gọi mời (${invPicked.length})` : 'Gọi ngay'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
