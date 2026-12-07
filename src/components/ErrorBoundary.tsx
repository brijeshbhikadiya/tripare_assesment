import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../theme/theme';

interface Props {
  /** Feature name, used in logs and the fallback message */
  label: string;
  children: ReactNode;
  onReset?: () => void;
}

interface State {
  error: Error | null;
}

/**
 * Feature-level error boundary: a crash in the gallery must not take down the list.
 * Wraps: whole app (last resort), list screen, each detail tab.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Production: forward to Sentry/Crashlytics here.
    console.error(`[ErrorBoundary:${this.props.label}]`, error, info.componentStack);
  }

  private reset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  override render(): ReactNode {
    if (this.state.error !== null) {
      return <ErrorFallback label={this.props.label} message={this.state.error.message} onRetry={this.reset} />;
    }
    return this.props.children;
  }
}

function ErrorFallback({ label, message, onRetry }: { label: string; message: string; onRetry: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]} accessibilityRole="alert">
      <Text style={[styles.title, { color: colors.text }]}>{label} ran into a problem</Text>
      <Text style={[styles.message, { color: colors.textMuted }]} numberOfLines={3}>
        {message}
      </Text>
      <Pressable
        onPress={onRetry}
        style={[styles.button, { backgroundColor: colors.primary }]}
        accessibilityRole="button"
        accessibilityLabel={`Retry ${label}`}
      >
        <Text style={[styles.buttonText, { color: colors.onPrimary }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function withErrorBoundary<P extends object>(Wrapped: React.ComponentType<P>, label: string) {
  function Bounded(props: P) {
    return (
      <ErrorBoundary label={label}>
        <Wrapped {...props} />
      </ErrorBoundary>
    );
  }
  Bounded.displayName = `withErrorBoundary(${label})`;
  return Bounded;
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: 14, textAlign: 'center' },
  buttonText: { fontWeight: '600' },
  button: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, marginTop: 8 },
});
