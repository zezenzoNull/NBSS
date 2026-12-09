export function exportErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/quota|disk.*full|no space/i.test(message)) return 'Storage is full. Free browser/device space, choose Small quality, or pick a destination on another disk, then try again.'
  if (/out of memory|out of bounds|allocation|oom/i.test(message)) return 'The export ran out of memory. Choose Small quality or fewer clips, or use WebCodecs in Edge/Chrome for disk-backed export.'
  if (/permission|notallowed|not allowed|access.*denied/i.test(message)) return 'The browser could not write the video. Allow file access or choose another destination, then try again.'
  return `${message} Try Small quality or the other export engine if this continues.`
}
