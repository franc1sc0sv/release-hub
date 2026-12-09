import { Injectable } from '@nestjs/common'
import type { TxClient } from '@release-hub/db'
import { IPullRequestRepository } from '../interfaces/pull-request.repository'
import type { IUpdatePrAiFields } from '../interfaces/pull-request.repository'
import type {
  IPullRequest,
  ICreatePullRequestData,
  ITicketLink,
  IReleasePullRequestsPageFilters,
  IPullRequestsPage,
  IPreparedPullRequest,
} from '../interfaces/release.interfaces'
import type { TicketSource } from '../../../common/types/ticket-source.enum'
import { buildPullRequestChildRows } from '../utils/build-pull-request-child-rows'

const MAX_RELEASE_PULL_REQUESTS_PAGE_LIMIT = 50

type PrRow = {
  id: string
  number: number
  title: string
  body: string | null
  author: string
  mergedAt: Date
  releaseId: string
  featureId: string | null
  aiConfidence: number | null
  aiRationale: string | null
  summary: string | null
  summaryEditedAt: Date | null
  pendingAddition: boolean
  commits: Array<{
    id: string
    pullRequestId: string
    sha: string
    message: string
    author: string
    committedAt: Date
  }>
  ticketLinks: Array<{
    id: string
    pullRequestId: string
    issueId: string
    source: string
    url: string
    title: string
    description: string | null
    confidence: number
  }>
}

@Injectable()
export class PullRequestRepository extends IPullRequestRepository {
  findById = async (id: string, tx: TxClient): Promise<IPullRequest | null> => {
    const row = await tx.pullRequest.findFirst({
      where: { id },
      include: { commits: true, ticketLinks: true },
    })
    if (!row) return null
    return this.toIPullRequest(row)
  }

  findAllByRelease = async (releaseId: string, tx: TxClient): Promise<IPullRequest[]> => {
    const rows = await tx.pullRequest.findMany({
      where: { releaseId, release: { deletedAt: null } },
      include: { commits: true, ticketLinks: true },
      orderBy: { number: 'asc' },
    })
    return rows.map((row) => this.toIPullRequest(row))
  }

