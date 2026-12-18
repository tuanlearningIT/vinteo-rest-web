export function isTopmostModal(overlayEl: HTMLElement | null): boolean {
  if (!overlayEl || typeof document === 'undefined') return false;
  if (document.querySelector('[role="menu"]')) return false;
  const overlays = Array.from(
    document.querySelectorAll<HTMLElement>('.ops-modal-overlay, [role="dialog"][aria-modal="true"]')
  );
  if (overlays.length === 0) return false;
  let top = overlays[0];
  let topZ = Number.parseInt(top.style.zIndex || getComputedStyle(top).zIndex || '0', 10) || 0;
  for (let i = 1; i < overlays.length; i += 1) {
    const el = overlays[i];
    const z = Number.parseInt(el.style.zIndex || getComputedStyle(el).zIndex || '0', 10) || 0;
    if (z >= topZ) {
      top = el;
      topZ = z;
    }
  }
  return top === overlayEl;
}
