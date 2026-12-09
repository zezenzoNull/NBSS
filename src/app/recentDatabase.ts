import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { RecentProject } from './recentProjects'

interface RecentSchema extends DBSchema {
  projects: { key: string; value: RecentProject }
}
let database: Promise<IDBPDatabase<RecentSchema>> | undefined

/** Lazy boundary so importing the shell never requires IndexedDB. */
export function getRecentDatabase(): Promise<IDBPDatabase<RecentSchema>> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Local project storage is unavailable.'))
  if (!database) {
    database = openDB<RecentSchema>('swar-recent-projects', 1, {
      upgrade(db) { db.createObjectStore('projects', { keyPath: 'id' }) },
      blocking() { void database?.then(db => db.close()); database = undefined },
      terminated() { database = undefined },
    }).catch(error => { database = undefined; throw error })
  }
  return database
}
