export const OUT_OF_CREDIT = "The bot's Claude account is out of credit";

/** Why Claude gave no answer, in words for the person who asked. */
export function claudeProblem(error: unknown): string {
  return error instanceof Error && /credit balance is too low/i.test(error.message) ? OUT_OF_CREDIT : "The bot could not be reached";
}

/** The answer to someone waiting on Claude: the reason when topping up solves it, or else the page's own words. */
export function claudeProblemOr(error: unknown, otherwise: string): string {
  const problem = claudeProblem(error);
  return problem === OUT_OF_CREDIT ? `${problem}. It works again once the account is topped up.` : otherwise;
}
