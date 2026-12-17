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
import type { AddressEntry, AddressGroup, ConferenceSummary, ParticipantInfo, ScheduleItem, TemplateItem } from '@/types/vinteo';
import type { ContextMenuItem } from './contextMenuTypes';

const C_ACCENT = 'var(--text-accent)';
const C_SUCCESS = 'var(--text-success)';
const C_WARN = 'var(--status-warning)';
const C_DANGER = 'var(--status-danger)';
const C_MUTED = 'var(--text-secondary)';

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
      label: 'Sao chép Alias / ID phòng',
      icon: ic(Copy, C_MUTED),
      disabled: !conf.number && !conf.id,
      onSelect: cb.onCopyAlias,
    },
    {
      id: 'conf-power',
      label: isActive ? 'Kết thúc cuộc họp (Terminate)' : 'Bật cuộc họp (Start)',
      icon: ic(isActive ? PowerOff : Play, isActive ? C_DANGER : C_SUCCESS),
      dividerBefore: true,
      onSelect: () => cb.onStartStop(!isActive),
    },
    {
      id: 'conf-lock',
      label: conf.locked ? 'Mở khóa phòng (Unlock)' : 'Khóa phòng (Lock)',
      icon: ic(conf.locked ? Unlock : Lock, conf.locked ? C_SUCCESS : C_WARN),
      disabled: !isActive,
      onSelect: () => cb.onLockToggle(!conf.locked),
    },
    {
      id: 'conf-banner',
      label: 'Đóng / Mở Image Overlay & Banner',
      icon: ic(MessageSquare, C_ACCENT),
      disabled: !isActive,
      onSelect: cb.onOpenBannerOverlay,
    },
    {
      id: 'conf-settings',
      label: 'Thuộc tính phòng (Conference Settings)',
      icon: ic(SlidersHorizontal, C_ACCENT),
      dividerBefore: true,
      onSelect: cb.onOpenSettings,
    },
    {
      id: 'conf-delete',
      label: 'Xóa phòng họp',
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

  const items: ContextMenuItem[] = [];

  // 1. Kết nối (gộp Gọi lại / Ngắt kết nối theo trạng thái hiện tại)
  if (none) {
    items.push({
      id: 'part-call',
      label: 'Gọi lại (Dial-out)',
      icon: ic(PhoneCall, C_SUCCESS),
      disabled: true,
      onSelect: cb.onCall,
    });
  } else {
    if (hasOffline) {
      items.push({
        id: 'part-call',
        label: `Gọi lại (Dial-out)${count > 1 ? ` (${offlineList.length})` : ''}`,
        icon: ic(PhoneCall, C_SUCCESS),
        onSelect: cb.onCall,
      });
    }
    if (hasOnline) {
      items.push({
        id: 'part-disconnect',
        label: `Ngắt kết nối (Disconnect)${count > 1 ? ` (${onlineList.length})` : ''}`,
        icon: ic(PhoneOff, C_WARN),
        onSelect: cb.onDisconnect,
      });
    }
  }
  items.push({
    id: 'part-remove',
    label: `Xóa khỏi phòng${count > 1 ? ` (${count})` : ''}`,
    icon: ic(Trash2, C_DANGER),
    danger: true,
    disabled: none,
    onSelect: cb.onRemove,
  });

  // 2. Media (gộp Tắt/Mở Mic, Chặn/Bỏ chặn Mic, Tắt/Mở Camera)
  const mediaStartIdx = items.length;
  if (!hasOnline) {
    items.push(
      {
        id: 'part-mute',
        label: 'Tắt Mic (Mute Audio)',
        icon: ic(MicOff, C_DANGER),
        disabled: true,
        onSelect: () => cb.onMic(false),
      },
      {
        id: 'part-block-mic',
        label: 'Chặn Mic (Block Mic)',
        icon: ic(VolumeX, C_WARN),
        disabled: true,
        onSelect: () => cb.onBlockMic(true),
      },
      {
        id: 'part-cam-off',
        label: 'Tắt Camera (Suspend Video)',
        icon: ic(VideoOff, C_DANGER),
        disabled: true,
        onSelect: () => cb.onCamera(false),
      }
    );
  } else {
    if (micOnCount > 0) {
      items.push({
        id: 'part-mute',
        label: `Tắt Mic (Mute Audio)${count > 1 ? ` (${micOnCount})` : ''}`,
        icon: ic(MicOff, C_DANGER),
        onSelect: () => cb.onMic(false),
      });
    }
    if (micOffCount > 0) {
      items.push({
        id: 'part-unmute',
        label: `Mở Mic (Unmute Audio)${count > 1 ? ` (${micOffCount})` : ''}`,
        icon: ic(Mic, C_SUCCESS),
        onSelect: () => cb.onMic(true),
      });
    }

    if (micUnblockedCount > 0) {
      items.push({
        id: 'part-block-mic',
        label: `Chặn Mic (Block Mic)${count > 1 ? ` (${micUnblockedCount})` : ''}`,
        icon: ic(VolumeX, C_WARN),
        onSelect: () => cb.onBlockMic(true),
      });
    }
    if (micBlockedCount > 0) {
      items.push({
        id: 'part-unblock-mic',
        label: `Bỏ chặn Mic (Unblock Mic)${count > 1 ? ` (${micBlockedCount})` : ''}`,
        icon: ic(Volume2, C_SUCCESS),
        onSelect: () => cb.onBlockMic(false),
      });
    }

    if (camOnCount > 0) {
      items.push({
        id: 'part-cam-off',
        label: `Tắt Camera (Suspend Video)${count > 1 ? ` (${camOnCount})` : ''}`,
        icon: ic(VideoOff, C_DANGER),
        onSelect: () => cb.onCamera(false),
      });
    }
    if (camOffCount > 0) {
      items.push({
        id: 'part-cam-on',
        label: `Mở Camera (Resume Video)${count > 1 ? ` (${camOffCount})` : ''}`,
        icon: ic(Video, C_SUCCESS),
        onSelect: () => cb.onCamera(true),
      });
    }
  }
  if (items[mediaStartIdx]) items[mediaStartIdx].dividerBefore = true;

  // 3. Vai trò & Trình chiếu (gộp Gán/Hủy Giảng viên, Cấp/Thu hồi Trình chiếu, Chủ tọa/Thành viên)
  const roleStartIdx = items.length;
  if (single?.online && single.isLecturer) {
    items.push({
      id: 'part-lecturer-off',
      label: 'Hủy Giảng viên (Cancel Lecturer)',
      icon: ic(UserMinus, C_MUTED),
      onSelect: () => cb.onSetLecturer(false),
    });
  } else {
    items.push({
      id: 'part-lecturer-on',
      label: 'Gán Giảng viên (Set Lecturer)',
      icon: ic(GraduationCap, C_WARN),
      disabled: !single || !single.online,
      onSelect: () => cb.onSetLecturer(true),
    });
  }

  if ((single?.online && single.presenting) || (!single && hasOnline && hasPresenting)) {
    items.push({
      id: 'part-pres-off',
      label: 'Thu hồi quyền Trình chiếu',
      icon: ic(ScreenShareOff, C_MUTED),
      onSelect: () => cb.onPresentation(false),
    });
  } else {
    items.push({
      id: 'part-pres-on',
      label: 'Cấp quyền Trình chiếu (Presentation)',
      icon: ic(Presentation, C_ACCENT),
      disabled: !single || !single.online,
      onSelect: () => cb.onPresentation(true),
    });
  }

  if (!hasOnline) {
    items.push({
      id: 'part-role-chair',
      label: 'Chuyển vai trò: Chủ tọa (Chairperson)',
      icon: ic(ShieldCheck, C_ACCENT),
      disabled: true,
      onSelect: () => cb.onSetRole('chair'),
    });
  } else {
    if (participantRoleCount > 0) {
      items.push({
        id: 'part-role-chair',
        label: `Chuyển vai trò: Chủ tọa (Chairperson)${count > 1 ? ` (${participantRoleCount})` : ''}`,
        icon: ic(ShieldCheck, C_ACCENT),
        onSelect: () => cb.onSetRole('chair'),
      });
    }
    if (chairCount > 0) {
      items.push({
        id: 'part-role-part',
        label: `Chuyển vai trò: Thành viên (Participant)${count > 1 ? ` (${chairCount})` : ''}`,
        icon: ic(User, C_MUTED),
        onSelect: () => cb.onSetRole('participant'),
      });
    }
  }
  if (items[roleStartIdx]) items[roleStartIdx].dividerBefore = true;

  // 4. Bố cục & Chi tiết (gộp Ghim/Bỏ ghim, Ẩn/Hiện khỏi bố cục)
  const stageStartIdx = items.length;
  if (hasPinned) {
    items.push({
      id: 'part-unpin',
      label: 'Bỏ ghim khỏi Sân khấu (Unpin)',
      icon: ic(PinOff, C_MUTED),
      onSelect: cb.onUnpinFromStage,
    });
  } else {
    items.push({
      id: 'part-pin',
      label: 'Ghim vào ô Sân khấu (Pin to Position)',
      icon: ic(Pin, C_ACCENT),
      disabled: !single || !single.online || cb.canStagePin === false,
      onSelect: cb.onPinToStage,
    });
  }
  items.push({
    id: 'part-props',
    label: 'Xem thông số kênh truyền (Properties)',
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
        label: 'Ẩn khỏi bố cục (Hide)',
        icon: ic(EyeOff, C_WARN),
        disabled: true,
        onSelect: () => cb.onToggleHidden?.(true),
      });
    } else {
      if (visibleCount > 0) {
        items.push({
          id: 'part-hide',
          label: `Ẩn khỏi bố cục (Hide)${count > 1 ? ` (${visibleCount})` : ''}`,
          icon: ic(EyeOff, C_WARN),
          onSelect: () => cb.onToggleHidden?.(true),
        });
      }
      if (hiddenCount > 0) {
        items.push({
          id: 'part-show',
          label: `Hiện lại trên bố cục (Show)${count > 1 ? ` (${hiddenCount})` : ''}`,
          icon: ic(Eye, C_SUCCESS),
          onSelect: () => cb.onToggleHidden?.(false),
        });
      }
    }
  }
  if (cb.onShowTiter) {
    items.push({
      id: 'part-titer',
      label: 'Hiện nhãn tên điểm cầu (Titer)',
      icon: ic(Type, C_ACCENT),
      disabled: !single || !single.online,
      onSelect: cb.onShowTiter,
    });
  }
  if (cb.onOpenAdvanced) {
    items.push({
      id: 'part-advanced',
      label: 'Điều khiển nâng cao Vinteo (Layout / Kênh âm thanh)...',
      icon: ic(SlidersHorizontal, C_ACCENT),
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
        label: `Đặt / Ghim điểm cầu vào ô #${num}...`,
        icon: ic(UserPlus, C_ACCENT),
        disabled: !cb.confActive,
        onSelect: cb.onPickParticipant,
      },
    ];
    if (cb.onInviteRoom) {
      emptyItems.push({
        id: `slot-invite-${num}`,
        label: 'Mời điểm cầu mới vào phòng...',
        icon: ic(PhoneOutgoing, C_SUCCESS),
        disabled: !cb.confActive,
        onSelect: cb.onInviteRoom,
      });
    }
    if (cb.onClearAllPins) {
      emptyItems.push({
        id: `slot-clear-all-${num}`,
        label: 'Bỏ ghim tất cả các ô (Tự động)',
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
      label: `Bỏ ghim ô #${num} (Unpin)`,
      icon: ic(PinOff, C_WARN),
      onSelect: cb.onUnpinHere,
    });
  } else {
    items.push({
      id: `slot-pin-${num}`,
      label: `Ghim cố định vào ô #${num} (Pin)`,
      icon: ic(Pin, C_ACCENT),
      disabled: !cb.confActive,
      onSelect: cb.onPinHere,
    });
  }
  items.push({
    id: `slot-replace-${num}`,
    label: `Đổi điểm cầu ở ô #${num}...`,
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
        label: micOn ? 'Tắt Mic (Mute Audio)' : 'Mở Mic (Unmute Audio)',
        icon: ic(micOn ? MicOff : Mic, micOn ? C_DANGER : C_SUCCESS),
        onSelect: () => cb.onMic?.(!micOn),
      });
    }
    if (cb.onCamera) {
      items.push({
        id: `slot-cam-${num}`,
        label: camOn ? 'Tắt Camera (Suspend Video)' : 'Mở Camera (Resume Video)',
        icon: ic(camOn ? VideoOff : Video, camOn ? C_DANGER : C_SUCCESS),
        onSelect: () => cb.onCamera?.(!camOn),
      });
    }
    if (cb.onSetLecturer) {
      items.push({
        id: `slot-lecturer-${num}`,
        label: participant.isLecturer ? 'Hủy Giảng viên (Cancel Lecturer)' : 'Gán Giảng viên (Set Lecturer)',
        icon: ic(participant.isLecturer ? UserMinus : GraduationCap, participant.isLecturer ? C_MUTED : C_WARN),
        onSelect: () => cb.onSetLecturer?.(!participant.isLecturer),
      });
    }
    if (cb.onShowTiter) {
      items.push({
        id: `slot-titer-${num}`,
        label: 'Hiện nhãn tên điểm cầu (Titer)',
        icon: ic(Type, C_ACCENT),
        onSelect: cb.onShowTiter,
      });
    }
    if (cb.onToggleHidden) {
      items.push({
        id: `slot-hide-${num}`,
        label: participant.hidden ? 'Hiện lại trên bố cục (Show)' : 'Ẩn khỏi bố cục (Hide)',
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
      label: 'Điều khiển nâng cao (Layout / Thông số)...',
      icon: ic(SlidersHorizontal, C_ACCENT),
      onSelect: cb.onOpenAdvanced,
    });
  }
  if (participant?.online && cb.onDisconnect) {
    items.push({
      id: `slot-disconnect-${num}`,
      label: 'Ngắt kết nối điểm cầu (Disconnect)',
      icon: ic(PhoneOff, C_DANGER),
      danger: true,
      onSelect: cb.onDisconnect,
    });
  } else if (participant && !participant.online && cb.onRedial) {
    items.push({
      id: `slot-redial-${num}`,
      label: 'Gọi lại điểm cầu (Dial-out)',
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
      label: `Gọi ngay "${entry.name}" vào phòng đang chọn`,
      icon: ic(PhoneOutgoing, C_SUCCESS),
      disabled: !hasActiveRoom,
      onSelect: cb.onDial,
    },
  ];
  if (cb.onAddEntry || cb.onAddGroup) {
    items.push(
      ...(cb.onAddEntry ? [{ id: 'ab-add-entry', label: 'Thêm Điểm cầu mới', icon: ic(UserPlus, C_ACCENT), dividerBefore: true, onSelect: cb.onAddEntry }] : []),
      ...(cb.onAddGroup ? [{ id: 'ab-add-group', label: 'Thêm Nhóm mới', icon: ic(FolderPlus, C_ACCENT), onSelect: cb.onAddGroup }] : [])
    );
  }
  if (cb.onEdit) {
    items.push({ id: 'ab-edit', label: 'Sửa điểm cầu', icon: ic(Pencil, C_WARN), dividerBefore: true, onSelect: cb.onEdit });
  }
  if (cb.onDelete) {
    items.push({ id: 'ab-delete', label: 'Xóa điểm cầu', icon: ic(Trash2, C_DANGER), danger: true, onSelect: cb.onDelete });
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
      label: `Gọi toàn bộ "${group.name}" (${memberCount}) vào phòng đang chọn`,
      icon: ic(PhoneOutgoing, C_SUCCESS),
      disabled: !hasActiveRoom || memberCount === 0,
      onSelect: cb.onDialGroup,
    },
  ];
  if (cb.onNewSubgroup) {
    items.push({ id: 'abg-sub', label: 'Thêm nhóm con (New Subgroup)', icon: ic(FolderPlus, C_ACCENT), dividerBefore: true, onSelect: cb.onNewSubgroup });
  }
  if (cb.onRename) {
    items.push({ id: 'abg-rename', label: 'Đổi tên nhóm', icon: ic(Pencil, C_WARN), onSelect: cb.onRename });
  }
  if (cb.onMove) {
    items.push({ id: 'abg-move', label: 'Di chuyển nhóm (Đổi cấp cha)', icon: ic(FolderInput, C_ACCENT), onSelect: cb.onMove });
  }
  if (cb.onDelete) {
    items.push({ id: 'abg-delete', label: 'Xóa nhóm', icon: ic(Trash2, C_DANGER), danger: true, dividerBefore: true, onSelect: cb.onDelete });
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
      label: `Tạo / Chạy cuộc họp từ mẫu "${tpl.name}"`,
      icon: ic(Play, C_SUCCESS),
      disabled: !hasActiveRoom,
      onSelect: cb.onApply,
    },
  ];
  if (cb.onSchedule) {
    items.push({ id: 'tpl-schedule', label: 'Đặt lịch họp từ mẫu này', icon: ic(CalendarPlus, C_ACCENT), onSelect: cb.onSchedule });
  }
  if (cb.onExportJson || cb.onImportJson) {
    if (cb.onExportJson) {
      items.push({ id: 'tpl-export', label: 'Xuất JSON (Export)', icon: ic(Download, C_MUTED), dividerBefore: true, onSelect: cb.onExportJson });
    }
    if (cb.onImportJson) {
      items.push({ id: 'tpl-import', label: 'Nhập JSON (Import)', icon: ic(Upload, C_MUTED), onSelect: cb.onImportJson });
    }
  }
  if (cb.onEdit) {
    items.push({ id: 'tpl-edit', label: 'Sửa mẫu', icon: ic(Pencil, C_WARN), dividerBefore: true, onSelect: cb.onEdit });
  }
  if (cb.onDelete) {
    items.push({ id: 'tpl-delete', label: 'Xóa mẫu', icon: ic(Trash2, C_DANGER), danger: true, onSelect: cb.onDelete });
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
      label: 'Chạy ngay (Run Now)',
      icon: ic(Play, C_SUCCESS),
      disabled: sch.status === 'running',
      onSelect: cb.onRunNow,
    },
  ];
  if (cb.onExportJson) {
    items.push({ id: 'sch-export', label: 'Xuất JSON (Export)', icon: ic(Download, C_MUTED), dividerBefore: true, onSelect: cb.onExportJson });
  }
  if (cb.onImportJson) {
    items.push({ id: 'sch-import', label: 'Nhập JSON (Import)', icon: ic(Upload, C_MUTED), onSelect: cb.onImportJson });
  }
  items.push(
    {
      id: 'sch-edit',
      label: 'Sửa lịch họp',
      icon: ic(Pencil, C_WARN),
      dividerBefore: true,
      onSelect: cb.onEdit,
    },
    {
      id: 'sch-delete',
      label: 'Xóa lịch họp',
      icon: ic(Trash2, C_DANGER),
      danger: true,
      onSelect: cb.onDelete,
    }
  );
  return items;
}
