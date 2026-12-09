export type PendingFileKind = 'auto' | 'studio' | 'video'
const pending = new Map<PendingFileKind, File[]>()

/** Session-only handoff; never serializes or uploads the selected media. */
export function setPendingFiles(kind: PendingFileKind, files: File[]) {
  pending.set(kind, [...files])
}

/** Consumes the handoff once. Feature pages should call this on first mount. */
export function takePendingFiles(kind: PendingFileKind): File[] {
  const files = pending.get(kind) ?? []
  pending.delete(kind)
  return files
}
