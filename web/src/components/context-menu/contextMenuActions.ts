import { createElement, type ComponentType } from 'react';
import {
  ArrowLeftRight,
  CalendarPlus,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderInput,
  FolderPlus,
  GraduationCap,
  Info,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  PhoneCall,
  PhoneOff,
  PhoneOutgoing,
  Pin,
  PinOff,
  Play,
  PowerOff,
  Presentation,
  ScreenShareOff,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Type,
  Unlock,
  Upload,
  User,
  UserMinus,
  UserPlus,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import i18n from '@/i18n';
import type { AddressEntry, AddressGroup, ConferenceSummary, ParticipantInfo, ScheduleItem, TemplateItem } from '@/types/vinteo';
import type { ContextMenuItem } from './contextMenuTypes';

const C_ACCENT = 'var(--icon-sky)';
const C_SUCCESS = 'var(--icon-emerald)';
const C_WARN = 'var(--icon-amber)';
const C_DANGER = 'var(--icon-red)';
const C_INDIGO = 'var(--icon-indigo)';
const C_TEAL = 'var(--icon-teal)';
const C_MUTED = 'var(--icon-amber)';

const ic = (Icon: ComponentType<{ size?: number; color?: string }>, color = C_MUTED) =>
  createElement(Icon, { size: 13, color });

export interface CalendarEventMenuFlags {
  isCompleted: boolean;
  canOpenNow: boolean;
  canExtend: boolean;
  canOpenOpsConsole: boolean;
}

export function resolveCalendarEventMenuFlags(
  status: string,
  vmrAlias?: string
): CalendarEventMenuFlags {
  const isCompleted = status === 'ended' || status === 'cancelled';
  return {
    isCompleted,
    canOpenNow: !isCompleted && status !== 'live',
    canExtend: !isCompleted,
    canOpenOpsConsole: Boolean(vmrAlias?.trim()) && status !== 'cancelled',
  };
}

export interface ConferenceMenuCallbacks {
  isOpened?: boolean;
  onToggleOpen?: () => void;
  onCopyAlias: () => void;
  onOpenInfo?: () => void;
  onStartStop: (on: boolean) => void;
  onLockToggle: (locked: boolean) => void;
  onOpenBannerOverlay: () => void;
  onOpenSettings: () => void;
  onDelete: () => void;
}

export function buildConferenceMenuItems(conf: ConferenceSummary, cb: ConferenceMenuCallbacks): ContextMenuItem[] {
  const isActive = !!conf.active;
  return [
    {
      id: 'conf-copy',
      label: i18n.t('contextMenu.conf.copyAlias'),
      icon: ic(Copy, C_INDIGO),
      disabled: !conf.number && !conf.id,
      onSelect: cb.onCopyAlias,
    },
    ...(cb.onOpenInfo
      ? [
          {
            id: 'conf-info',
            label: i18n.t('contextMenu.conf.info'),
            icon: ic(Info, C_ACCENT),
            onSelect: cb.onOpenInfo,
          },
        ]
      : []),
    {
      id: 'conf-power',
      label: isActive ? i18n.t('contextMenu.conf.terminate') : i18n.t('contextMenu.conf.start'),
      icon: ic(isActive ? PowerOff : Play, isActive ? C_DANGER : C_SUCCESS),
      dividerBefore: true,
      onSelect: () => cb.onStartStop(!isActive),
    },
    {
      id: 'conf-lock',
      label: conf.locked ? i18n.t('contextMenu.conf.unlock') : i18n.t('contextMenu.conf.lock'),
      icon: ic(conf.locked ? Unlock : Lock, conf.locked ? C_SUCCESS : C_WARN),
      disabled: !isActive,
      onSelect: () => cb.onLockToggle(!conf.locked),
    },
    {
      id: 'conf-banner',
      label: i18n.t('contextMenu.conf.bannerOverlay'),
      icon: ic(MessageSquare, C_TEAL),
      disabled: !isActive,
      onSelect: cb.onOpenBannerOverlay,
    },
    {
      id: 'conf-settings',
      label: i18n.t('contextMenu.conf.settings'),
      icon: ic(SlidersHorizontal, C_INDIGO),
      dividerBefore: true,
      onSelect: cb.onOpenSettings,
    },
    {
      id: 'conf-delete',
      label: i18n.t('contextMenu.conf.delete'),
      icon: ic(Trash2, C_DANGER),
      danger: true,
      disabled: isActive,
      onSelect: cb.onDelete,
    },
  ];
}

export interface ParticipantMenuCallbacks {
  canStagePin?: boolean;
  onCall: () => void;
  onDisconnect: () => void;
  onRemove: () => void;
  onMic: (on: boolean) => void;
  onBlockMic: (blocked: boolean) => void;
  onCamera: (on: boolean) => void;
  onSetLecturer: (on: boolean) => void;
  onPresentation: (on: boolean) => void;
  onSetRole: (role: 'chair' | 'participant') => void;
  onPinToStage: () => void;
  onUnpinFromStage: () => void;
  onViewProperties: () => void;
  onToggleHidden?: (hide: boolean) => void;
  onShowTiter?: () => void;
  onOpenAdvanced?: () => void;
}

export function buildParticipantMenuItems(
  selected: ParticipantInfo[],
  pinnedIds: Set<string>,
  cb: ParticipantMenuCallbacks
): ContextMenuItem[] {
  const count = selected.length;
  const none = count === 0;
  const single = count === 1 ? selected[0] : null;
  const onlineList = selected.filter((p) => p.online);
  const offlineList = selected.filter((p) => !p.online);
  const hasOnline = onlineList.length > 0;
  const hasOffline = offlineList.length > 0;

  // Contextual toggle state: show a single applicable action when uniform, or both enabled on mixed multi-select
  const micOnCount = onlineList.filter((p) => p.media?.mic !== false).length;
  const micOffCount = onlineList.length - micOnCount;
  const micBlockedCount = onlineList.filter((p) => p.media?.micBlocked === true).length;
  const micUnblockedCount = onlineList.length - micBlockedCount;
  const camOnCount = onlineList.filter((p) => p.media?.camera !== false).length;
  const camOffCount = onlineList.length - camOnCount;

  const hasPresenting = onlineList.some((p) => p.presenting);
  const chairCount = onlineList.filter((p) => p.role === 'chair' || p.isModerator).length;
  const participantRoleCount = onlineList.length - chairCount;
  const hasPinned = selected.some((p) => pinnedIds.has(String(p.id)));
  const hiddenCount = onlineList.filter((p) => p.hidden).length;
  const visibleCount = onlineList.length - hiddenCount;

  const suffix = (n: number) => (count > 1 ? ` (${n})` : '');
  const items: ContextMenuItem[] = [];

  // 1. Connection
  if (none) {
    items.push({
      id: 'part-call',
      label: i18n.t('contextMenu.part.dialOut', { suffix: '' }),
      icon: ic(PhoneCall, C_SUCCESS),
      disabled: true,
      onSelect: cb.onCall,
    });
  } else {
    if (hasOffline) {
      items.push({
        id: 'part-call',
        label: i18n.t('contextMenu.part.dialOut', { suffix: suffix(offlineList.length) }),
        icon: ic(PhoneCall, C_SUCCESS),
        onSelect: cb.onCall,
      });
    }
    if (hasOnline) {
      items.push({
        id: 'part-disconnect',
        label: i18n.t('contextMenu.part.disconnect', { suffix: suffix(onlineList.length) }),
        icon: ic(PhoneOff, C_WARN),
        onSelect: cb.onDisconnect,
      });
    }
  }
  items.push({
    id: 'part-remove',
    label: i18n.t('contextMenu.part.remove', { suffix: suffix(count) }),
    icon: ic(Trash2, C_DANGER),
    danger: true,
    disabled: none,
    onSelect: cb.onRemove,
  });

  // 2. Media
  const mediaStartIdx = items.length;
  if (!hasOnline) {
    items.push(
      {
        id: 'part-mute',
        label: i18n.t('contextMenu.part.mute', { suffix: '' }),
        icon: ic(MicOff, C_DANGER),
        disabled: true,
        onSelect: () => cb.onMic(false),
      },
      {
        id: 'part-block-mic',
        label: i18n.t('contextMenu.part.blockMic', { suffix: '' }),
        icon: ic(VolumeX, C_WARN),
        disabled: true,
        onSelect: () => cb.onBlockMic(true),
      },
      {
        id: 'part-cam-off',
        label: i18n.t('contextMenu.part.camOff', { suffix: '' }),
        icon: ic(VideoOff, C_DANGER),
        disabled: true,
        onSelect: () => cb.onCamera(false),
      }
    );
  } else {
    if (micOnCount > 0) {
      items.push({
        id: 'part-mute',
        label: i18n.t('contextMenu.part.mute', { suffix: suffix(micOnCount) }),
        icon: ic(MicOff, C_DANGER),
        onSelect: () => cb.onMic(false),
      });
    }
    if (micOffCount > 0) {
      items.push({
        id: 'part-unmute',
        label: i18n.t('contextMenu.part.unmute', { suffix: suffix(micOffCount) }),
        icon: ic(Mic, C_SUCCESS),
        onSelect: () => cb.onMic(true),
      });
    }

    if (micUnblockedCount > 0) {
      items.push({
        id: 'part-block-mic',
        label: i18n.t('contextMenu.part.blockMic', { suffix: suffix(micUnblockedCount) }),
        icon: ic(VolumeX, C_WARN),
        onSelect: () => cb.onBlockMic(true),
      });
    }
    if (micBlockedCount > 0) {
      items.push({
        id: 'part-unblock-mic',
        label: i18n.t('contextMenu.part.unblockMic', { suffix: suffix(micBlockedCount) }),
        icon: ic(Volume2, C_SUCCESS),
        onSelect: () => cb.onBlockMic(false),
      });
    }

    if (camOnCount > 0) {
      items.push({
        id: 'part-cam-off',
        label: i18n.t('contextMenu.part.camOff', { suffix: suffix(camOnCount) }),
        icon: ic(VideoOff, C_DANGER),
        onSelect: () => cb.onCamera(false),
      });
    }
    if (camOffCount > 0) {
      items.push({
        id: 'part-cam-on',
        label: i18n.t('contextMenu.part.camOn', { suffix: suffix(camOffCount) }),
        icon: ic(Video, C_SUCCESS),
        onSelect: () => cb.onCamera(true),
      });
    }
  }
  if (items[mediaStartIdx]) items[mediaStartIdx].dividerBefore = true;

  // 3. Roles & Presentation
  const roleStartIdx = items.length;
  if (single?.online && single.isLecturer) {
    items.push({
      id: 'part-lecturer-off',
      label: i18n.t('contextMenu.part.cancelLecturer'),
      icon: ic(UserMinus, C_MUTED),
      onSelect: () => cb.onSetLecturer(false),
    });
  } else {
    items.push({
      id: 'part-lecturer-on',
      label: i18n.t('contextMenu.part.setLecturer'),
      icon: ic(GraduationCap, C_WARN),
      disabled: !single || !single.online,
      onSelect: () => cb.onSetLecturer(true),
    });
  }

  if ((single?.online && single.presenting) || (!single && hasOnline && hasPresenting)) {
    items.push({
      id: 'part-pres-off',
      label: i18n.t('contextMenu.part.revokePresentation'),
      icon: ic(ScreenShareOff, C_MUTED),
      onSelect: () => cb.onPresentation(false),
    });
  } else {
    items.push({
      id: 'part-pres-on',
      label: i18n.t('contextMenu.part.grantPresentation'),
      icon: ic(Presentation, C_TEAL),
      disabled: !single || !single.online,
      onSelect: () => cb.onPresentation(true),
    });
  }

  if (!hasOnline) {
    items.push({
      id: 'part-role-chair',
      label: i18n.t('contextMenu.part.roleChair', { suffix: '' }),
      icon: ic(ShieldCheck, C_INDIGO),
      disabled: true,
      onSelect: () => cb.onSetRole('chair'),
    });
  } else {
    if (participantRoleCount > 0) {
      items.push({
        id: 'part-role-chair',
        label: i18n.t('contextMenu.part.roleChair', { suffix: suffix(participantRoleCount) }),
        icon: ic(ShieldCheck, C_INDIGO),
        onSelect: () => cb.onSetRole('chair'),
      });
    }
    if (chairCount > 0) {
      items.push({
        id: 'part-role-part',
        label: i18n.t('contextMenu.part.roleParticipant', { suffix: suffix(chairCount) }),
        icon: ic(User, C_ACCENT),
        onSelect: () => cb.onSetRole('participant'),
      });
    }
  }
  if (items[roleStartIdx]) items[roleStartIdx].dividerBefore = true;

  // 4. Stage & Properties
  const stageStartIdx = items.length;
  if (hasPinned) {
    items.push({
      id: 'part-unpin',
      label: i18n.t('contextMenu.part.unpinStage'),
      icon: ic(PinOff, C_WARN),
      onSelect: cb.onUnpinFromStage,
    });
  } else {
    items.push({
      id: 'part-pin',
      label: i18n.t('contextMenu.part.pinStage'),
      icon: ic(Pin, C_INDIGO),
      disabled: !single || !single.online || cb.canStagePin === false,
      onSelect: cb.onPinToStage,
    });
  }
  items.push({
    id: 'part-props',
    label: i18n.t('contextMenu.part.properties'),
    icon: ic(Info, C_ACCENT),
    disabled: !single,
    onSelect: cb.onViewProperties,
  });
  if (items[stageStartIdx]) items[stageStartIdx].dividerBefore = true;

  const extraStartIdx = items.length;
  if (cb.onToggleHidden) {
    if (!hasOnline) {
      items.push({
        id: 'part-hide',
        label: i18n.t('contextMenu.part.hideLayout', { suffix: '' }),
        icon: ic(EyeOff, C_WARN),
        disabled: true,
        onSelect: () => cb.onToggleHidden?.(true),
      });
    } else {
      if (visibleCount > 0) {
        items.push({
          id: 'part-hide',
          label: i18n.t('contextMenu.part.hideLayout', { suffix: suffix(visibleCount) }),
          icon: ic(EyeOff, C_WARN),
          onSelect: () => cb.onToggleHidden?.(true),
        });
      }
      if (hiddenCount > 0) {
        items.push({
          id: 'part-show',
          label: i18n.t('contextMenu.part.showLayout', { suffix: suffix(hiddenCount) }),
          icon: ic(Eye, C_SUCCESS),
          onSelect: () => cb.onToggleHidden?.(false),
        });
      }
    }
  }
  if (cb.onShowTiter) {
    items.push({
      id: 'part-titer',
      label: i18n.t('contextMenu.part.showTiter'),
      icon: ic(Type, C_TEAL),
      disabled: !single || !single.online,
      onSelect: cb.onShowTiter,
    });
  }
  if (cb.onOpenAdvanced) {
    items.push({
      id: 'part-advanced',
      label: i18n.t('contextMenu.part.advanced'),
      icon: ic(SlidersHorizontal, C_INDIGO),
      disabled: !single,
      onSelect: cb.onOpenAdvanced,
    });
  }
  if (items[extraStartIdx]) items[extraStartIdx].dividerBefore = true;

  return items;
}

export interface StageSlotMenuCallbacks {
  confActive: boolean;
  hasAnyPinned: boolean;
  onPinHere: () => void;
  onUnpinHere: () => void;
  onPickParticipant: () => void;
  onInviteRoom?: () => void;
  onClearAllPins?: () => void;
  onMic?: (on: boolean) => void;
  onCamera?: (on: boolean) => void;
  onSetLecturer?: (on: boolean) => void;
  onToggleHidden?: (hide: boolean) => void;
  onShowTiter?: () => void;
  onOpenAdvanced?: () => void;
  onDisconnect?: () => void;
  onRedial?: () => void;
}

export function buildStageSlotMenuItems(
  slotIdx: number,
  slot: { pid: string | null; pinned: boolean },
  participant: ParticipantInfo | null,
  cb: StageSlotMenuCallbacks
): ContextMenuItem[] {
  const num = slotIdx + 1;

  // Empty slot menu
  if (!slot.pid) {
    const emptyItems: ContextMenuItem[] = [
      {
        id: `slot-pick-${num}`,
        label: i18n.t('contextMenu.slot.pickEmpty', { num }),
        icon: ic(UserPlus, C_ACCENT),
        disabled: !cb.confActive,
        onSelect: cb.onPickParticipant,
      },
    ];
    if (cb.onInviteRoom) {
      emptyItems.push({
        id: `slot-invite-${num}`,
        label: i18n.t('contextMenu.slot.inviteRoom'),
        icon: ic(PhoneOutgoing, C_SUCCESS),
        disabled: !cb.confActive,
        onSelect: cb.onInviteRoom,
      });
    }
    if (cb.onClearAllPins) {
      emptyItems.push({
        id: `slot-clear-all-${num}`,
        label: i18n.t('contextMenu.slot.clearAllPins'),
        icon: ic(PinOff, C_MUTED),
        dividerBefore: true,
        disabled: !cb.confActive || !cb.hasAnyPinned,
        onSelect: cb.onClearAllPins,
      });
    }
    return emptyItems;
  }

  // Occupied slot menu
  const items: ContextMenuItem[] = [];
  if (slot.pinned) {
    items.push({
      id: `slot-unpin-${num}`,
      label: i18n.t('contextMenu.slot.unpinSlot', { num }),
      icon: ic(PinOff, C_WARN),
      onSelect: cb.onUnpinHere,
    });
  } else {
    items.push({
      id: `slot-pin-${num}`,
      label: i18n.t('contextMenu.slot.pinSlot', { num }),
      icon: ic(Pin, C_INDIGO),
      disabled: !cb.confActive,
      onSelect: cb.onPinHere,
    });
  }
  items.push({
    id: `slot-replace-${num}`,
    label: i18n.t('contextMenu.slot.replaceSlot', { num }),
    icon: ic(ArrowLeftRight, C_ACCENT),
    disabled: !cb.confActive,
    onSelect: cb.onPickParticipant,
  });

  if (participant?.online) {
    const micOn = participant.media?.mic !== false;
    const camOn = participant.media?.camera !== false;
    const mediaStartIdx = items.length;
    if (cb.onMic) {
      items.push({
        id: `slot-mic-${num}`,
        label: micOn ? i18n.t('contextMenu.slot.mute') : i18n.t('contextMenu.slot.unmute'),
        icon: ic(micOn ? MicOff : Mic, micOn ? C_DANGER : C_SUCCESS),
        onSelect: () => cb.onMic?.(!micOn),
      });
    }
    if (cb.onCamera) {
      items.push({
        id: `slot-cam-${num}`,
        label: camOn ? i18n.t('contextMenu.slot.camOff') : i18n.t('contextMenu.slot.camOn'),
        icon: ic(camOn ? VideoOff : Video, camOn ? C_DANGER : C_SUCCESS),
        onSelect: () => cb.onCamera?.(!camOn),
      });
    }
    if (cb.onSetLecturer) {
      items.push({
        id: `slot-lecturer-${num}`,
        label: participant.isLecturer ? i18n.t('contextMenu.slot.cancelLecturer') : i18n.t('contextMenu.slot.setLecturer'),
        icon: ic(participant.isLecturer ? UserMinus : GraduationCap, participant.isLecturer ? C_MUTED : C_WARN),
        onSelect: () => cb.onSetLecturer?.(!participant.isLecturer),
      });
    }
    if (cb.onShowTiter) {
      items.push({
        id: `slot-titer-${num}`,
        label: i18n.t('contextMenu.slot.showTiter'),
        icon: ic(Type, C_TEAL),
        onSelect: cb.onShowTiter,
      });
    }
    if (cb.onToggleHidden) {
      items.push({
        id: `slot-hide-${num}`,
        label: participant.hidden ? i18n.t('contextMenu.slot.showLayout') : i18n.t('contextMenu.slot.hideLayout'),
        icon: ic(participant.hidden ? Eye : EyeOff, participant.hidden ? C_SUCCESS : C_WARN),
        onSelect: () => cb.onToggleHidden?.(!participant.hidden),
      });
    }
    if (items[mediaStartIdx]) items[mediaStartIdx].dividerBefore = true;
  }

  const tailStartIdx = items.length;
  if (participant && cb.onOpenAdvanced) {
    items.push({
      id: `slot-advanced-${num}`,
      label: i18n.t('contextMenu.slot.advanced'),
      icon: ic(SlidersHorizontal, C_INDIGO),
      onSelect: cb.onOpenAdvanced,
    });
  }
  if (participant?.online && cb.onDisconnect) {
    items.push({
      id: `slot-disconnect-${num}`,
      label: i18n.t('contextMenu.slot.disconnect'),
      icon: ic(PhoneOff, C_DANGER),
      danger: true,
      onSelect: cb.onDisconnect,
    });
  } else if (participant && !participant.online && cb.onRedial) {
    items.push({
      id: `slot-redial-${num}`,
      label: i18n.t('contextMenu.slot.redial'),
      icon: ic(PhoneCall, C_SUCCESS),
      disabled: !cb.confActive,
      onSelect: cb.onRedial,
    });
  }
  if (items[tailStartIdx]) items[tailStartIdx].dividerBefore = true;

  return items;
}

export function buildAddressBookEntryMenuItems(
  entry: AddressEntry | { name: string; address: string },
  hasActiveRoom: boolean,
  cb: {
    onDial: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
    onAddEntry?: () => void;
    onAddGroup?: () => void;
  }
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    {
      id: 'ab-dial',
      label: i18n.t('contextMenu.abEntry.dialNow', { name: entry.name }),
      icon: ic(PhoneOutgoing, C_SUCCESS),
      disabled: !hasActiveRoom,
      onSelect: cb.onDial,
    },
  ];
  if (cb.onAddEntry || cb.onAddGroup) {
    items.push(
      ...(cb.onAddEntry ? [{ id: 'ab-add-entry', label: i18n.t('contextMenu.abEntry.addEntry'), icon: ic(UserPlus, C_SUCCESS), dividerBefore: true, onSelect: cb.onAddEntry }] : []),
      ...(cb.onAddGroup ? [{ id: 'ab-add-group', label: i18n.t('contextMenu.abEntry.addGroup'), icon: ic(FolderPlus, C_WARN), onSelect: cb.onAddGroup }] : [])
    );
  }
  if (cb.onEdit) {
    items.push({ id: 'ab-edit', label: i18n.t('contextMenu.abEntry.edit'), icon: ic(Pencil, C_WARN), dividerBefore: true, onSelect: cb.onEdit });
  }
  if (cb.onDelete) {
    items.push({ id: 'ab-delete', label: i18n.t('contextMenu.abEntry.delete'), icon: ic(Trash2, C_DANGER), danger: true, onSelect: cb.onDelete });
  }
  return items;
}

