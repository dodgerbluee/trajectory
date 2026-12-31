import { describe, expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { fakeServer, ok } from '@/test/server';
import { useVersion } from '../version';

describe('useVersion', () => {
  it('is what the server says it runs', async () => {
    fakeServer({ 'GET /api/version': () => ok({ version: '1.4.2' }) });
    const { result } = renderHook(() => useVersion());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe('1.4.2'));
  });
});
