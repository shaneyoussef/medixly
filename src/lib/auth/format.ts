/** Shows enough of a number to recognise it, without printing it in full. */
export function maskPhone(phoneE164: string): string {
  const visible = phoneE164.slice(-4);
  return `••• ••• ${visible}`;
}

/** Shows the domain of an email address, never the mailbox. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 0) return "•••";
  return `•••@${email.slice(at + 1)}`;
}
