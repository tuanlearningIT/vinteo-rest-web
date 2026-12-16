import { useState, type FC } from 'react';
import { MessageSquare, SlidersHorizontal } from 'lucide-react';
import { BANDWIDTH_KBPS_OPTIONS, type ConferenceSummary } from '@/types/vinteo';

export interface BannerStyleOptions {
  size?: number;
  position?: number;
  speed?: number;
  repeat?: number;
  opacity?: number;
  color?: string;
  background?: string;
  clear?: boolean;
}

export interface BannerPanelProps {
  conf: ConferenceSummary;
  selectedIds: string[];
  onSendMessage: (text: string, ids?: string[], style?: BannerStyleOptions) => Promise<boolean | void>;
  onSaveMediaConfig?: (cfg: {
    audioChannels?: number;
    maxBandwidthTx?: number;
    maxBandwidthRx?: number;
  }) => Promise<void>;
}

const FONT_SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const POSITIONS = [
  { value: 1, label: 'Dưới cùng (1)' },
  { value: 3, label: 'Phía dưới (3)' },
  { value: 5, label: 'Giữa (5)' },
  { value: 8, label: 'Phía trên (8)' },
  { value: 10, label: 'Trên cùng (10)' },
] as const;
const SPEEDS = [
  { value: 0, label: 'Đứng yên (0)' },
  { value: 1, label: 'Chậm (1)' },
  { value: 2, label: 'Vừa (2)' },
  { value: 3, label: 'Nhanh (3)' },
  { value: 4, label: 'Rất nhanh (4)' },
  { value: 5, label: 'Tối đa (5)' },
] as const;
const REPEATS = [0, 1, 2, 3, 5, 10] as const;

