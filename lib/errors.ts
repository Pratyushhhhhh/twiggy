/** An expected failure with a stable code, safe to show to users and agents. */
export class TwiggyError extends Error {
  constructor(
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
    public status = 400,
  ) {
    super(message);
  }
}
