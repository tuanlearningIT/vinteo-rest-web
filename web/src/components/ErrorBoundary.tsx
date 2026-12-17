import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import i18n from '@/i18n';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || i18n.t('errorBoundary.unknownUiError') };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-canvas)',
          color: 'var(--text-primary)',
          padding: 24,
        }}
      >
        <div
          className="ops-panel"
          style={{
            maxWidth: 460,
            width: '100%',
            padding: 24,
            borderRadius: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--status-danger)' }}>
            <AlertTriangle size={22} />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{i18n.t('errorBoundary.title')}</h2>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            {this.state.message}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="ops-btn ops-btn--sm" onClick={this.handleReset}>
              {i18n.t('errorBoundary.recover')}
            </button>
            <button
              type="button"
              className="ops-btn ops-btn--primary ops-btn--sm"
              onClick={() => window.location.reload()}
            >
              <RotateCcw size={13} />
              {i18n.t('errorBoundary.reload')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
