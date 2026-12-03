type RecoverySession = { access_token: string; user: { id: string } } | null;

// Keep the recovery state scoped to this page load. Finishing it must also
// prevent late auth/session callbacks from reopening the password screen.
export function createRecoveryFlow(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  let token = ["invite", "recovery"].includes(params.get("type") || "") ? params.get("access_token") : null;
  let completed = false;
  return {
    shouldPrompt(event: string, session: RecoverySession, storedUser: string | null) {
      if (completed || !session) return false;
      return event === "PASSWORD_RECOVERY" || Boolean(token && session.access_token === token) || (["RESTORE", "INITIAL_SESSION"].includes(event) && storedUser === session.user.id);
    },
    finish() { completed = true; token = null; },
  };
}

export function isRecoveryHash(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  return ["invite", "recovery"].includes(params.get("type") || "");
}
