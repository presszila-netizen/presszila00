/** Escape an untrusted text cell so spreadsheet programs do not run formulas. */
export function textCell(value: string): string {
  // Control characters are checked deliberately to block spreadsheet formulas.
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"','""')}"`;
}
/** Only validated server-generated numeric strings may remain numeric in CSV. */
export function numberCell(value: string): string {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) throw new Error('Invalid numeric export value');
  return value;
}
export function csvLine(cells: string[]): string { return cells.join(',') + '\r\n'; }
