import { useState } from 'react';

/**
 * Ventana de filas visibles. El resto no se monta, igual que ListView.builder.
 */
export function useBuilderWindow(count, rowHeight = 48, viewport = 440) {
  const [scrollTop, setScrollTop] = useState(0);
  const overscan = 5;
  const page = Math.max(1, Math.ceil(viewport / rowHeight));
  const maxStart = Math.max(0, count - page);
  const start = Math.min(Math.max(0, Math.floor(scrollTop / rowHeight) - overscan), maxStart);
  const end = Math.min(count, start + page + overscan * 2);
  return {
    viewport,
    onScroll: (event) => setScrollTop(event.currentTarget.scrollTop),
    start,
    end,
    padBefore: start * rowHeight,
    padAfter: Math.max(0, (count - end) * rowHeight)
  };
}

export function BuilderPad({ height, colSpan = 1 }) {
  if (!height) return null;
  return (
    <tr aria-hidden="true">
      <td colSpan={colSpan} style={{ height, padding: 0, border: 0 }} />
    </tr>
  );
}