  findPageByRelease = async (
    filters: IReleasePullRequestsPageFilters,
    tx: TxClient,
  ): Promise<IPullRequestsPage> => {
    const limit = Math.min(filters.limit, MAX_RELEASE_PULL_REQUESTS_PAGE_LIMIT)
    const search = filters.search?.trim() ?? ''
    const searchedNumber = search && /^\d+$/.test(search) ? Number.parseInt(search, 10) : null

    const where = {
      releaseId: filters.releaseId,
      release: { deletedAt: null },
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' as const } },
          ...(searchedNumber !== null ? [{ number: searchedNumber }] : []),
        ],
      }),
    }

    const [totalCount, rows] = await Promise.all([
      tx.pullRequest.count({ where }),
      tx.pullRequest.findMany({
        where,
        include: { commits: true, ticketLinks: true },
        orderBy: { number: 'asc' },
        take: limit,
        skip: filters.offset,
      }),
    ])

    const items = rows.map((row) => this.toIPullRequest(row))

    return { items, totalCount, hasMore: filters.offset + items.length < totalCount }
  }

  assignToFeature = async (prId: string, featureId: string, tx: TxClient): Promise<IPullRequest> => {
    const row = await tx.pullRequest.update({
      where: { id: prId },
      data: { featureId },
      include: { commits: true, ticketLinks: true },
    })
    return this.toIPullRequest(row)
  }

  upsert = async (data: ICreatePullRequestData, tx: TxClient): Promise<IPullRequest> => {
    const row = await tx.pullRequest.upsert({
      where: {
        releaseId_number: {
          releaseId: data.releaseId,
          number: data.number,
        },
      },
      update: {
        title: data.title,
        body: data.body,
        author: data.author,
        mergedAt: data.mergedAt,
      },
      create: {
        number: data.number,
        title: data.title,
        body: data.body,
        author: data.author,
        mergedAt: data.mergedAt,
        releaseId: data.releaseId,
        pendingAddition: data.pendingAddition ?? false,
      },
      include: { commits: true, ticketLinks: true },
    })
    return this.toIPullRequest(row)
  }

  createManyForRelease = async (
    releaseId: string,
    pullRequests: IPreparedPullRequest[],
    options: { pendingAddition: boolean },
    tx: TxClient,
  ): Promise<number> => {
    if (pullRequests.length === 0) return 0

    const inserted = await tx.pullRequest.createManyAndReturn({
      data: pullRequests.map((pr) => ({
        number: pr.number,
        title: pr.title,
        body: pr.body,
        author: pr.author,
        mergedAt: pr.mergedAt,
        releaseId,
        pendingAddition: options.pendingAddition,
      })),
      select: { id: true, number: true },
      skipDuplicates: true,
    })

    const idByNumber = new Map(inserted.map((row) => [row.number, row.id]))
    const { commits, ticketLinks } = buildPullRequestChildRows(pullRequests, idByNumber)

    if (commits.length > 0) {
      await tx.commit.createMany({ data: commits, skipDuplicates: true })
    }
    if (ticketLinks.length > 0) {
      await tx.ticketLink.createMany({ data: ticketLinks })
    }

    return inserted.length
  }

  updateAiFields = async (prId: string, fields: IUpdatePrAiFields, tx: TxClient): Promise<IPullRequest> => {
    const row = await tx.pullRequest.update({
      where: { id: prId },
      data: {
        featureId: fields.featureId,
        aiConfidence: fields.aiConfidence,
        aiRationale: fields.aiRationale,
      },
      include: { commits: true, ticketLinks: true },
    })
    return this.toIPullRequest(row)
  }

  updateSummary = async (
    prId: string,
    summary: string,
    summaryEditedAt: Date | null,
    tx: TxClient,
  ): Promise<IPullRequest> => {
    const row = await tx.pullRequest.update({
      where: { id: prId },
      data: { summary, summaryEditedAt },
      include: { commits: true, ticketLinks: true },
    })
    return this.toIPullRequest(row)
  }

  clearFeatureAssignment = async (featureId: string, tx: TxClient): Promise<void> => {
    await tx.pullRequest.updateMany({
      where: { featureId },
      data: { featureId: null },
    })
  }

  clearReleaseAssignments = async (releaseId: string, tx: TxClient): Promise<void> => {
    await tx.pullRequest.updateMany({
      where: { releaseId },
      data: { featureId: null, aiConfidence: null, aiRationale: null },
    })
  }

  findPendingAdditionsByRelease = async (releaseId: string, tx: TxClient): Promise<IPullRequest[]> => {
    const rows = await tx.pullRequest.findMany({
      where: { releaseId, pendingAddition: true, release: { deletedAt: null } },
      include: { commits: true, ticketLinks: true },
      orderBy: { number: 'asc' },
    })
    return rows.map((row) => this.toIPullRequest(row))
  }

  clearPendingAddition = async (prId: string, tx: TxClient): Promise<IPullRequest> => {
    const row = await tx.pullRequest.update({
      where: { id: prId },
      data: { pendingAddition: false },
      include: { commits: true, ticketLinks: true },
    })
    return this.toIPullRequest(row)
  }

  private toITicketLink(row: {
    id: string
    pullRequestId: string
    issueId: string
    source: string
    url: string
    title: string
    description: string | null
    confidence: number
  }): ITicketLink {
    return {
      id: row.id,
      pullRequestId: row.pullRequestId,
      issueId: row.issueId,
      source: row.source as TicketSource,
      url: row.url,
      title: row.title,
      description: row.description,
      confidence: row.confidence,
    }
  }

  private toIPullRequest(row: PrRow): IPullRequest {
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      body: row.body,
      author: row.author,
      mergedAt: row.mergedAt,
      releaseId: row.releaseId,
      featureId: row.featureId,
      aiConfidence: row.aiConfidence,
      aiRationale: row.aiRationale,
      summary: row.summary,
      summaryEditedAt: row.summaryEditedAt,
      pendingAddition: row.pendingAddition,
      commits: row.commits.map((c) => ({
        id: c.id,
        pullRequestId: c.pullRequestId,
        sha: c.sha,
        message: c.message,
        author: c.author,
        committedAt: c.committedAt,
      })),
      ticketLinks: row.ticketLinks.map((t) => this.toITicketLink(t)),
    }
  }
}
