import { Component, type ReactNode } from "react";

interface Props {
  /** What failed, for the notice: `MODULE "chart"`, `TOP BAR`. */
  what: string;
  /** When this changes (a reconnect, a link coming up), the boundary tries its children again. */
  resetKey?: string | number;
  /** A way out for a part the user can leave, such as a dialog. */
  onClose?: () => void;
  children: ReactNode;
}

/**
 * Keeps one part that throws (a module with odd settings, a mod that answers oddly) from blanking the whole console:
 * shows what failed in its place, with RETRY. It tries again by itself when `resetKey` changes.
 */
export class ErrorBoundary extends Component<Props, { error: string | null; key: Props["resetKey"] }> {
  state = { error: null as string | null, key: this.props.resetKey };

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }

  static getDerivedStateFromProps(p: Props, s: { error: string | null; key: Props["resetKey"] }) {
    return p.resetKey === s.key ? null : { error: null, key: p.resetKey };
  }

  componentDidCatch(e: unknown) {
    console.error(`${this.props.what} failed`, e);
  }

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <div className="screen amber failed" role="alert">
        {this.props.what} FAILED: {error.toUpperCase()}
        <div className="failed-tools">
          <button type="button" className="chip" onClick={() => this.setState({ error: null })}>
            RETRY
          </button>
          {this.props.onClose && (
            <button type="button" className="chip" onClick={this.props.onClose}>
              CLOSE
            </button>
          )}
        </div>
      </div>
    );
  }
}
