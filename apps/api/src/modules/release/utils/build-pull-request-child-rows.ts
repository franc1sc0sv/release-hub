import type { ICreateCommitData, IPreparedPullRequest } from '../interfaces/release.interfaces'
import type { ITicketEnrichmentResult } from '../../integration/interfaces/ticket-details.interfaces'

export interface IPullRequestChildRows {
  commits: ICreateCommitData[]
  ticketLinks: ITicketEnrichmentResult[]
}

/**
 * Builds the commit and ticket-link rows for freshly inserted pull requests, so they can be
 * written with one bulk insert each. A pull request missing from `idByNumber` was not inserted
 * (it already existed) and keeps the children it has. Within a pull request, a repeated commit sha
 * or ticket issue id is written once, the last occurrence winning, as the per-row upserts did.
 */
export function buildPullRequestChildRows(
  pullRequests: IPreparedPullRequest[],
  idByNumber: ReadonlyMap<number, string>,
): IPullRequestChildRows {
  const commits = new Map<string, ICreateCommitData>()
  const ticketLinks = new Map<string, ITicketEnrichmentResult>()

  for (const pr of pullRequests) {
    const pullRequestId = idByNumber.get(pr.number)
    if (!pullRequestId) continue

    for (const commit of pr.commits) {
      commits.set(`${pullRequestId}:${commit.sha}`, {
        pullRequestId,
        sha: commit.sha,
        message: commit.message,
        author: commit.author,
        committedAt: commit.committedAt,
      })
    }

    for (const ticket of pr.ticketLinks) {
      ticketLinks.set(`${pullRequestId}:${ticket.issueId}`, {
        pullRequestId,
        issueId: ticket.issueId,
        url: ticket.url,
        title: ticket.title,
        description: ticket.description,
        source: ticket.source,
        confidence: ticket.confidence,
      })
    }
  }

  return { commits: [...commits.values()], ticketLinks: [...ticketLinks.values()] }
}
