import { describe, expect, it } from 'vitest';
import { passwordProblem } from '../validation';

describe('passwordProblem', () => {
  it('asks for what the server asks for: ten characters of any kind', () => {
    expect(passwordProblem('Ab1!Ab1!x')).toMatch('10 characters');
    expect(passwordProblem('correct horse')).toBeUndefined();
    expect(passwordProblem('alllowercase')).toBeUndefined();
  });
});
