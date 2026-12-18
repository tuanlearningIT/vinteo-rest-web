import { useDeferredValue, useEffect, useMemo, useState, type FC, type FormEvent } from 'react';
import { PhoneOutgoing, Search, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { useOpsInfra } from '@/context';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type { DirectoryEntry, SharedAddressbook } from '@/types/vinteo';
import { buildAddressBookTree, flattenAddressTree } from '@/utils/addressTree';

export interface InviteDialogProps {
  roomLabel: string;
  directory: DirectoryEntry[];
  sharedAddressbook?: SharedAddressbook;
  onInvite: (numbers: string[]) => Promise<boolean | void> | void;
  onDial: (address: string, protocol: 'SIP' | 'H323', name?: string) => Promise<boolean | void> | void;
  onClose: () => void;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const InviteDialog: FC<InviteDialogProps> = ({
  roomLabel,
  directory,
  sharedAddressbook,
  onInvite,
  onDial,
  onClose,
  say,
}) => {
  const { t } = useTranslation();
  const { refreshAll } = useOpsInfra();
  const [invTab, setInvTab] = useState<'mcu' | 'direct'>('mcu');
  const [invSearch, setInvSearch] = useState('');
  const [invPicked, setInvPicked] = useState<string[]>([]);
  const [directAddr, setDirectAddr] = useState('');
  const [directProto, setDirectProto] = useState<'SIP' | 'H323'>('SIP');
  const [saveToAb, setSaveToAb] = useState(false);
  const [directName, setDirectName] = useState('');
  const [directGroupId, setDirectGroupId] = useState('');

  const alreadyInAb = useMemo(() => {
    const addr = directAddr.trim().toLowerCase();
    if (!addr || !sharedAddressbook?.entries?.length) return false;
    return sharedAddressbook.entries.some((entry) => entry.address.trim().toLowerCase() === addr);
  }, [directAddr, sharedAddressbook]);

  const flatAbGroups = useMemo(() => {
    if (!sharedAddressbook?.groups?.length) return [];
    return flattenAddressTree(buildAddressBookTree(sharedAddressbook.groups, [], '').roots);
  }, [sharedAddressbook]);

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
    resetKey: `${invTab}:${deferredInvSearch}`,
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (invTab === 'mcu') {
      if (!invPicked.length) return;
      const picked = [...invPicked];
      setInvPicked([]);
      onClose();
      void onInvite(picked);
      return;
    }

    const addr = directAddr.trim();
    if (!addr) return;
    const proto = directProto;
    const entryName = directName.trim() || addr;
    const resolvedGroupId = directGroupId || flatAbGroups[0]?.group.id || '';
    const shouldSave = saveToAb && !alreadyInAb && Boolean(resolvedGroupId);

    setDirectAddr('');
    setDirectName('');
    onClose();

    if (shouldSave) {
      void opsApi
        .saveAddressEntry({
          name: entryName,
          address: addr,
          protocol: proto,
          groupId: resolvedGroupId,
        })
        .then(async () => {
          await refreshAll();
          say?.(t('operations.directSavedToast', { name: entryName }));
        })
        .catch(() => {
          // Do not interrupt active call if saving to address book fails
        });
    }

    void onDial(addr, proto, entryName);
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
              {alreadyInAb ? (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t('operations.directAlreadyInAb')}
                </div>
              ) : flatAbGroups.length > 0 ? (
                <>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', alignSelf: 'flex-start' }}>
                    <input
                      type="checkbox"
                      checked={saveToAb}
                      onChange={(e) => setSaveToAb(e.target.checked)}
                    />
                    <span>{t('operations.directSaveToAbLabel')}</span>
                  </label>
                  {saveToAb && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <input
                        className="ops-input ops-input--sm"
                        placeholder={t('operations.directNamePlaceholder')}
                        value={directName}
                        onChange={(e) => setDirectName(e.target.value)}
                      />
                      <select
                        className="ops-select ops-select--sm"
                        value={directGroupId || flatAbGroups[0].group.id}
                        onChange={(e) => setDirectGroupId(e.target.value)}
                      >
                        {flatAbGroups.map((n) => (
                          <option key={n.group.id} value={n.group.id}>
                            {'\u00A0\u00A0'.repeat(n.depth)}
                            {n.group.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          </div>

          <div className="rmx-modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ops-btn ops-btn--sm" onClick={onClose}>{t('common.cancel')}</button>
            <button
              type="submit"
              className="ops-btn ops-btn--sm ops-btn--primary"
              disabled={invTab === 'mcu' ? invPicked.length === 0 : !directAddr.trim()}
            >
              <PhoneOutgoing size={13} />{' '}
              {invTab === 'mcu'
                ? t('operations.inviteSelectedBtn', { count: invPicked.length })
                : t('operations.dialNowBtn')}
            </button>
          </div>
        </form>
    </RmxModal>
  );
};
