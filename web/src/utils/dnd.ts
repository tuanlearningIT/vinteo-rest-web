import type { DragEvent } from 'react';
import type { DragPayload } from '@/types/vinteo';

const MIME_TYPE = 'application/x-mcu-console';
const INVITE_MIME = 'application/x-mcu-invite';

export function setDrag(e: DragEvent, payload: DragPayload): void {
  e.dataTransfer.setData(MIME_TYPE, JSON.stringify(payload));
  if (payload.kind === 'account' || payload.kind === 'address' || payload.kind === 'group') {
    e.dataTransfer.setData(INVITE_MIME, '1');
  }
  e.dataTransfer.setData('text/plain', payload.label || '');
  e.dataTransfer.effectAllowed = 'copyMove';
}

export function getDrag(e: DragEvent): DragPayload | null {
  try {
    return JSON.parse(e.dataTransfer.getData(MIME_TYPE)) as DragPayload;
  } catch {
    return null;
  }
}

export function hasDragPayload(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types || []).includes(MIME_TYPE);
}

export function hasInviteDragPayload(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types || []).includes(INVITE_MIME);
}

export function allowDrop(e: DragEvent): void {
  if (hasDragPayload(e)) e.preventDefault();
}
