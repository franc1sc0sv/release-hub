import { describe, expect, it } from 'vitest'
import { FlagRegistryParser } from './flag-registry-parser'

const LIST_FILE = 'src/types/feature-flags.ts'
const REGISTRY_PATH = `${LIST_FILE}, src/feature-flags/`
const parser = new FlagRegistryParser()

const flagFile = (name: string, sign: '+' | '-') => ({
  filename: `src/feature-flags/${name.replaceAll('_', '-')}.d.ts`,
  patch: `@@ -0,0 +1,3 @@\n${sign}interface FeatureFlagRegistry {\n${sign}  ${name.toUpperCase()}: "${name}"\n${sign}}`,
})

describe('parseRegistry', () => {
  it('reads flags on the same line, on their own line, and in lists', () => {
    const content = [
      'export const FEATURE_FLAGS = {',
      '  ENABLE_A: "enable_a",',
      '  ENABLE_B:',
      "    'enable_b',",
      '}',
      'const LIST = ["enable_c", "enable_d"]',
      'export const SINGLE = "enable_e"',
    ].join('\n')

    expect([...parser.parseRegistry(content)]).toEqual(['enable_a', 'enable_b', 'enable_c', 'enable_d', 'enable_e'])
  })

  it('ignores strings that code compares against', () => {
    const content = 'typeof name === "string" && other !== "number" && loose == "boolean"'

    expect([...parser.parseRegistry(content)]).toEqual([])
  })
})

describe('parsePullRequestFiles', () => {
  it('reports only the new flag when a list moves to one file per flag', () => {
    const list = {
      filename: LIST_FILE,
      patch: [
        '@@ -1,4 +1,3 @@',
        '-export const FEATURE_FLAGS = {',
        '-  ENABLE_A: "enable_a",',
        '-  ENABLE_OLD: "enable_old",',
        '-}',
        '+const isFlagName = (name: string | symbol): name is string =>',
        '+  typeof name === "string" && FLAG_NAME.test(name)',
      ].join('\n'),
    }

    const changes = parser.parsePullRequestFiles(
      [flagFile('enable_a', '+'), flagFile('enable_new', '+'), list],
      REGISTRY_PATH,
    )

    expect([...changes.added]).toEqual([['enable_new', 'src/feature-flags/enable-new.d.ts']])
    expect([...changes.removed]).toEqual([['enable_old', LIST_FILE]])
  })

  it('reports a deleted flag file as a removed flag', () => {
    const changes = parser.parsePullRequestFiles([flagFile('enable_a', '-')], REGISTRY_PATH)

    expect([...changes.added]).toEqual([])
    expect([...changes.removed]).toEqual([['enable_a', 'src/feature-flags/enable-a.d.ts']])
  })

  it('ignores files outside the registry and files without a patch', () => {
    const patch = '+  ENABLE_A: "enable_a"'

    const changes = parser.parsePullRequestFiles(
      [
        { filename: 'src/feature-flags-old/a.ts', patch },
        { filename: `${LIST_FILE}x`, patch },
        { filename: LIST_FILE, patch: null },
      ],
      REGISTRY_PATH,
    )

    expect(changes).toEqual({ added: new Map(), removed: new Map() })
  })
})
