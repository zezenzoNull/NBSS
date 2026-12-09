import { clearRecent } from './recentProjects'

interface DirectoryEntries {
  keys(): AsyncIterableIterator<string>
}

/** Only removes app-private OPFS data, never user-selected source files or downloads. */
export async function clearLocalData(): Promise<void> {
  if (navigator.storage?.getDirectory) {
    const root = await navigator.storage.getDirectory()
    // DOM typings omit directory iteration unless DOM.Iterable is included.
    const names: string[] = []
    for await (const name of (root as unknown as DirectoryEntries).keys()) names.push(name)
    // Legacy Studio prefixes are persistent project audio, not temporary media.
    for (const name of names) if (!name.startsWith('swar-studio-')) await root.removeEntry(name, { recursive: true })
  }
  if (typeof indexedDB !== 'undefined') await clearRecent()
}
