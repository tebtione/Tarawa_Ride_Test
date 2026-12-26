import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAttemptAuthentication,
  offlineAuthMessage,
  resolveSystemTheme,
} from '../src/lib/offlineAuthPolicy.ts';

test('offline authentication and account lookup are blocked', () => {
  assert.equal(canAttemptAuthentication(false), false);
  assert.equal(canAttemptAuthentication(true), true);
  assert.match(offlineAuthMessage('sign-in'), /offline/i);
  assert.match(offlineAuthMessage('register'), /offline/i);
  assert.match(offlineAuthMessage('find-account'), /offline/i);
});

test('saved theme wins over system theme', () => {
  assert.equal(resolveSystemTheme('dark', false), 'dark');
  assert.equal(resolveSystemTheme('light', true), 'light');
});

test('system theme is used only without an explicit saved theme', () => {
  assert.equal(resolveSystemTheme(null, true), 'dark');
  assert.equal(resolveSystemTheme(null, false), 'light');
  assert.equal(resolveSystemTheme('unexpected', true), 'dark');
});
