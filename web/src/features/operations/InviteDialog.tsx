import { useDeferredValue, useMemo, useState, type FC, type FormEvent } from 'react';
import { CheckCircle2, Loader2, PhoneOutgoing, Search, UserPlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RmxModal } from '@/components/RmxModal';
import { useOpsInfra } from '@/context';
import { useListVirtualizer } from '@/hooks';
import { opsApi } from '@/services';
import type { DirectoryEntry, ParticipantInfo, SharedAddressbook } from '@/types/vinteo';
import { buildAddressBookTree, flattenAddressTree } from '@/utils/addressTree';
import { canonicalCallTargetId, isEphemeralBrowserParticipant, stripProtoPrefix } from '@/utils/participantList';

type DeviceRoomStatus = 'available' | 'disconnected' | 'calling' | 'inRoom';

interface AnnotatedDevice {
  entry: DirectoryEntry;
  num: string;
  status: DeviceRoomStatus;
  canInvite: boolean;
}

const addNormalizedKeys = (target: Set<string>, raw: string): void => {
  const s = String(raw ?? '').trim();
  if (!s) return;
  const bare = stripProtoPrefix(s);
  const canon = canonicalCallTargetId(s);
  target.add(s);
  target.add(s.toLowerCase());
  if (bare) {
    target.add(bare);
    target.add(bare.toLowerCase());
  }
  if (canon) {
    target.add(canon);
    target.add(canon.toLowerCase());
  }
};

const matchesKeySet = (set: ReadonlySet<string>, raw: string): boolean => {
  const s = String(raw ?? '').trim();
  if (!s) return false;
  if (set.has(s) || set.has(s.toLowerCase())) return true;
  const bare = stripProtoPrefix(s);
  if (bare && (set.has(bare) || set.has(bare.toLowerCase()))) return true;
  const canon = canonicalCallTargetId(s);
  return Boolean(canon && (set.has(canon) || set.has(canon.toLowerCase())));
};

export interface InviteDialogProps {
  roomLabel: string;
  directory: DirectoryEntry[];
  parts?: ParticipantInfo[];
  callingIds?: Set<string>;
  sharedAddressbook?: SharedAddressbook;
  onInvite: (numbers: string[]) => Promise<boolean | void> | void;
  onDial: (address: string, protocol: 'SIP' | 'H323', name?: string) => Promise<boolean | void> | void;
  onClose: () => void;
  say?: (msg: string, level?: 'info' | 'warn' | 'error') => void;
}

