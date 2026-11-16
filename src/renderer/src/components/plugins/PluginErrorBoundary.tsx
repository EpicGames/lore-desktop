// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Catches render-time errors from a plugin surface subtree and swaps in a
// neutral fallback so a misbehaving plugin can't take down the host shell.
// A class component because React 19 still only supports render-phase error
// catching on class components.
import log from "electron-log";
import { Component, memo, type CSSProperties, type ReactNode } from "react";

// Minimal host-side fallback chip preserving the "[Plugin failed]" text +
// tooltip contract (ref 22894).
const failedChipStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  height: "100%",
  padding: "0 8px",
  color: "var(--eds-color-foreground-secondary, #a0a0a0)",
  fontSize: 12,
  lineHeight: 1,
};

const FailedChip = memo(function FailedChip(props: {
  readonly tooltip?: string;
}) {
  return (
    <span style={failedChipStyle} title={props.tooltip}>
      [Plugin failed]
    </span>
  );
});

export interface PluginErrorBoundaryProps {
  readonly pluginId: string;
  readonly surfaceId: string;
  readonly children: ReactNode;
  // When this value changes, a previously caught error is cleared and the
  // children are re-attempted. Used by ContributionItem to retry when a
  // plugin's bridge/store transitions from absent to present.
  readonly resetKey?: string;
}

interface PluginErrorBoundaryState {
  readonly error: Error | null;
  // Tracks the last-seen resetKey so getDerivedStateFromProps can detect
  // transitions and clear the error.
  readonly prevResetKey: string | undefined;
}

export class PluginErrorBoundary extends Component<
  PluginErrorBoundaryProps,
  PluginErrorBoundaryState
> {
  state: PluginErrorBoundaryState = { error: null, prevResetKey: undefined };

  static getDerivedStateFromProps(
    props: PluginErrorBoundaryProps,
    state: PluginErrorBoundaryState
  ): Partial<PluginErrorBoundaryState> | null {
    // Reset the caught error when the reset key changes. This lets the
    // boundary retry children after a transient failure (e.g. plugin
    // activation completing). An unconditionally-throwing child will
    // immediately re-throw and re-enter the error state — no loop because
    // getDerivedStateFromError sets error synchronously in the same commit,
    // and React does not re-invoke getDerivedStateFromProps between the
    // throw and the error-state commit.
    if (props.resetKey !== state.prevResetKey) {
      return { error: null, prevResetKey: props.resetKey };
    }
    return null;
  }

  static getDerivedStateFromError(
    error: Error
  ): Partial<PluginErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error): void {
    const { pluginId, surfaceId } = this.props;
    log.error(
      `[plugin-ui] ${pluginId}/${surfaceId} render threw:`,
      error.stack ?? error.message
    );
  }

  render(): ReactNode {
    if (this.state.error) {
      return <FailedChip tooltip={this.state.error.message} />;
    }
    return this.props.children;
  }
}
