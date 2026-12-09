import { describe, expect, it } from 'vitest'
import { TicketSource } from '../../../common/types/ticket-source.enum'
import type { IPreparedPullRequest } from '../interfaces/release.interfaces'
import { buildPullRequestChildRows } from './build-pull-request-child-rows'

const committedAt = new Date('2026-12-01T00:00:00Z')

function pr(number: number, overrides: Partial<IPreparedPullRequest> = {}): IPreparedPullRequest {
  return {
    number,
    title: `PR ${number}`,
    body: null,
    author: 'dev',
    mergedAt: committedAt,
    commits: [],
    ticketLinks: [],
    ...overrides,
  }
}

function ticket(issueId: string, title = issueId) {
  return {
    issueId,
    url: `https://linear.app/x/issue/${issueId}`,
    title,
    description: '',
    source: TicketSource.LINEAR,
    confidence: 1,
  }
}

describe('buildPullRequestChildRows', () => {
  it('attaches commits and ticket links to the inserted pull request ids', () => {
    const rows = buildPullRequestChildRows(
      [
        pr(1, {
          commits: [{ sha: 'a', message: 'm', author: 'dev', committedAt }],
          ticketLinks: [ticket('REL-1')],
        }),
        pr(2, { commits: [{ sha: 'b', message: 'm', author: 'dev', committedAt }] }),
      ],
      new Map([
        [1, 'pr-1'],
        [2, 'pr-2'],
      ]),
    )

    expect(rows.commits.map((c) => [c.pullRequestId, c.sha])).toEqual([
      ['pr-1', 'a'],
      ['pr-2', 'b'],
    ])
    expect(rows.ticketLinks.map((t) => [t.pullRequestId, t.issueId])).toEqual([['pr-1', 'REL-1']])
  })

  it('skips pull requests that were not inserted', () => {
    const rows = buildPullRequestChildRows(
      [pr(1, { commits: [{ sha: 'a', message: 'm', author: 'dev', committedAt }], ticketLinks: [ticket('REL-1')] })],
      new Map(),
    )

    expect(rows).toEqual({ commits: [], ticketLinks: [] })
  })

  it('writes a repeated sha or issue id once per pull request, keeping the last', () => {
    const rows = buildPullRequestChildRows(
      [
        pr(1, {
          commits: [
            { sha: 'a', message: 'first', author: 'dev', committedAt },
            { sha: 'a', message: 'second', author: 'dev', committedAt },
          ],
          ticketLinks: [ticket('REL-1', 'old'), ticket('REL-1', 'new')],
        }),
        pr(2, { commits: [{ sha: 'a', message: 'other pr', author: 'dev', committedAt }] }),
      ],
      new Map([
        [1, 'pr-1'],
        [2, 'pr-2'],
      ]),
    )

    expect(rows.commits.map((c) => [c.pullRequestId, c.message])).toEqual([
      ['pr-1', 'second'],
      ['pr-2', 'other pr'],
    ])
    expect(rows.ticketLinks.map((t) => t.title)).toEqual(['new'])
  })
})