export function buildAddressBookGroupMenuItems(
  group: AddressGroup,
  hasActiveRoom: boolean,
  memberCount: number,
  cb: {
    onDialGroup: () => void;
    onNewSubgroup?: () => void;
    onRename?: () => void;
    onMove?: () => void;
    onDelete?: () => void;
  }
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    {
      id: 'abg-dial-all',
      label: i18n.t('contextMenu.abGroup.dialAll', { name: group.name, count: memberCount }),
      icon: ic(PhoneOutgoing, C_SUCCESS),
      disabled: !hasActiveRoom || memberCount === 0,
      onSelect: cb.onDialGroup,
    },
  ];
  if (cb.onNewSubgroup) {
    items.push({ id: 'abg-sub', label: i18n.t('contextMenu.abGroup.newSubgroup'), icon: ic(FolderPlus, C_WARN), dividerBefore: true, onSelect: cb.onNewSubgroup });
  }
  if (cb.onRename) {
    items.push({ id: 'abg-rename', label: i18n.t('contextMenu.abGroup.rename'), icon: ic(Pencil, C_WARN), onSelect: cb.onRename });
  }
  if (cb.onMove) {
    items.push({ id: 'abg-move', label: i18n.t('contextMenu.abGroup.move'), icon: ic(FolderInput, C_INDIGO), onSelect: cb.onMove });
  }
  if (cb.onDelete) {
    items.push({ id: 'abg-delete', label: i18n.t('contextMenu.abGroup.delete'), icon: ic(Trash2, C_DANGER), danger: true, dividerBefore: true, onSelect: cb.onDelete });
  }
  return items;
}

