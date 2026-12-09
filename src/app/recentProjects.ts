import { getRecentDatabase } from './recentDatabase'

export interface RecentProject {
  id: string
  kind: 'auto' | 'studio' | 'video'
  title: string
  /** Unix timestamp in milliseconds. */
  updatedAt: number
  route: string
}

const routes = { auto: '/audio/auto', studio: '/audio/studio', video: '/video' } as const
export function isProjectRoute(project: RecentProject): boolean {
  const base = routes[project.kind]
  return !!base && (project.route === base || project.route.startsWith(`${base}?`))
}

export function selectRecent(projects: RecentProject[], limit = 8): RecentProject[] {
  const count = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 8
  return projects.filter(project => Number.isFinite(project.updatedAt) && isProjectRoute(project))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)).slice(0, count)
}

export async function addRecent(project: RecentProject): Promise<void> {
  if (!project.id || !Number.isFinite(project.updatedAt) || !isProjectRoute(project)) {
    throw new Error('Invalid recent project.')
  }
  await (await getRecentDatabase()).put('projects', { ...project })
}
export async function listRecent(limit = 8): Promise<RecentProject[]> {
  return selectRecent(await (await getRecentDatabase()).getAll('projects'), limit)
}
export async function removeRecent(id: string): Promise<void> {
  await (await getRecentDatabase()).delete('projects', id)
}
export async function clearRecent(): Promise<void> {
  await (await getRecentDatabase()).clear('projects')
}
