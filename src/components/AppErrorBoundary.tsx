import { Component, type ErrorInfo, type ReactNode } from "react";
import { logAppError, readErrorLog } from "@/lib/nav-guard";

/**
 * Catches render errors of everything below it, writes them to the error log with the
 * component stack (the real cause — nothing is swallowed) and shows a recoverable screen
 * instead of a white page. `resetKey` (the current path) clears the error on navigation,
 * so one broken page never needs an app restart to get out of.
 */
export default class AppErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string; label?: string; compact?: boolean },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    logAppError(`render-error${this.props.label ? `:${this.props.label}` : ""}`, error?.message || String(error), (info.componentStack || "").trim().split("\n").slice(0, 6).join(" | "));
    console.error("[AppErrorBoundary]", error, info.componentStack);
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  copy = () => {
    const text = JSON.stringify({ error: this.state.error?.message, log: readErrorLog().slice(-20) }, null, 2);
    navigator.clipboard?.writeText(text).catch(() => {});
  };
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={`mx-auto flex max-w-xl flex-col items-center gap-3 text-center ${this.props.compact ? "py-6" : "py-24"}`} role="alert">
        <p className="text-lg font-semibold">Something went wrong / حدث خطأ</p>
        <p className="text-xs text-muted-foreground break-all">{this.state.error.message}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button className="h-9 rounded-lg border border-border px-3 text-sm" onClick={() => this.setState({ error: null })}>Retry / إعادة المحاولة</button>
          <button className="h-9 rounded-lg border border-border px-3 text-sm" onClick={() => location.reload()}>Reload / إعادة التحميل</button>
          <button className="h-9 rounded-lg border border-border px-3 text-sm" onClick={this.copy}>Copy diagnostics / نسخ التشخيص</button>
        </div>
      </div>
    );
  }
}
