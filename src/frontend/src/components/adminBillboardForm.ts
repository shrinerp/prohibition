/**
 * What still has to be filled in before a billboard can be placed, in the admin's words. Kept
 * apart from the form so the wording and the order can be tested.
 */
export interface BillboardFormState {
  kind: 'lettering' | 'artwork'
  sponsor: string
  lines: readonly string[]
  /** Whether artwork has been picked or is already saved with the board. */
  hasArtwork: boolean
  maxLine: number
}

/** The first thing missing, or an empty string when the board is ready to place. */
export function billboardFormMissing(f: BillboardFormState): string {
  const content = f.kind === 'artwork'
    ? (f.hasArtwork ? '' : 'Choose the artwork file')
    : !f.lines.some(l => l.trim()) ? 'Write at least the top line'
    : f.lines.some(l => l.trim().length > f.maxLine) ? `Shorten the line that is over ${f.maxLine} characters`
    : ''
  // What goes on the board comes first: someone who has not got that far is not stuck yet.
  if (content) return content
  return f.sponsor.trim() ? '' : 'Add a sponsor name at the top of the form'
}
