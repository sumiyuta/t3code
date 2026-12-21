import { EnvironmentId, ProjectId, ProviderInstanceId, RunId, ThreadId } from "@t3tools/contracts";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { describe, expect, it } from "vite-plus/test";

import {
  buildBoardSnapshot,
  classifyBoardThreadColumn,
  parseBoardSearch,
  resolveBoardCardQuickAction,
  type BoardClassifiableThread,
} from "./boardView.logic";

const ENV_ID = EnvironmentId.make("env-local");
const PROJECT_A = ProjectId.make("proj-a");
const NOW = "2026-12-21T04:00:00.000Z";

function makeProject(overrides: Partial<EnvironmentProject> = {}): EnvironmentProject {
  return {
    environmentId: ENV_ID,
    id: PROJECT_A,
    title: "00_master",
    workspaceRoot: "/Users/ys/00_master",
    repositoryIdentity: null,
    faviconPath: null,
    projectIcon: null,
    defaultModelSelection: null,
    defaultThreadEnvMode: null,
    scripts: [],
    pinnedAt: null,
    archivedAt: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function makeThread(
  id: string,
  overrides: Partial<BoardClassifiableThread> = {},
): BoardClassifiableThread {
  return {
    environmentId: ENV_ID,
    id: ThreadId.make(id),
    projectId: PROJECT_A,
    title: `Thread ${id}`,
    providerInstanceId: ProviderInstanceId.make("codex"),
    modelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-6.3-astra",
    },
    interactionMode: "default",
    branch: null,
    lineage: {
      parentThreadId: null,
      rootThreadId: ThreadId.make(id),
      relationshipToParent: null,
    },
    latestRun: {
      runId: RunId.make(`run-${id}`),
      status: "completed",
      requestedAt: "2026-12-21T03:00:00.000Z",
      startedAt: "2026-12-21T03:00:05.000Z",
      completedAt: "2026-12-21T03:10:00.000Z",
      assistantMessageId: null,
    },
    runtime: {
      status: "completed",
      activeRunId: null,
      providerInstanceId: ProviderInstanceId.make("codex"),
      providerName: null,
      lastError: null,
      updatedAt: "2026-12-21T03:10:00.000Z",
    },
    latestUserMessageAt: "2026-12-21T03:00:00.000Z",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    hasActionableProposedPlan: false,
    pendingBackgroundTasks: [],
    createdAt: "2026-12-21T03:00:00.000Z",
    updatedAt: "2026-12-21T03:10:00.000Z",
    archivedAt: null,
    deletedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    snoozedAt: null,
    pinnedAt: null,
    lastVisitedAt: null,
    linkedPullRequest: null,
    branchPullRequest: null,
    ...overrides,
  };
}

describe("boardView.logic", () => {
  it("classifies snoozed, running, approval, review, and settled threads into 5 columns", () => {
    const snoozed = makeThread("snoozed", {
      snoozedAt: "2026-12-21T03:30:00.000Z",
      snoozedUntil: "2026-12-21T08:00:00.000Z",
    });
    expect(classifyBoardThreadColumn(snoozed, { now: NOW })).toEqual({
      column: "on_hold",
      actionDetail: null,
    });

    const running = makeThread("running", {
      runtime: {
        status: "running",
        activeRunId: RunId.make("run-live"),
        providerInstanceId: ProviderInstanceId.make("codex"),
        providerName: null,
        lastError: null,
        updatedAt: "2026-12-21T03:59:00.000Z",
      },
    });
    expect(classifyBoardThreadColumn(running, { now: NOW })).toEqual({
      column: "in_progress",
      actionDetail: null,
    });

    const approval = makeThread("approval", {
      hasPendingApprovals: true,
    });
    expect(classifyBoardThreadColumn(approval, { now: NOW })).toEqual({
      column: "action_required",
      actionDetail: "approval",
    });

    const completedUnsettled = makeThread("review");
    expect(classifyBoardThreadColumn(completedUnsettled, { now: NOW })).toEqual({
      column: "review",
      actionDetail: null,
    });
    expect(resolveBoardCardQuickAction("review")).toBe("settle");

    const settled = makeThread("settled", {
      settledOverride: "settled",
    });
    expect(classifyBoardThreadColumn(settled, { now: NOW })).toEqual({
      column: "idle",
      actionDetail: null,
    });
    expect(resolveBoardCardQuickAction("idle")).toBe("unsettle");
    expect(resolveBoardCardQuickAction("in_progress")).toBeNull();
  });

  it("wakes a snoozed thread into action_required when a new approval arrives", () => {
    const wokenForApproval = makeThread("woken", {
      snoozedAt: "2026-12-21T03:30:00.000Z",
      snoozedUntil: "2026-12-21T08:00:00.000Z",
      hasPendingApprovals: true,
    });
    expect(classifyBoardThreadColumn(wokenForApproval, { now: NOW })).toEqual({
      column: "action_required",
      actionDetail: "approval",
    });
  });

  it("groups threads into project swimlanes and filters by search query", () => {
    const project = makeProject();
    const t1 = makeThread("t1", { title: "X投稿のOSS確認と導入" });
    const t2 = makeThread("t2", {
      title: "MTG文字起こしのNotion集約",
      settledOverride: "settled",
    });
    const snapshot = buildBoardSnapshot({
      projects: [project],
      threads: [t1, t2],
      delegatedUnderParent: new Set(),
      now: NOW,
    });

    expect(snapshot.totalProjectsCount).toBe(1);
    expect(snapshot.totalSessionsCount).toBe(2);
    expect(snapshot.columnCounts.review).toBe(1);
    expect(snapshot.columnCounts.idle).toBe(1);
    expect(snapshot.swimlanes[0]?.byColumn.review).toHaveLength(1);
    expect(snapshot.swimlanes[0]?.byColumn.idle).toHaveLength(1);

    const filtered = buildBoardSnapshot({
      projects: [project],
      threads: [t1, t2],
      delegatedUnderParent: new Set(),
      now: NOW,
      searchQuery: "Notion",
    });
    expect(filtered.totalSessionsCount).toBe(1);
    expect(filtered.items[0]?.thread.title).toBe("MTG文字起こしのNotion集約");
  });

  it("parses board route search parameters safely", () => {
    expect(
      parseBoardSearch({
        view: "factory",
        q: "slack",
        column: "review",
        selectedEnvironmentId: "env-1",
        selectedThreadId: "thr-1",
      }),
    ).toEqual({
      view: "factory",
      q: "slack",
      column: "review",
      selectedEnvironmentId: "env-1",
      selectedThreadId: "thr-1",
    });
    expect(
      parseBoardSearch({
        view: "invalid",
        selectedEnvironmentId: "env-only",
      }),
    ).toEqual({});
  });
});