export function buildTemplateMenuItems(
  tpl: TemplateItem,
  hasActiveRoom: boolean,
  cb: {
    onApply: () => void;
    onSchedule?: () => void;
    onExportJson?: () => void;
    onImportJson?: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
  }
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    {
      id: 'tpl-apply',
      label: i18n.t('contextMenu.template.apply', { name: tpl.name }),
      icon: ic(Play, C_SUCCESS),
      disabled: !hasActiveRoom,
      onSelect: cb.onApply,
    },
  ];
  if (cb.onSchedule) {
    items.push({ id: 'tpl-schedule', label: i18n.t('contextMenu.template.schedule'), icon: ic(CalendarPlus, C_INDIGO), onSelect: cb.onSchedule });
  }
  if (cb.onExportJson || cb.onImportJson) {
    if (cb.onExportJson) {
      items.push({ id: 'tpl-export', label: i18n.t('contextMenu.template.exportJson'), icon: ic(Download, C_TEAL), dividerBefore: true, onSelect: cb.onExportJson });
    }
    if (cb.onImportJson) {
      items.push({ id: 'tpl-import', label: i18n.t('contextMenu.template.importJson'), icon: ic(Upload, C_INDIGO), onSelect: cb.onImportJson });
    }
  }
  if (cb.onEdit) {
    items.push({ id: 'tpl-edit', label: i18n.t('contextMenu.template.edit'), icon: ic(Pencil, C_WARN), dividerBefore: true, onSelect: cb.onEdit });
  }
  if (cb.onDelete) {
    items.push({ id: 'tpl-delete', label: i18n.t('contextMenu.template.delete'), icon: ic(Trash2, C_DANGER), danger: true, onSelect: cb.onDelete });
  }
  return items;
}

