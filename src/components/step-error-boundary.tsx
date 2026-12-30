import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import { reportAppError } from "@/lib/error-reporting";

type Props = {
  children: ReactNode;
  /** Changing this key clears a caught error (e.g. when the wizard step changes). */
  resetKey?: unknown;
  boundary?: string;
};

type State = { error: Error | null };

/**
 * Keeps a failing lazy registration step from bubbling to the root error page.
 * The surrounding stepper and navigation stay usable and the user can retry.
 */
export class StepErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    reportAppError(error, {
      boundary: this.props.boundary ?? "register_steps",
      componentStack: info.componentStack,
    });
  }

  override componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="auth-state" role="alert">
          <h2>{t("This page could not be loaded")}</h2>
          <p>{t("Please check your connection and try again.")}</p>
          <button type="button" className="button" onClick={() => this.setState({ error: null })}>
            {t("Try again")}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
