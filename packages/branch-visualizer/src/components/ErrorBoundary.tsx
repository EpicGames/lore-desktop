// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Component, type ReactNode } from "react";

interface IErrorBoundaryProps {
  children: ReactNode;
  renderError: (error: Error) => ReactNode;
}

interface IErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<
  IErrorBoundaryProps,
  IErrorBoundaryState
> {
  constructor(props: IErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("Branch Visualizer Error:", error);
  }

  render() {
    if (this.state.error) {
      return this.props.renderError(this.state.error);
    }
    return this.props.children;
  }
}
