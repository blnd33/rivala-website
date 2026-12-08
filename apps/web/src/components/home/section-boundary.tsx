'use client';
import { Component, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui/states';

/** Keeps one broken section from taking the whole homepage down. */
export class SectionBoundary extends Component<{ children: ReactNode; message: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Homepage section failed to render', error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="wrap py-10">
          <ErrorState message={this.props.message} />
        </div>
      );
    }
    return this.props.children;
  }
}
