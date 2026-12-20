// Make the next email sign-in easy (founder 20/12): remember the email on this phone, and ask the browser to save
// the password. Sessions themselves already last (Supabase refreshes them; cookies live 400 days), so this is
// only for after a sign-out, a new phone or the home-screen app.
const KEY = "mbvi-last-email";

/** The email last used to sign in with a password on this phone, or "". */
export function lastEmail(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

type PasswordCredentialCtor = new (d: { id: string; password: string; name?: string }) => Credential;

/** After a password sign-in: keep the email, and let Chrome / Android offer "Save password?" (Safari and
 *  iPhone offer it themselves from the form's autocomplete fields). */
export async function rememberLogin(email: string, password: string, name?: string): Promise<void> {
  try {
    localStorage.setItem(KEY, email.trim().toLowerCase());
  } catch {
    // private mode: nothing to remember
  }
  const PC = (window as unknown as { PasswordCredential?: PasswordCredentialCtor }).PasswordCredential;
  if (!PC || !navigator.credentials?.store) return;
  try {
    await navigator.credentials.store(new PC({ id: email.trim(), password, name }));
  } catch {
    // the person said no, or the browser doesn't allow it here
  }
}
