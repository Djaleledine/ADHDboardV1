"use client";

import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected runtime error",
    };
  }

  override componentDidCatch(error: Error): void {
    console.error("[VeloCanvas ErrorBoundary]", error);
  }

  private handleRecover = () => {
    this.setState({ hasError: false, message: "" });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="w-full h-full min-h-[200px] flex flex-col items-center justify-center p-6 bg-[var(--vc-bg)] text-[var(--vc-text)] gap-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-[var(--vc-danger)]">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="text-center max-w-md space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--vc-text)]">
              {this.props.fallbackTitle ?? "Workspace Recovered from an Error"}
            </h2>
            <p className="text-xs font-mono text-[var(--vc-danger)] bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-xl px-3 py-2 break-words">
              {this.state.message}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)] text-xs font-bold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry Render
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl os-surface-btn border text-xs font-semibold"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
