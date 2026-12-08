import type { DragEvent } from 'react';
import type { DragPayload } from '@/types/vinteo';

const MIME_TYPE = 'application/x-mcu-console';
const INVITE_MIME = 'application/x-mcu-invite';
const GROUP_MIME = 'application/x-mcu-group';

let activePayload: DragPayload | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('dragend', () => {
    activePayload = null;
  });
  window.addEventListener('drop', () => {
    queueMicrotask(() => {
      activePayload = null;
    });
  });
}

export function setDrag(e: DragEvent, payload: DragPayload): void {
  activePayload = payload;
  try {
    e.dataTransfer.setData(MIME_TYPE, JSON.stringify(payload));
    if (
      payload.kind === 'account' ||
      payload.kind === 'address' ||
      payload.kind === 'group' ||
      payload.kind === 'folder'
    ) {
      e.dataTransfer.setData(INVITE_MIME, '1');
    }
    if (payload.kind === 'group' || payload.kind === 'folder') {
      e.dataTransfer.setData(GROUP_MIME, '1');
    }
    e.dataTransfer.setData('text/plain', payload.label || '');
    e.dataTransfer.effectAllowed = 'copyMove';
  } catch {
    // Fallback to in-memory activePayload
  }
}

export function clearDrag(): void {
  activePayload = null;
}

export function getDrag(e: DragEvent): DragPayload | null {
  try {
    const raw = e.dataTransfer?.getData(MIME_TYPE);
    if (raw) return JSON.parse(raw) as DragPayload;
  } catch {
    // ignore
  }
  return activePayload;
}

export function hasDragPayload(e: DragEvent): boolean {
  if (activePayload) return true;
  return Array.from(e.dataTransfer?.types || []).includes(MIME_TYPE);
}

export function hasInviteDragPayload(e: DragEvent): boolean {
  if (activePayload) {
    return (
      activePayload.kind === 'account' ||
      activePayload.kind === 'address' ||
      activePayload.kind === 'group' ||
      activePayload.kind === 'folder'
    );
  }
  return Array.from(e.dataTransfer?.types || []).includes(INVITE_MIME);
}

export function hasGroupDragPayload(e: DragEvent): boolean {
  if (activePayload) {
    return activePayload.kind === 'group' || activePayload.kind === 'folder';
  }
  return Array.from(e.dataTransfer?.types || []).includes(GROUP_MIME);
}

export function allowDrop(e: DragEvent, effect: 'copy' | 'move' = 'copy'): void {
  if (hasDragPayload(e)) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = effect;
  }
}
