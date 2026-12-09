// @vitest-environment jsdom
import { addRecent, clearRecent, listRecent, removeRecent, selectRecent, type RecentProject } from '../../src/app/recentProjects'

const { records } = vi.hoisted(() => ({ records: new Map<string, RecentProject>() }))
vi.mock('../../src/app/recentDatabase', () => ({
  getRecentDatabase: vi.fn(async () => ({
    put: async (_store: string, project: RecentProject) => { records.set(project.id, project) },
    getAll: async () => [...records.values()],
    delete: async (_store: string, id: string) => { records.delete(id) },
    clear: async () => { records.clear() },
  })),
}))
const project = (id: string, updatedAt: number): RecentProject => ({ id, updatedAt, title: `Song ${id}`, kind: 'auto', route: '/audio/auto' })
beforeEach(() => records.clear())

it('adds, lists, replaces, removes and clears records through the lazy database boundary', async () => {
  await addRecent(project('a', 1)); await addRecent(project('b', 2))
  expect((await listRecent()).map(value => value.id)).toEqual(['b', 'a'])
  await addRecent({ ...project('a', 3), title: 'Updated title' })
  expect(await listRecent(1)).toEqual([{ ...project('a', 3), title: 'Updated title' }])
  await removeRecent('a')
  expect((await listRecent()).map(value => value.id)).toEqual(['b'])
  await clearRecent()
  expect(await listRecent()).toEqual([])
})

it('sorts and limits without mutating input; handles negative and fractional limits', () => {
  const values = [project('b', 2), project('a', 2), project('c', 1)]
  expect(selectRecent(values, 2.9).map(value => value.id)).toEqual(['a', 'b'])
  expect(values.map(value => value.id)).toEqual(['b', 'a', 'c'])
  expect(selectRecent(values, -1)).toEqual([])
  expect(selectRecent(values, Number.NaN)).toHaveLength(3)
})

it('rejects external routes and invalid dates before writing', async () => {
  await expect(addRecent({ ...project('x', 1), route: 'https://evil.example' })).rejects.toThrow('Invalid recent project')
  await expect(addRecent(project('x', NaN))).rejects.toThrow('Invalid recent project')
  expect(selectRecent([{ ...project('x', 1), route: '//evil.example' }])).toEqual([])
  expect(records.size).toBe(0)
})