export function buildScheduleMenuItems(
  sch: ScheduleItem,
  cb: {
    onRunNow: () => void;
    onExportJson?: () => void;
    onImportJson?: () => void;
    onEdit: () => void;
    onDelete: () => void;
  }
): ContextMenuItem[] {
  const items: ContextMenuItem[] = [
    {
      id: 'sch-run',
      label: i18n.t('contextMenu.schedule.runNow'),
      icon: ic(Play, C_SUCCESS),
      disabled: sch.status === 'running',
      onSelect: cb.onRunNow,
    },
  ];
  if (cb.onExportJson) {
    items.push({ id: 'sch-export', label: i18n.t('contextMenu.schedule.exportJson'), icon: ic(Download, C_TEAL), dividerBefore: true, onSelect: cb.onExportJson });
  }
  if (cb.onImportJson) {
    items.push({ id: 'sch-import', label: i18n.t('contextMenu.schedule.importJson'), icon: ic(Upload, C_INDIGO), onSelect: cb.onImportJson });
  }
  items.push(
    {
      id: 'sch-edit',
      label: i18n.t('contextMenu.schedule.edit'),
      icon: ic(Pencil, C_WARN),
      dividerBefore: true,
      onSelect: cb.onEdit,
    },
    {
      id: 'sch-delete',
      label: i18n.t('contextMenu.schedule.delete'),
      icon: ic(Trash2, C_DANGER),
      danger: true,
      onSelect: cb.onDelete,
    }
  );
  return items;
}
