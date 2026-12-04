import { useState, type FC } from 'react';
import { MessageSquare } from 'lucide-react';
import type { ConferenceSummary } from '@/types/vinteo';

export interface BannerPanelProps {
  conf: ConferenceSummary;
  selectedIds: string[];
  onSendMessage: (text: string, ids?: string[]) => Promise<void>;
}

export const BannerPanel: FC<BannerPanelProps> = ({ conf, selectedIds, onSendMessage }) => {
  const [bannerText, setBannerText] = useState('');
  const [sending, setSending] = useState(false);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
      <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
          <MessageSquare size={13} color="var(--text-accent)" />
          Gửi thông báo chữ chạy (Banner) lên màn hình phòng họp
        </div>
        <form
          style={{ display: 'flex', gap: 6 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!conf.active || sending || !bannerText.trim()) return;
            setSending(true);
            try {
              await onSendMessage(bannerText.trim(), selectedIds.length ? selectedIds : undefined);
              setBannerText('');
            } finally {
              setSending(false);
            }
          }}
        >
          <input
            className="ops-input ops-input--sm"
            style={{ flex: 1 }}
            aria-label="Nội dung thông báo chữ chạy"
            placeholder="Nhập nội dung thông báo..."
            value={bannerText}
            onChange={(e) => setBannerText(e.target.value)}
          />
          <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={!conf.active || sending || !bannerText.trim()}>
            {sending ? 'Đang gửi...' : 'Gửi Banner'}
          </button>
        </form>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {selectedIds.length > 0
            ? `Đang chọn ${selectedIds.length} điểm cầu — chỉ gửi tới các điểm cầu đã chọn.`
            : 'Chưa chọn điểm cầu — gửi tới toàn bộ phòng họp.'}
        </div>
      </div>

      <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 700, fontSize: 12 }}>Thông tin phiên hội nghị</div>
        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'grid', gridTemplateColumns: '110px 1fr', gap: '4px 8px' }}>
          <span style={{ color: 'var(--text-muted)' }}>Số phòng:</span>
          <span className="ops-mono" style={{ fontWeight: 700 }}>{conf.number || conf.id}</span>
          <span style={{ color: 'var(--text-muted)' }}>Tên hội nghị:</span>
          <span style={{ fontWeight: 600 }}>{conf.name}</span>
          <span style={{ color: 'var(--text-muted)' }}>Trạng thái:</span>
          <span>{conf.active ? 'Đang hoạt động' : 'Chưa bật'}</span>
          <span style={{ color: 'var(--text-muted)' }}>Ghi hình (REC):</span>
          <span>{conf.recording ? 'Đang ghi hình' : 'Tắt'}</span>
        </div>
      </div>
    </div>
  );
};
