import { describe, expect, it, vi, afterEach } from 'vitest';
import { compactNumber, timeAgo } from './format';

describe('format helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats large numbers compactly', () => {
    expect(compactNumber(950)).toBe('950');
    expect(compactNumber(1234)).toBe('1.2K');
    expect(compactNumber(235000)).toBe('235K');
    expect(compactNumber()).toBe('0');
  });

  it('describes how long ago something happened', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));

    expect(timeAgo('2026-12-10T11:59:50Z')).toBe('just now');
    expect(timeAgo('2026-12-10T09:00:00Z')).toBe('3 hours ago');
    expect(timeAgo('2026-12-09T12:00:00Z')).toBe('yesterday');
    expect(timeAgo('2026-11-10T12:00:00Z')).toBe('last month');
    expect(timeAgo(null)).toBe('');
  });
});
