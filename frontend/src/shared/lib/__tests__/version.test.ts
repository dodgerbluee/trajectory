import { describe, expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { fakeServer, ok } from '@/test/server';
import { releaseUrl, useVersion } from '../version';

describe('releaseUrl', () => {
  it('opens the release itself, or the list for other builds', () => {
    const releases = 'https://github.com/trajectoryapp/trajectory/releases';
    expect(releaseUrl('0.2.1')).toBe(`${releases}/tag/v0.2.1`);
    expect(releaseUrl('dev')).toBe(releases);
    expect(releaseUrl(null)).toBe(releases);
  });
});

describe('useVersion', () => {
  it('is what the server says it runs', async () => {
    fakeServer({ 'GET /api/version': () => ok({ version: '1.4.2' }) });
    const { result } = renderHook(() => useVersion());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe('1.4.2'));
  });
});
