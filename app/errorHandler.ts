/** What the bot runs when a command or its reply fails. */
export function HandleError(_context: unknown, props: { error: unknown }): void {
  console.error(props.error instanceof Error ? props.error.stack : props.error);
}