export const BannerPanel: FC<BannerPanelProps> = ({ conf, selectedIds, onSendMessage, onSaveMediaConfig }) => {
  const [bannerText, setBannerText] = useState('');
  const [size, setSize] = useState<number>(6);
  const [position, setPosition] = useState<number>(1);
  const [speed, setSpeed] = useState<number>(2);
  const [repeat, setRepeat] = useState<number>(2);
  const [opacity, setOpacity] = useState<number>(80);
  const [color, setColor] = useState('#ffffff');
  const [background, setBackground] = useState('#000000');
  const [sending, setSending] = useState(false);
  const [audioChannels, setAudioChannels] = useState<number>(conf.audioChannels ?? 2);
  const [maxBwTx, setMaxBwTx] = useState<number>(conf.maxBandwidthTx ?? 2048);
  const [maxBwRx, setMaxBwRx] = useState<number>(conf.maxBandwidthRx ?? 2048);
  const [savingCfg, setSavingCfg] = useState(false);

  const handleClear = async () => {
    if (!conf.active || sending) return;
    setSending(true);
    try {
      await onSendMessage('', selectedIds.length ? selectedIds : undefined, { clear: true });
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
          <MessageSquare size={13} color="var(--text-accent)" />
          Gửi thông báo chữ chạy (Banner) lên màn hình phòng họp
        </div>
        <form
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!conf.active || sending || !bannerText.trim()) return;
            setSending(true);
            try {
              const ok = await onSendMessage(
                bannerText.trim(),
                selectedIds.length ? selectedIds : undefined,
                { size, position, speed, repeat, opacity, color, background }
              );
              if (ok !== false) setBannerText('');
            } finally {
              setSending(false);
            }
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              className="ops-input ops-input--sm"
              style={{ flex: '1 1 200px', minWidth: 0 }}
              aria-label="Nội dung thông báo chữ chạy"
              placeholder="Nhập nội dung thông báo..."
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
            />
            <button type="submit" className="ops-btn ops-btn--sm ops-btn--primary" disabled={!conf.active || sending || !bannerText.trim()}>
              {sending ? 'Đang gửi...' : 'Gửi Banner'}
            </button>
            <button
              type="button"
              className="ops-btn ops-btn--sm ops-btn--red-soft"
              disabled={!conf.active || sending}
              onClick={() => void handleClear()}
              title="Xóa thông báo đang hiển thị trên màn hình"
            >
              Tắt Banner
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 11 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
              <span>Cỡ chữ:</span>
              <select
                className="ops-select ops-select--sm"
                aria-label="Cỡ chữ Banner (1-10)"
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                style={{ width: 64 }}
              >
                {FONT_SIZES.map((sz) => (
                  <option key={sz} value={sz}>Mức {sz}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
              <span>Vị trí:</span>
              <select
                className="ops-select ops-select--sm"
                aria-label="Vị trí Banner"
                value={position}
                onChange={(e) => setPosition(Number(e.target.value))}
                style={{ width: 116 }}
              >
                {POSITIONS.map((pos) => (
                  <option key={pos.value} value={pos.value}>{pos.label}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
              <span>Tốc độ:</span>
              <select
                className="ops-select ops-select--sm"
                aria-label="Tốc độ chữ chạy"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                style={{ width: 108 }}
              >
                {SPEEDS.map((sp) => (
                  <option key={sp.value} value={sp.value}>{sp.label}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
              <span>Lặp:</span>
              <select
                className="ops-select ops-select--sm"
                aria-label="Số lần lặp Banner"
                value={repeat}
                onChange={(e) => setRepeat(Number(e.target.value))}
                style={{ width: 68 }}
              >
                {REPEATS.map((rep) => (
                  <option key={rep} value={rep}>{rep === 0 ? 'Liên tục' : `${rep} lần`}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
              <span>Mờ nền:</span>
              <select
                className="ops-select ops-select--sm"
                aria-label="Độ mờ nền Banner"
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                style={{ width: 64 }}
              >
                {[0, 30, 50, 80, 100].map((op) => (
                  <option key={op} value={op}>{op}%</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }} title="Màu chữ">
              <span>Chữ:</span>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--border-default)', borderRadius: 0, cursor: 'pointer' }} />
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }} title="Màu nền">
              <span>Nền:</span>
              <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--border-default)', borderRadius: 0, cursor: 'pointer' }} />
            </label>
          </div>
        </form>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {selectedIds.length > 0
            ? `Đang chọn ${selectedIds.length} điểm cầu — chỉ gửi tới các điểm cầu đã chọn.`
            : 'Chưa chọn điểm cầu — gửi tới toàn bộ phòng họp.'}
        </div>
      </div>

      <div className="ops-subpanel" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12 }}>
            <SlidersHorizontal size={13} color="var(--text-accent)" />
            Cấu hình phòng · Media & Băng thông
          </span>
          <span className="ops-mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            #{conf.number || conf.id}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, fontSize: 11 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3, color: 'var(--text-secondary)' }}>
            <span>Audio channels</span>
            <select
              className="ops-select ops-select--sm"
              value={audioChannels}
              onChange={(e) => setAudioChannels(Number(e.target.value))}
            >
              <option value={1}>Mono (1 CH)</option>
              <option value={2}>Stereo (2 CH)</option>
              <option value={4}>Multi (4 CH)</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3, color: 'var(--text-secondary)' }}>
            <span>Max BW TX (kbps)</span>
            <select
              className="ops-select ops-select--sm"
              value={maxBwTx}
              onChange={(e) => setMaxBwTx(Number(e.target.value))}
            >
              {BANDWIDTH_KBPS_OPTIONS.map((v) => (
                <option key={v} value={v}>{v} kbps</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3, color: 'var(--text-secondary)' }}>
            <span>Max BW RX (kbps)</span>
            <select
              className="ops-select ops-select--sm"
              value={maxBwRx}
              onChange={(e) => setMaxBwRx(Number(e.target.value))}
            >
              {BANDWIDTH_KBPS_OPTIONS.map((v) => (
                <option key={v} value={v}>{v} kbps</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
          <span>
            Trạng thái: <b style={{ color: 'var(--text-primary)' }}>{conf.active ? 'Đang hoạt động' : 'Chưa bật'}</b>
            {conf.locked ? ' · Đã khóa' : ''}
          </span>
          <button
            type="button"
            className="ops-btn ops-btn--xs ops-btn--primary"
            disabled={savingCfg || !onSaveMediaConfig}
            onClick={async () => {
              if (!onSaveMediaConfig) return;
              setSavingCfg(true);
              try {
                await onSaveMediaConfig({
                  audioChannels,
                  maxBandwidthTx: maxBwTx,
                  maxBandwidthRx: maxBwRx,
                });
              } finally {
                setSavingCfg(false);
              }
            }}
          >
            {savingCfg ? 'Đang lưu...' : 'Áp dụng cấu hình'}
          </button>
        </div>
      </div>
    </div>
  );
};
