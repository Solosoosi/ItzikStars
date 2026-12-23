/** Makes something that people wrote safe to show: no invisible characters, no endless length. */
export function cleanText(raw: unknown, longest: number): string {
  if (typeof raw !== 'string') return '';
  const visible = raw.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...visible].slice(0, longest).join('').trim();
}
