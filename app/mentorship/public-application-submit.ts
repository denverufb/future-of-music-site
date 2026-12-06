type ApplicationResult = { error: unknown; status: number };
export type ApplicationOutcome = "sent" | "rejected" | "uncertain";

// A lost response does not tell us whether the database saved the application.
// Keep waiting for a late response, but warn applicants not to submit twice.
export async function submitPublicApplication(
  send: () => PromiseLike<ApplicationResult>,
  onDelay: () => void,
  timeoutMs = 15000,
): Promise<ApplicationOutcome> {
  const timer = setTimeout(onDelay, timeoutMs);
  try {
    const result = await send();
    if (!result.error) return "sent";
    return result.status >= 400 && result.status < 500 && result.status !== 408
      ? "rejected"
      : "uncertain";
  } catch {
    return "uncertain";
  } finally {
    clearTimeout(timer);
  }
}