export const InviteDialog: FC<InviteDialogProps> = ({
  roomLabel,
  directory,
  parts = [],
  callingIds,
  sharedAddressbook,
  onInvite,
  onDial,
  onClose,
  say,
}) => {
  const { t } = useTranslation();
  const { refreshAll } = useOpsInfra();
  const [invTab, setInvTab] = useState<'mcu' | 'direct'>('mcu');
  const [invListTab, setInvListTab] = useState<'all' | 'selected'>('all');
  const [invSearch, setInvSearch] = useState('');
  const [hideInRoom, setHideInRoom] = useState(true);
  const [invPicked, setInvPicked] = useState<string[]>([]);
  const [directAddr, setDirectAddr] = useState('');
  const [directProto, setDirectProto] = useState<'SIP' | 'H323'>('SIP');
  const [saveToAb, setSaveToAb] = useState(false);
  const [directName, setDirectName] = useState('');
  const [directGroupId, setDirectGroupId] = useState('');

  const { onlineSet, callingSet, disconnectedSet } = useMemo(() => {
    const online = new Set<string>();
    const calling = new Set<string>();
    const disconnected = new Set<string>();

    if (callingIds) {
      for (const id of callingIds) addNormalizedKeys(calling, id);
    }

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (isEphemeralBrowserParticipant(p)) continue;
      if (p.online) {
        addNormalizedKeys(online, p.id);
      } else {
        addNormalizedKeys(disconnected, p.id);
      }
    }

    return { onlineSet: online, callingSet: calling, disconnectedSet: disconnected };
  }, [callingIds, parts]);

  const resolveStatus = useMemo(
    () => (rawTarget: string): DeviceRoomStatus => {
      if (matchesKeySet(callingSet, rawTarget)) return 'calling';
      if (matchesKeySet(onlineSet, rawTarget)) return 'inRoom';
      if (matchesKeySet(disconnectedSet, rawTarget)) return 'disconnected';
      return 'available';
    },
    [callingSet, disconnectedSet, onlineSet]
  );

  const {
    annotatedDir,
    inRoomCount,
    callingCount,
    disconnectedCount,
    availableCount,
    canInviteSet,
  } = useMemo(() => {
    let inRoom = 0;
    let calling = 0;
    let disconnected = 0;
    let available = 0;
    const invitable = new Set<string>();
    const invitableRows: AnnotatedDevice[] = [];
    const occupiedRows: AnnotatedDevice[] = [];

    for (let i = 0; i < directory.length; i++) {
      const entry = directory[i];
      const num = String(entry.number);
      const status = resolveStatus(num);
      const canInvite = status === 'available' || status === 'disconnected';
      if (status === 'inRoom') inRoom++;
      else if (status === 'calling') calling++;
      else {
        available++;
        if (status === 'disconnected') disconnected++;
      }
      if (canInvite) {
        invitable.add(num);
        invitableRows.push({ entry, num, status, canInvite });
      } else {
        occupiedRows.push({ entry, num, status, canInvite });
      }
    }

    return {
      annotatedDir: [...invitableRows, ...occupiedRows],
      inRoomCount: inRoom,
      callingCount: calling,
      disconnectedCount: disconnected,
      availableCount: available,
      canInviteSet: invitable,
    };
  }, [directory, resolveStatus]);

  const effectivePicked = useMemo(
    () => invPicked.filter((num) => canInviteSet.has(num)),
    [canInviteSet, invPicked]
  );

  const alreadyInAb = useMemo(() => {
    const addr = directAddr.trim().toLowerCase();
    if (!addr || !sharedAddressbook?.entries?.length) return false;
    return sharedAddressbook.entries.some((entry) => entry.address.trim().toLowerCase() === addr);
  }, [directAddr, sharedAddressbook]);

  const directStatus = useMemo(() => {
    const addr = directAddr.trim();
    return addr ? resolveStatus(addr) : 'available';
  }, [directAddr, resolveStatus]);

  const flatAbGroups = useMemo(() => {
    if (!sharedAddressbook?.groups?.length) return [];
    return flattenAddressTree(buildAddressBookTree(sharedAddressbook.groups, [], '').roots);
  }, [sharedAddressbook]);

  const deferredInvSearch = useDeferredValue(invSearch);

  const invPickedSet = useMemo(() => new Set(effectivePicked), [effectivePicked]);

  const { filteredDir, hiddenMatchCount, filteredInvitableNums } = useMemo(() => {
    const q = deferredInvSearch.trim().toLowerCase();
    const visible: AnnotatedDevice[] = [];
    const invitableNums: string[] = [];
    let hiddenMatches = 0;

    for (let i = 0; i < annotatedDir.length; i++) {
      const item = annotatedDir[i];
      if (invListTab === 'selected' && !(item.canInvite && invPickedSet.has(item.num))) continue;
      if (q && !`${item.entry.name || ''} ${item.num}`.toLowerCase().includes(q)) continue;
      if (invListTab === 'all' && hideInRoom && !item.canInvite) {
        hiddenMatches++;
        continue;
      }
      visible.push(item);
      if (item.canInvite) invitableNums.push(item.num);
    }

    return { filteredDir: visible, hiddenMatchCount: hiddenMatches, filteredInvitableNums: invitableNums };
  }, [annotatedDir, deferredInvSearch, hideInRoom, invListTab, invPickedSet]);

  const allFilteredSelected = useMemo(
    () => filteredInvitableNums.length > 0 && filteredInvitableNums.every((n) => invPickedSet.has(n)),
    [filteredInvitableNums, invPickedSet]
  );

  const {
    containerRef: dirListRef,
    handleScroll: handleDirScroll,
    visibleItems: visibleDir,
    topSpacerHeight: dirTopSpacer,
    bottomSpacerHeight: dirBottomSpacer,
  } = useListVirtualizer(filteredDir, {
    rowHeight: 36,
    threshold: 30,
    resetKey: `${invTab}:${invListTab}:${deferredInvSearch}:${hideInRoom ? '1' : '0'}`,
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (invTab === 'mcu') {
      if (!effectivePicked.length) return;
      const picked = [...effectivePicked];
      setInvPicked([]);
      onClose();
      void onInvite(picked);
      return;
    }

    const addr = directAddr.trim();
    if (!addr || directStatus === 'inRoom' || directStatus === 'calling') return;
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

  const occupiedCount = inRoomCount + callingCount;

  return (
    <RmxModal
      title={
        <>
          <UserPlus size={14} color="var(--icon-emerald)" /> {t('operations.inviteTitle', { room: roomLabel })}
        </>
      }
      ariaLabel={t('operations.inviteAria')}
      width={540}
      onClose={onClose}
      rawContent
    >
      <div className="ops-workbench-tabs">
        <button
          type="button"
          className={`ops-workbench-tab${invTab === 'mcu' ? ' ops-workbench-tab--active' : ''}`}
          onClick={() => setInvTab('mcu')}
        >
          {occupiedCount > 0
            ? t('operations.tabMcuDevicesAvailable', { available: availableCount, total: directory.length })
            : t('operations.tabMcuDevices', { count: directory.length })}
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
                <Search size={12} color="var(--icon-sky)" />
                <input
                  className="ops-bare-input"
                  placeholder={t('operations.searchDevicesPlaceholder')}
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  autoFocus
                />
                {invSearch && (
                  <button
                    type="button"
                    className="ops-search-clear"
                    aria-label={t('operations.clearSearchAria')}
                    onClick={() => setInvSearch('')}
                  >
                    <X size={11} color="var(--icon-red)" />
                  </button>
                )}
              </div>

              {directory.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="ops-badge ops-badge--sky">
                      {t('operations.inviteSummaryAvailable', { count: availableCount })}
                    </span>
                    {inRoomCount > 0 && (
                      <span className="ops-badge ops-badge--emerald">
                        {t('operations.inviteSummaryInRoom', { count: inRoomCount })}
                      </span>
                    )}
                    {callingCount > 0 && (
                      <span className="ops-badge ops-badge--sky">
                        {t('operations.inviteSummaryCalling', { count: callingCount })}
                      </span>
                    )}
                    {disconnectedCount > 0 && (
                      <span className="ops-badge ops-badge--amber">
                        {t('operations.inviteSummaryDisconnected', { count: disconnectedCount })}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <div className="ops-segmented">
                      <button
                        type="button"
                        className={`ops-segmented__btn${invListTab === 'all' ? ' ops-segmented__btn--active' : ''}`}
                        onClick={() => setInvListTab('all')}
                      >
                        {t('operations.inviteTabAll', { count: hideInRoom ? availableCount : directory.length })}
                      </button>
                      <button
                        type="button"
                        className={`ops-segmented__btn${invListTab === 'selected' ? ' ops-segmented__btn--active' : ''}`}
                        onClick={() => setInvListTab('selected')}
                      >
                        {t('operations.inviteTabSelected', { count: effectivePicked.length })}
                      </button>
                    </div>
                    {occupiedCount > 0 && invListTab === 'all' && (
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                          userSelect: 'none',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={hideInRoom}
                          onChange={(e) => setHideInRoom(e.target.checked)}
                        />
                        <span>{t('operations.inviteHideInRoom')}</span>
                      </label>
                    )}
                    {invListTab === 'all' && filteredInvitableNums.length > 0 && (
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs"
                        disabled={allFilteredSelected}
                        onClick={() =>
                          setInvPicked((cur) => Array.from(new Set([...cur, ...filteredInvitableNums])))
                        }
                      >
                        {t('operations.inviteSelectAllFiltered', { count: filteredInvitableNums.length })}
                      </button>
                    )}
                    <button
                      type="button"
                      className="ops-btn ops-btn--xs"
                      disabled={effectivePicked.length === 0}
                      onClick={() => {
                        setInvPicked([]);
                        if (invListTab === 'selected') setInvListTab('all');
                      }}
                    >
                      {t('operations.inviteClearSelection')}
                    </button>
                  </div>
                </div>
              )}

              <div
                ref={dirListRef}
                onScroll={handleDirScroll}
                style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column' }}
              >
                {filteredDir.length === 0 ? (
                  <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <span>
                      {invListTab === 'selected'
                        ? t('operations.inviteEmptySelected')
                        : hiddenMatchCount > 0
                          ? deferredInvSearch.trim()
                            ? t('operations.inviteHiddenSearchMatch', { count: hiddenMatchCount })
                            : t('operations.inviteAllInRoom')
                          : t('operations.noDevices')}
                    </span>
                    {invListTab === 'all' && hiddenMatchCount > 0 && (
                      <button
                        type="button"
                        className="ops-btn ops-btn--xs"
                        onClick={() => setHideInRoom(false)}
                      >
                        {t('operations.inviteShowInRoomBtn')}
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {dirTopSpacer > 0 && (
                      <div style={{ height: dirTopSpacer, flexShrink: 0 }} aria-hidden="true" />
                    )}
                    {visibleDir.map(({ entry: d, num, status, canInvite }) => {
                      const checked = canInvite && invPickedSet.has(num);
                      return (
                        <label
                          key={num}
                          className="rmx-entry-row"
                          style={{
                            cursor: canInvite ? 'pointer' : 'default',
                            opacity: canInvite ? 1 : 0.68,
                            justifyContent: 'flex-start',
                            gap: 8,
                            height: 36,
                            minHeight: 36,
                            flexShrink: 0,
                            overflow: 'hidden',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!canInvite}
                            onChange={() => {
                              if (!canInvite) return;
                              setInvPicked((cur) => (checked ? cur.filter((x) => x !== num) : [...cur, num]));
                            }}
                          />
                          <span style={{ fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {d.name || num}
                          </span>
                          <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                            {num}
                          </span>
                          <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            {status === 'inRoom' && (
                              <span className="ops-badge ops-badge--emerald" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <CheckCircle2 size={10} />
                                {t('operations.inviteBadgeInRoom')}
                              </span>
                            )}
                            {status === 'calling' && (
                              <span className="ops-badge ops-badge--sky" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <Loader2 size={10} className="ops-spin" color="var(--icon-sky)" />
                                {t('operations.inviteBadgeCalling')}
                              </span>
                            )}
                            {status === 'disconnected' && (
                              <span className="ops-badge ops-badge--amber">
                                {t('operations.inviteBadgeDisconnected')}
                              </span>
                            )}
                            <span className="ops-badge">{d.protocol || 'H323'}</span>
                          </span>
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
              {directStatus === 'inRoom' && (
                <div style={{ fontSize: 11.5, color: 'var(--badge-emerald-text)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={12} color="var(--icon-emerald)" />
                  <span>{t('operations.directAlreadyInRoom')}</span>
                </div>
              )}
              {directStatus === 'calling' && (
                <div style={{ fontSize: 11.5, color: 'var(--badge-sky-text)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Loader2 size={12} className="ops-spin" color="var(--icon-sky)" />
                  <span>{t('operations.directAlreadyCalling')}</span>
                </div>
              )}
              {directStatus === 'disconnected' && (
                <div style={{ fontSize: 11.5, color: 'var(--badge-amber-text)' }}>
                  {t('operations.directDisconnectedInRoom')}
                </div>
              )}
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
            disabled={
              invTab === 'mcu'
                ? effectivePicked.length === 0
                : !directAddr.trim() || directStatus === 'inRoom' || directStatus === 'calling'
            }
          >
            <PhoneOutgoing size={13} />{' '}
            {invTab === 'mcu'
              ? t('operations.inviteSelectedBtn', { count: effectivePicked.length })
              : t('operations.dialNowBtn')}
          </button>
        </div>
      </form>
    </RmxModal>
  );
};
