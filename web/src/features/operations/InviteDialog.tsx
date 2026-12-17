import { useDeferredValue, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import { Loader2, PhoneOutgoing, Search, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { useListVirtualizer } from '@/hooks';
import type { DirectoryEntry } from '@/types/vinteo';

export interface InviteDialogProps {
  roomLabel: string;
  directory: DirectoryEntry[];
  onInvite: (numbers: string[]) => Promise<boolean | void>;
  onDial: (address: string, protocol: 'SIP' | 'H323') => Promise<boolean | void>;
  onClose: () => void;
}

export const InviteDialog: FC<InviteDialogProps> = ({ roomLabel, directory, onInvite, onDial, onClose }) => {
  const { t } = useTranslation();
  const [invTab, setInvTab] = useState<'mcu' | 'direct'>('mcu');
  const [invSearch, setInvSearch] = useState('');
  const [invPicked, setInvPicked] = useState<string[]>([]);
  const [directAddr, setDirectAddr] = useState('');
  const [directProto, setDirectProto] = useState<'SIP' | 'H323'>('SIP');
  const [submitting, setSubmitting] = useState(false);

  const deferredInvSearch = useDeferredValue(invSearch);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filteredDir = useMemo(() => {
    const q = deferredInvSearch.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter((d) => `${d.name || ''} ${d.number || ''}`.toLowerCase().includes(q));
  }, [directory, deferredInvSearch]);

  const invPickedSet = useMemo(() => new Set(invPicked), [invPicked]);

  const {
    containerRef: dirListRef,
    handleScroll: handleDirScroll,
    visibleItems: visibleDir,
    topSpacerHeight: dirTopSpacer,
    bottomSpacerHeight: dirBottomSpacer,
  } = useListVirtualizer(filteredDir, {
    rowHeight: 36,
    threshold: 30,
    resetKey: deferredInvSearch,
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (invTab === 'mcu') {
      if (!invPicked.length) return;
      setSubmitting(true);
      try {
        const ok = await onInvite(invPicked);
        if (ok !== false) {
          setInvPicked([]);
          onClose();
        }
      } finally {
        setSubmitting(false);
      }
    } else {
      if (!directAddr.trim()) return;
      setSubmitting(true);
      try {
        const ok = await onDial(directAddr.trim(), directProto);
        if (ok !== false) {
          setDirectAddr('');
          onClose();
        }
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <RmxModal
      title={
        <>
          <UserPlus size={14} /> {t('operations.inviteTitle', { room: roomLabel })}
        </>
      }
      ariaLabel={t('operations.inviteAria')}
      width={520}
      closeOnBackdrop
      onClose={onClose}
      rawContent
    >
      <div className="ops-workbench-tabs">
          <button
            type="button"
            className={`ops-workbench-tab${invTab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setInvTab('mcu')}
          >
            {t('operations.tabMcuDevices', { count: directory.length })}
          </button>
          <button
            type="button"
            className={`ops-workbench-tab${invTab === 'direct' ? ' ops-workbench-tab--active' : ''}`}
            onClick={() => setInvTab('direct')}
          >
            {t('operations.tabDirectDial')}
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="rmx-modal-body" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {invTab === 'mcu' ? (
            <>
              <div className="ops-search-box" style={{ height: 28 }}>
                <Search size={12} color="var(--text-dim)" />
                <input
                  className="ops-bare-input"
                  placeholder={t('operations.searchDevicesPlaceholder')}
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  autoFocus
                />
              </div>
              <div
                ref={dirListRef}
                onScroll={handleDirScroll}
                style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column' }}
              >
                {filteredDir.length === 0 ? (
                  <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                    {t('operations.noDevices')}
                  </div>
                ) : (
                  <>
                    {dirTopSpacer > 0 && (
                      <div style={{ height: dirTopSpacer, flexShrink: 0 }} aria-hidden="true" />
                    )}
                    {visibleDir.map((d) => {
                      const num = String(d.number);
                      const checked = invPickedSet.has(num);
                      return (
                        <label
                          key={num}
                          className="rmx-entry-row"
                          style={{ cursor: 'pointer', justifyContent: 'flex-start', gap: 8, height: 36, minHeight: 36, flexShrink: 0, overflow: 'hidden' }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setInvPicked((cur) => (checked ? cur.filter((x) => x !== num) : [...cur, num]))}
                          />
                          <span style={{ fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name || num}</span>
                          <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>{num}</span>
                          <span className="ops-badge" style={{ marginLeft: 'auto', flexShrink: 0 }}>{d.protocol || 'H323'}</span>
                        </label>
                      );
                    })}
                    {dirBottomSpacer > 0 && (
                      <div style={{ height: dirBottomSpacer, flexShrink: 0 }} aria-hidden="true" />
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="ops-input"
                style={{ flex: 1 }}
                placeholder={t('operations.directAddrPlaceholder')}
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

          </div>

          <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ops-btn ops-btn--sm" disabled={submitting} onClick={onClose}>{t('common.cancel')}</button>
            <button
              type="submit"
              className="ops-btn ops-btn--sm ops-btn--primary"
              disabled={submitting || (invTab === 'mcu' ? invPicked.length === 0 : !directAddr.trim())}
            >
              {submitting ? <Loader2 size={13} className="ops-spin" /> : <PhoneOutgoing size={13} />}{' '}
              {submitting
                ? t('operations.callingBtn')
                : invTab === 'mcu'
                  ? t('operations.inviteSelectedBtn', { count: invPicked.length })
                  : t('operations.dialNowBtn')}
            </button>
          </div>
        </form>
    </RmxModal>
  );
};
