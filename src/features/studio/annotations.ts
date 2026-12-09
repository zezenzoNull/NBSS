import type { Annotation, EditOp } from './project'

/** Move markers/regions with the same sample splice as their audio. */
export function moveAnnotations(items: Annotation[], op: EditOp, oldLength: number, newLength: number): Annotation[] {
  const delta = newLength - oldLength
  let start = op.start, end = 'end' in op ? op.end : op.start
  const crop = op.type === 'crop' || op.type === 'autoTrim'
  if (op.type === 'autoTrim') { start = op.trimStart ?? 0; end = start + newLength }
  const splice = ['cut', 'delete', 'paste', 'insertSilence'].includes(op.type)
  const map = (p: number) => Math.round(Math.max(0, Math.min(newLength,
    crop ? p - start : splice ? p < start ? p : p >= end ? p + delta : start
      : delta && p > start ? p >= end ? p + delta : start + (p - start) * (end - start + delta) / Math.max(1, end - start) : p)))
  return items.filter((a) => crop ? a.end >= start && a.start <= end
    : !(splice && a.start === a.end && a.start >= start && a.start < end))
    .map((a) => ({ ...a, start: map(a.start), end: map(a.end) }))
}
