import { useCallback, useState, type MouseEvent } from 'react';
import type { ContextMenuItem, ContextMenuState } from './contextMenuTypes';

export function useContextMenu() {
  const [state, setState] = useState<ContextMenuState>({
    open: false,
    x: 0,
    y: 0,
    items: [],
  });

  const openMenu = useCallback((e: MouseEvent, items: ContextMenuItem[]) => {
    e.preventDefault();
    e.stopPropagation();
    setState({
      open: true,
      x: e.clientX,
      y: e.clientY,
      items,
    });
  }, []);

  const closeMenu = useCallback(() => {
    setState((s) => (s.open ? { ...s, open: false } : s));
  }, []);

  return { menuState: state, openMenu, closeMenu };
}
