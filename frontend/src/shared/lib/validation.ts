import { todayKey } from './health';

export const PASSWORD_HINT = 'At least 8 characters with uppercase, lowercase, a number and a symbol';

/** The server's rules. Undefined when the password is good enough. */
export function passwordProblem(password: string): string | undefined {
  if (password.length < 8) return 'Use at least 8 characters';
  if (![/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].every((rule) => rule.test(password))) {
    return 'Use an uppercase and a lowercase letter, a number and a symbol';
  }
  return undefined;
}

/** What is wrong with a person's details, by field. Empty when they can be saved. */
export function personProblems(data: { name: string; date_of_birth: string }): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!data.name.trim()) problems.name = 'Name is required';
  if (!data.date_of_birth) problems.date_of_birth = 'Date of birth is required';
  else if (data.date_of_birth > todayKey()) problems.date_of_birth = 'Date of birth cannot be in the future';
  return problems;
}
