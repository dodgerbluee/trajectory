import { describe, expect, it } from 'vitest';
import { passwordProblem } from '../validation';

describe('passwordProblem', () => {
  it('asks for what the server asks for', () => {
    expect(passwordProblem('Ab1!')).toMatch('8 characters');
    for (const weak of ['alllower1!', 'ALLUPPER1!', 'NoNumber!!', 'NoSymbol11']) {
      expect(passwordProblem(weak)).toMatch('symbol');
    }
    expect(passwordProblem('Good-pass1')).toBeUndefined();
  });
});
