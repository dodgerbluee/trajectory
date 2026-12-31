import { todayKey } from './health';

export const PASSWORD_HINT = 'At least 10 characters';

/** The server's rule. Undefined when the password is good enough. */
export function passwordProblem(password: string): string | undefined {
  return password.length < 10 ? 'Use at least 10 characters' : undefined;
}

/** What is wrong with a person's details, by field. Empty when they can be saved. */
export function personProblems(data: { name: string; date_of_birth: string }): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!data.name.trim()) problems.name = 'Name is required';
  if (!data.date_of_birth) problems.date_of_birth = 'Date of birth is required';
  else if (data.date_of_birth > todayKey()) problems.date_of_birth = 'Date of birth cannot be in the future';
  return problems;
}
