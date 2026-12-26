export type OfflineAuthOperation = 'sign-in' | 'register' | 'find-account';

export function offlineAuthMessage(operation: OfflineAuthOperation): string {
  if (operation === 'find-account') {
    return 'You are offline. Account lookup is unavailable until connectivity is restored.';
  }
  return 'You are offline. Sign-in navigation is available, but authentication is blocked until connectivity is restored.';
}

export function canAttemptAuthentication(isOnline: boolean): boolean {
  return isOnline;
}

export function resolveSystemTheme(savedTheme: string | null, prefersDark: boolean): 'light' | 'dark' {
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
  return prefersDark ? 'dark' : 'light';
}
