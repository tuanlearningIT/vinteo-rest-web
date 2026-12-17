import type { CSSProperties, FC } from 'react';

export interface VirtualSpacerRowProps {
  height: number;
  colSpan: number;
  rowHeight: number;
}

/**
 * Dòng đệm ảo hóa chuẩn RMX/Điểm cầu: không nhận hover/click, hiển thị skeleton nhẹ khi cuộn nhanh.
 */
export const VirtualSpacerRow: FC<VirtualSpacerRowProps> = ({ height, colSpan, rowHeight }) => {
  if (height <= 0) return null;
  return (
    <tr aria-hidden="true" className="rmx-virtual-spacer-row">
      <td
        colSpan={colSpan}
        className="rmx-virtual-skeleton"
        style={{ height, ['--rmx-skel-row-h' as string]: `${rowHeight}px` } as CSSProperties}
      />
    </tr>
  );
};
