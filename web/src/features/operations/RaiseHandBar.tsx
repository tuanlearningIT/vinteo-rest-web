import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Hand, Search, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useListVirtualizer } from '@/hooks';
import { Z_INDEX } from '@/styles/zIndex';
import type { ParticipantInfo } from '@/types/vinteo';

const MAX_INLINE_CHIPS = 4;

export interface RaiseHandBarProps {
  raisedHands: ParticipantInfo[];
  onGiveFloor: (id: string) => void;
  onDismissFloor: (ids: string[]) => void;
}

const RaiseHandBarComponent: FC<RaiseHandBarProps> = ({
  raisedHands,
  onGiveFloor,
  onDismissFloor,
}) => {
  const { t } = useTranslation();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const count = raisedHands.length;
  const overflowCount = Math.max(0, count - MAX_INLINE_CHIPS);
  const inlineHands = useMemo(() => raisedHands.slice(0, MAX_INLINE_CHIPS), [raisedHands]);

  const effectiveOpen = popoverOpen && count > 0;

  useEffect(() => {
    if (!effectiveOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target;
      if (
        t instanceof Node &&
        !triggerRef.current?.contains(t) &&
        !popoverRef.current?.contains(t)
      ) {
        setPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    const onResize = () => setPopoverOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [effectiveOpen]);

  const filteredHands = useMemo(() => {
    if (!effectiveOpen) return [];
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return raisedHands;
    const out: ParticipantInfo[] = [];
    for (let i = 0; i < raisedHands.length; i++) {
      const p = raisedHands[i];
      if ((p.name || '').toLowerCase().includes(q) || String(p.id).toLowerCase().includes(q)) {
        out.push(p);
      }
    }
    return out;
  }, [effectiveOpen, deferredSearch, raisedHands]);

  const {
    containerRef: popoverListRef,
    isVirtualized: popoverVirtualized,
    handleScroll: handlePopoverScroll,
    visibleItems: visiblePopoverRows,
    topSpacerHeight: popoverTopPad,
    bottomSpacerHeight: popoverBottomPad,
  } = useListVirtualizer(filteredHands, {
    rowHeight: 34,
    threshold: 25,
    resetKey: `${effectiveOpen ? '1' : '0'}:${deferredSearch}`,
  });

  if (count === 0) return null;

  const togglePopover = () => {
    if (effectiveOpen) {
      setPopoverOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 340;
      const maxLeft = Math.max(8, window.innerWidth - width - 12);
      setPopoverPos({
        top: Math.min(window.innerHeight - 120, rect.bottom + 4),
        left: Math.max(8, Math.min(rect.left, maxLeft)),
      });
    }
    setSearch('');
    setPopoverOpen(true);
  };

  const handleDismissAll = () => {
    onDismissFloor(raisedHands.map((p) => p.id));
    setPopoverOpen(false);
  };

  return (
    <div
      className="ops-panel"
      data-testid="raise-hand-bar"
      style={{
        padding: '4px 8px',
        minHeight: 32,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        rowGap: 4,
        columnGap: 6,
        backgroundColor: 'var(--raised-banner-bg)',
        borderTop: 'none',
        borderLeft: 'none',
        borderRight: 'none',
        borderBottom: '1px solid var(--border-default)',
        boxShadow: 'none',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          fontSize: 11.5,
          fontWeight: 600,
          color: 'var(--text-primary)',
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}
      >
        <Hand size={13} color="var(--icon-amber)" /> {t('operations.raiseHandTitle', { count })}
      </span>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 4,
          minWidth: 0,
          flex: '1 1 140px',
        }}
      >
        {inlineHands.map((p) => {
          const label = p.name || p.id;
          return (
            <div
              key={p.id}
              data-testid={`raise-hand-chip-${p.id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'stretch',
                flexShrink: 1,
                minWidth: 0,
                maxWidth: 160,
              }}
            >
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                style={{
                  borderTopRightRadius: 0,
                  borderBottomRightRadius: 0,
                  borderRight: 'none',
                  borderColor: 'var(--border-default)',
                  backgroundColor: 'var(--surface-panel)',
                  color: 'var(--text-primary)',
                  justifyContent: 'flex-start',
                  minWidth: 0,
                  maxWidth: 138,
                  paddingRight: 6,
                }}
                title={t('operations.raiseHandChipTitle', { name: label })}
                onClick={() => onGiveFloor(p.id)}
              >
                <Hand size={10} color="var(--icon-amber)" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                  {label}
                </span>
              </button>
              <button
                type="button"
                className="ops-btn ops-btn--xs"
                style={{
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  borderColor: 'var(--border-default)',
                  borderLeft: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--surface-panel)',
                  color: 'var(--text-muted)',
                  padding: '0 5px',
                  minWidth: 20,
                  flexShrink: 0,
                  justifyContent: 'center',
                }}
                aria-label={t('operations.raiseHandDismissAria', { name: label })}
                title={t('operations.raiseHandDismissAria', { name: label })}
                onClick={() => onDismissFloor([p.id])}
              >
                <X size={10} />
              </button>
            </div>
          );
        })}
      </div>

      {(overflowCount > 0 || count > 1) && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
            marginLeft: 'auto',
            maxWidth: '100%',
            flexWrap: 'wrap',
          }}
        >
          {overflowCount > 0 && (
            <button
              ref={triggerRef}
              type="button"
              className="ops-btn ops-btn--xs"
              data-testid="raise-hand-overflow-btn"
              aria-haspopup="dialog"
              aria-expanded={effectiveOpen}
              style={{
                flexShrink: 0,
                fontWeight: 600,
                color: 'var(--text-secondary)',
                borderColor: 'var(--border-default)',
                backgroundColor: 'var(--surface-panel)',
                gap: 3,
              }}
              onClick={togglePopover}
              title={t('operations.raiseHandMoreTitle', { count })}
            >
              <span>{t('operations.raiseHandMore', { count: overflowCount })}</span>
              <ChevronDown size={11} />
            </button>
          )}

          {count > 1 && (
            <button
              type="button"
              className="ops-btn ops-btn--xs ops-btn--ghost"
              style={{
                flexShrink: 0,
                color: 'var(--text-secondary)',
                padding: '0 6px',
                gap: 4,
                fontWeight: 600,
              }}
              title={t('operations.raiseHandClearAllTitle')}
              onClick={handleDismissAll}
            >
              <Trash2 size={11} color="var(--icon-red)" />
              <span>{t('operations.raiseHandClearAll')}</span>
            </button>
          )}
        </div>
      )}

      {effectiveOpen &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={t('operations.raiseHandPopoverAria')}
            data-testid="raise-hand-popover"
            className="ops-popover"
            style={{
              position: 'fixed',
              top: popoverPos.top,
              left: popoverPos.left,
              width: 'min(340px, calc(100vw - 16px))',
              maxHeight: 380,
              zIndex: Z_INDEX.popover,
              display: 'flex',
              flexDirection: 'column',
              padding: 8,
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                <Hand size={13} color="var(--icon-amber)" />
                {t('operations.raiseHandPopoverTitle', { count })}
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="ops-btn ops-btn--xs ops-btn--red-soft"
                  onClick={handleDismissAll}
                >
                  <Trash2 size={10} /> {t('operations.raiseHandClearAll')}
                </button>
                <button
                  type="button"
                  className="ops-icon-btn"
                  style={{ width: 22, height: 22 }}
                  aria-label={t('operations.raiseHandCloseAria')}
                  onClick={() => setPopoverOpen(false)}
                >
                  <X size={12} color="var(--icon-red)" />
                </button>
              </div>
            </div>

            <div className="ops-search-box" style={{ height: 26, flexShrink: 0 }}>
              <Search size={12} color="var(--icon-sky)" />
              <input
                className="ops-bare-input"
                style={{ fontSize: 11.5 }}
                placeholder={t('operations.raiseHandSearchPlaceholder', { count })}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
              />
              {search && (
                <button type="button" className="ops-search-clear" onClick={() => setSearch('')}>
                  <X size={11} />
                </button>
              )}
            </div>

            <div
              ref={popoverListRef}
              onScroll={popoverVirtualized ? handlePopoverScroll : undefined}
              style={{
                flex: 1,
                minHeight: 0,
                maxHeight: 260,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                paddingRight: 2,
              }}
            >
              {filteredHands.length === 0 ? (
                <div style={{ padding: 14, textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {t('operations.raiseHandNoMatch')}
                </div>
              ) : (
                <>
                  {popoverTopPad > 0 && <div style={{ height: popoverTopPad, flexShrink: 0 }} aria-hidden="true" />}
                  {visiblePopoverRows.map((p) => {
                    const label = p.name || p.id;
                    return (
                      <div key={p.id} style={{ height: 34, paddingBottom: 4, flexShrink: 0, boxSizing: 'border-box' }}>
                        <div
                          style={{
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            padding: '0 6px',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px solid var(--border-subtle)',
                            backgroundColor: 'var(--surface-panel-alt)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => onGiveFloor(p.id)}
                            title={t('operations.raiseHandChipTitle', { name: label })}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              border: 'none',
                              background: 'transparent',
                              padding: 0,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              cursor: 'pointer',
                              textAlign: 'left',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <Hand size={11} color="var(--icon-amber)" style={{ flexShrink: 0 }} />
                            <span
                              style={{ fontSize: 11.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              title={label}
                            >
                              {label}
                            </span>
                            <span className="ops-mono" style={{ fontSize: 10, color: 'var(--text-dim)', flexShrink: 0 }}>
                              {p.id}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="ops-icon-btn"
                            style={{ width: 20, height: 20, flexShrink: 0 }}
                            aria-label={t('operations.raiseHandDismissAria', { name: label })}
                            title={t('operations.raiseHandDismissAria', { name: label })}
                            onClick={() => onDismissFloor([p.id])}
                          >
                            <X size={11} color="var(--icon-red)" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {popoverBottomPad > 0 && <div style={{ height: popoverBottomPad, flexShrink: 0 }} aria-hidden="true" />}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export const RaiseHandBar = memo(RaiseHandBarComponent);
