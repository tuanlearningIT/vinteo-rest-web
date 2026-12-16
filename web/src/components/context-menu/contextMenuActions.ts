import { createElement, type ComponentType } from 'react';
import {
  CalendarPlus,
  Copy,
  DoorOpen,
  Download,
  FolderInput,
  FolderPlus,
  GraduationCap,
  Info,
  Lock,
  LogOut,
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
  isOpened: boolean;
  onToggleOpen: () => void;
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
      id: 'conf-open',
      label: cb.isOpened ? 'Đóng phòng điều hành' : 'Vào điều hành phòng',
      icon: ic(cb.isOpened ? LogOut : DoorOpen, cb.isOpened ? C_WARN : C_ACCENT),
      onSelect: cb.onToggleOpen,
    },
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

  // Mixed-state multi-selection: enable BOTH opposite choices when selection contains mixed states
  const hasMicOn = onlineList.some((p) => p.media?.mic !== false);
  const hasMicOff = onlineList.some((p) => p.media?.mic === false);
  const hasMicBlocked = onlineList.some((p) => p.media?.micBlocked === true);
  const hasMicUnblocked = onlineList.some((p) => p.media?.micBlocked !== true);
  const hasCamOn = onlineList.some((p) => p.media?.camera !== false);
  const hasCamOff = onlineList.some((p) => p.media?.camera === false);

  const hasLecturer = onlineList.some((p) => p.isLecturer);
  const hasNonLecturer = onlineList.some((p) => !p.isLecturer);
  const hasPresenting = onlineList.some((p) => p.presenting);
  const hasChair = onlineList.some((p) => p.role === 'chair' || p.isModerator);
  const hasParticipantRole = onlineList.some((p) => p.role !== 'chair' && !p.isModerator);
  const hasPinned = selected.some((p) => pinnedIds.has(String(p.id)));

  return [
    // Kết nối
    {
      id: 'part-call',
      label: `Gọi lại (Dial-out)${count > 1 ? ` (${offlineList.length})` : ''}`,
      icon: ic(PhoneCall, C_SUCCESS),
      disabled: none || !hasOffline,
      onSelect: cb.onCall,
    },
    {
      id: 'part-disconnect',
      label: `Ngắt kết nối (Disconnect)${count > 1 ? ` (${onlineList.length})` : ''}`,
      icon: ic(PhoneOff, C_WARN),
      disabled: none || !hasOnline,
      onSelect: cb.onDisconnect,
    },
    {
      id: 'part-remove',
      label: `Xóa khỏi phòng${count > 1 ? ` (${count})` : ''}`,
      icon: ic(Trash2, C_DANGER),
      danger: true,
      disabled: none,
      onSelect: cb.onRemove,
    },

    // Media (Mixed-state aware)
    {
      id: 'part-mute',
      dividerBefore: true,
      label: `Tắt Mic (Mute Audio)${count > 1 ? ` (${count})` : ''}`,
      icon: ic(MicOff, C_DANGER),
      disabled: !hasOnline || !hasMicOn,
      onSelect: () => cb.onMic(false),
    },
    {
      id: 'part-unmute',
      label: `Mở Mic (Unmute Audio)${count > 1 ? ` (${count})` : ''}`,
      icon: ic(Mic, C_SUCCESS),
      disabled: !hasOnline || !hasMicOff,
      onSelect: () => cb.onMic(true),
    },
    {
      id: 'part-block-mic',
      label: 'Chặn Mic (Block Mic)',
      icon: ic(VolumeX, C_WARN),
      disabled: !hasOnline || !hasMicUnblocked,
      onSelect: () => cb.onBlockMic(true),
    },
    {
      id: 'part-unblock-mic',
      label: 'Bỏ chặn Mic (Unblock Mic)',
      icon: ic(Volume2, C_SUCCESS),
      disabled: !hasOnline || !hasMicBlocked,
      onSelect: () => cb.onBlockMic(false),
    },
    {
      id: 'part-cam-off',
      label: `Tắt Camera (Suspend Video)${count > 1 ? ` (${count})` : ''}`,
      icon: ic(VideoOff, C_DANGER),
      disabled: !hasOnline || !hasCamOn,
      onSelect: () => cb.onCamera(false),
    },
    {
      id: 'part-cam-on',
      label: `Mở Camera (Resume Video)${count > 1 ? ` (${count})` : ''}`,
      icon: ic(Video, C_SUCCESS),
      disabled: !hasOnline || !hasCamOff,
      onSelect: () => cb.onCamera(true),
    },

    // Vai trò & Trình chiếu
    {
      id: 'part-lecturer-on',
      dividerBefore: true,
      label: 'Gán Giảng viên (Set Lecturer)',
      icon: ic(GraduationCap, C_WARN),
      disabled: !single || !single.online || !hasNonLecturer,
      onSelect: () => cb.onSetLecturer(true),
    },
    {
      id: 'part-lecturer-off',
      label: 'Hủy Giảng viên (Cancel Lecturer)',
      icon: ic(UserMinus, C_MUTED),
      disabled: !single || !single.online || !hasLecturer,
      onSelect: () => cb.onSetLecturer(false),
    },
    {
      id: 'part-pres-on',
      label: 'Cấp quyền Trình chiếu (Presentation)',
      icon: ic(Presentation, C_ACCENT),
      disabled: !single || !single.online || !!single.presenting,
      onSelect: () => cb.onPresentation(true),
    },
    {
      id: 'part-pres-off',
      label: 'Thu hồi quyền Trình chiếu',
      icon: ic(ScreenShareOff, C_MUTED),
      disabled: !hasOnline || !hasPresenting,
      onSelect: () => cb.onPresentation(false),
    },
    {
      id: 'part-role-chair',
      label: 'Chuyển vai trò: Chủ tọa (Chairperson)',
      icon: ic(ShieldCheck, C_ACCENT),
      disabled: !hasOnline || !hasParticipantRole,
      onSelect: () => cb.onSetRole('chair'),
    },
    {
      id: 'part-role-part',
      label: 'Chuyển vai trò: Thành viên (Participant)',
      icon: ic(User, C_MUTED),
      disabled: !hasOnline || !hasChair,
      onSelect: () => cb.onSetRole('participant'),
    },

    // Bố cục & Chi tiết
    {
      id: 'part-pin',
      dividerBefore: true,
      label: 'Ghim vào ô Sân khấu (Pin to Position)',
      icon: ic(Pin, C_ACCENT),
      disabled: !single || !single.online || cb.canStagePin === false,
      onSelect: cb.onPinToStage,
    },
    {
      id: 'part-unpin',
      label: 'Bỏ ghim khỏi Sân khấu (Unpin)',
      icon: ic(PinOff, C_MUTED),
      disabled: !hasPinned,
      onSelect: cb.onUnpinFromStage,
    },
    {
      id: 'part-props',
      label: 'Xem thông số kênh truyền (Properties)',
      icon: ic(Info, C_ACCENT),
      disabled: !single,
      onSelect: cb.onViewProperties,
    },
  ];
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
