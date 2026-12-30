import { todayKey } from './health';

/** What is wrong with a person's details, by field. Empty when they can be saved. */
export function personProblems(data: { name: string; date_of_birth: string }): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!data.name.trim()) problems.name = 'Name is required';
  if (!data.date_of_birth) problems.date_of_birth = 'Date of birth is required';
  else if (data.date_of_birth > todayKey()) problems.date_of_birth = 'Date of birth cannot be in the future';
  return problems;
}
