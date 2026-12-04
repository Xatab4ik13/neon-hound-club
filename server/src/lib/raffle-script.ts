/** Победитель слота по заранее заданному списку (null — слот не заполнен). */
export function pickScriptedUserId(scripted: string[], slot: number): string | null {
  return scripted[slot] ?? null;
}
