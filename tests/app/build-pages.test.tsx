// @vitest-environment jsdom
import { computeBasePath } from '../../scripts/build-pages.mjs'

it.each([
  [{}, './'],
  [{ GITHUB_REPOSITORY: 'owner/swar-studio' }, '/swar-studio/'],
  [{ GITHUB_REPOSITORY: 'owner/owner.github.io' }, '/'],
  [{ GITHUB_REPOSITORY: 'owner/other', BASE_PATH: '/chosen/' }, '/chosen/'],
  [{ BASE_PATH: 'nested/app' }, '/nested/app/'],
  [{ BASE_PATH: './' }, './'],
  [{ BASE_PATH: '/' }, '/'],
])('computes Pages base for %j', (env, expected) => {
  expect(computeBasePath(env)).toBe(expected)
})
it.each(['https://example.test', '../escape', '//example.test', 'foo?query'])('rejects invalid BASE_PATH %s', BASE_PATH => {
  expect(() => computeBasePath({ BASE_PATH })).toThrow('BASE_PATH')
})
