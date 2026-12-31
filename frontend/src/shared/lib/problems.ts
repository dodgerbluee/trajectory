import { ApiClientError, errorMessage } from './api';

/** Throw it while saving a form to say what has to be fixed first. */
export class FormProblem extends Error {}

/** Why saving failed: the form's or the server's own words when there are any. */
export const problemText = (err: unknown, fallback: string): string =>
  err instanceof FormProblem ? err.message : errorMessage(err, fallback);

/** The server's message when it is about this field, to show beside it. */
export const fieldProblem = (err: unknown, field: string): string | undefined =>
  err instanceof ApiClientError && err.field === field ? err.message : undefined;
