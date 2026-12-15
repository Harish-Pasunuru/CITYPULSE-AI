"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  label?: string;
}

interface State {
  error: Error | null;
}

/** Contains rendering failures to one module so the rest of the command centre keeps working. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[CITYPULSE] ${this.props.label ?? "module"} failed`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="glass mx-auto mt-6 max-w-xl p-6">
        <p className="font-display text-base text-white">This module could not be displayed</p>
        <p className="mt-2 text-sm text-slate-300">
          The error was contained. Other modules still work. Try switching views or reloading the page.
        </p>
        <p className="mono mt-3 break-words text-xs text-red-200/80">{this.state.error.message}</p>
        <button
          type="button"
          className="btn btn-secondary mt-4"
          onClick={() => this.setState({ error: null })}
        >
          Try again
        </button>
      </div>
    );
  }
}
