// Trailing unassigned slots are allowed; interior gaps must never shift a winner's slot.
export function raffleScriptNicks(slots: string[]): string[] | null {
  const nicks = slots.map((nick) => nick.trim());
  while (nicks.length && nicks[nicks.length - 1] === "") nicks.pop();
  if (nicks.some((nick) => !nick)) return null;
  return nicks;
}