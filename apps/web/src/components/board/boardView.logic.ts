// @effect-diagnostics globalDate:off -- UI board card timestamp formatting and search parsing.
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import {
  effectiveSnoozed,
  hasQueuedTurnStart,
  hasUnseenRunFailure,
} from "@t3tools/client-runtime/state/thread-settled";
import { isShownUnderParent } from "@t3tools/client-runtime/state/threads";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import {
  EnvironmentId,
  ProviderInstanceId,
  ThreadId,
  type ModelSelection,
  type ScopedProjectRef,
  type ScopedThreadRef,
} from "@t3tools/contracts";

import { normalizeSearchText } from "../../lib/utils";
import { isLatestRunSettled } from "../../session-logic";

export const BOARD_COLUMNS = [
  "on_hold",
  "in_progress",
  "action_required",
  "review",
  "idle",
] as const;

export type BoardColumnId = (typeof BOARD_COLUMNS)[number];

export type BoardViewMode = "kanban" | "table" | "factory";

export type BoardActionDetail =
  | "approval"
  | "user_input"
  | "guest"
  | "failed"
  | "plan_ready"
  | null;

export type BoardQuickAction = "settle" | "unsettle" | null;

export type FactoryModelPreset =
  | "carbon-commander"
  | "astra-high"
  | "astra-medium"
  | "astra-low"
  | "default";

export interface BoardSearch {
  readonly view?: BoardViewMode | undefined;
  readonly q?: string | undefined;
  readonly column?: BoardColumnId | undefined;
  readonly project?: string | undefined;
  readonly selectedEnvironmentId?: EnvironmentId | undefined;
  readonly selectedThreadId?: ThreadId | undefined;
}

export function parseBoardSearch(raw: Record<string, unknown>): BoardSearch {
  const viewRaw = typeof raw.view === "string" ? raw.view : undefined;
  const view: BoardViewMode | undefined =
    viewRaw === "kanban" || viewRaw === "table" || viewRaw === "factory" ? viewRaw : undefined;
  const q = typeof raw.q === "string" && raw.q.trim().length > 0 ? raw.q : undefined;
  const columnRaw = typeof raw.column === "string" ? raw.column : undefined;
  const column: BoardColumnId | undefined = BOARD_COLUMNS.includes(columnRaw as BoardColumnId)
    ? (columnRaw as BoardColumnId)
    : undefined;
  const project =
    typeof raw.project === "string" && raw.project.trim().length > 0 ? raw.project : undefined;
  const selectedEnvironmentId =
    typeof raw.selectedEnvironmentId === "string" && raw.selectedEnvironmentId.length > 0
      ? EnvironmentId.make(raw.selectedEnvironmentId)
      : undefined;
  const selectedThreadId =
    typeof raw.selectedThreadId === "string" && raw.selectedThreadId.length > 0
      ? ThreadId.make(raw.selectedThreadId)
      : undefined;

  return {
    ...(view !== undefined ? { view } : {}),
    ...(q !== undefined ? { q } : {}),
    ...(column !== undefined ? { column } : {}),
    ...(project !== undefined ? { project } : {}),
    ...(selectedEnvironmentId !== undefined && selectedThreadId !== undefined
      ? { selectedEnvironmentId, selectedThreadId }
      : {}),
  };
}

export function resolveModelSelectionForPreset(
  preset: FactoryModelPreset | undefined,
): ModelSelection | null {
  if (!preset || preset === "default") return null;
  if (preset === "carbon-commander") {
    return {
      instanceId: ProviderInstanceId.make("antigravity"),
      model: "gemini-4-carbon",
      options: [{ id: "thought_level", value: "high" }],
    };
  }
  const effort = preset === "astra-low" ? "low" : preset === "astra-medium" ? "medium" : "high";
  return {
    instanceId: ProviderInstanceId.make("codex"),
    model: "gpt-6.3-astra",
    options: [{ id: "reasoningEffort", value: effort }],
  };
}

export function buildCarbonCommanderBrief(input: {
  readonly goal: string;
  readonly workerEffort: "high" | "medium";
  readonly isolation: "shared" | "worktree";
}): string {
  const trimmedGoal = input.goal.trim();
  const isolationNote =
    input.isolation === "worktree"
      ? 'isolation: "worktree"（独立ブランチ並列）'
      : 'isolation: "shared"（同一チェックアウトで段階スライス連続実行）';
  return [
    trimmedGoal,
    "",
    "---",
    "【Carbon 司令塔 × Codex Astra 連続実装プロトコル】",
    "あなたはこのタスクの司令塔（Gemini Carbon High）です。以下の手順でごりごり進めてください：",
    "1. 初回に `orchestrator_capabilities` を1回呼び、ゴールを具体的な実装スライスと明確な検証条件に分解する。",
    `2. 実装・テスト作成は \`delegate_task\` で \`codex\` / \`gpt-6.3-astra\`（\`reasoningEffort: "${input.workerEffort}"\`, ${isolationNote}）へ委任する。`,
    "3. 子タスク完了の自動起床ごとに差分とテスト・型チェック・ビルド結果を検収し、残スライスや修正点があれば新しい `delegate_task` を連続投入して全検証がグリーンになるまで自律完走する（軽微な数行の手直しは自分で直接直す）。",
    "4. 明示的な承認が出るまで commit / push / merge / 本番反映 / 外部投稿は行わず、ボードの「レビュー」列から即判断できる検収サマリを残して完了する。",
  ].join("\n");
}

export type BoardClassifiableThread = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "title"
  | "providerInstanceId"
  | "modelSelection"
  | "interactionMode"
  | "branch"
  | "lineage"
  | "latestRun"
  | "runtime"
  | "blockedOnThreadWait"
  | "latestUserMessageAt"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingUserInputAt"
  | "pendingSubagentRequest"
  | "pendingGuestMessageCount"
  | "hasActionableProposedPlan"
  | "pendingBackgroundTasks"
  | "updatedAt"
  | "createdAt"
  | "archivedAt"
  | "deletedAt"
  | "settledOverride"
  | "snoozedUntil"
  | "snoozedAt"
  | "pinnedAt"
  | "lastVisitedAt"
  | "linkedPullRequest"
  | "branchPullRequest"
> & {
  readonly source?: Pick<EnvironmentThreadShell["source"], "pendingRuntimeRequest">;
};

function resolveBoardActionDetail(thread: BoardClassifiableThread): BoardActionDetail {
  if (
    thread.hasPendingApprovals ||
    thread.pendingSubagentRequest === "approval" ||
    (thread.source?.pendingRuntimeRequest != null &&
      thread.source.pendingRuntimeRequest.kind !== "user_input")
  ) {
    return "approval";
  }
  if (
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest === "user_input" ||
    thread.source?.pendingRuntimeRequest?.kind === "user_input"
  ) {
    return "user_input";
  }
  if ((thread.pendingGuestMessageCount ?? 0) > 0) {
    return "guest";
  }
  if (
    hasUnseenRunFailure(thread) ||
    (thread.runtime?.status === "failed" && thread.settledOverride !== "settled")
  ) {
    return "failed";
  }
  if (
    !thread.hasPendingUserInput &&
    thread.interactionMode === "plan" &&
    isLatestRunSettled(thread.latestRun, thread.runtime) &&
    thread.hasActionableProposedPlan &&
    thread.settledOverride !== "settled"
  ) {
    return "plan_ready";
  }
  return null;
}

function isThreadActivelyWorking(
  thread: BoardClassifiableThread,
  options: { readonly now: string },
): boolean {
  const runtimeStatus = thread.runtime?.status;
  return (
    (runtimeStatus === "running" && thread.blockedOnThreadWait !== true) ||
    runtimeStatus === "waiting" ||
    runtimeStatus === "preparing" ||
    runtimeStatus === "starting" ||
    runtimeStatus === "queued" ||
    hasQueuedTurnStart(thread, options) ||
    (runtimeStatus === "running" && thread.blockedOnThreadWait === true) ||
    backgroundWorkHoldsCompletion(thread.pendingBackgroundTasks ?? [])
  );
}

export function classifyBoardThreadColumn(
  thread: BoardClassifiableThread,
  options: { readonly now: string },
): { readonly column: BoardColumnId; readonly actionDetail: BoardActionDetail } {
  if (effectiveSnoozed(thread, options)) {
    return { column: "on_hold", actionDetail: null };
  }

  const actionDetail = resolveBoardActionDetail(thread);
  if (actionDetail !== null) {
    return { column: "action_required", actionDetail };
  }

  if (isThreadActivelyWorking(thread, options)) {
    return { column: "in_progress", actionDetail: null };
  }

  if (thread.settledOverride === "settled") {
    return { column: "idle", actionDetail: null };
  }

  return { column: "review", actionDetail: null };
}

export function resolveBoardCardQuickAction(column: BoardColumnId): BoardQuickAction {
  if (column === "in_progress") return null;
  if (column === "idle") return "unsettle";
  return "settle";
}

export interface BoardThreadCardItem {
  readonly thread: BoardClassifiableThread;
  readonly threadRef: ScopedThreadRef;
  readonly projectKey: string;
  readonly projectTitle: string;
  readonly column: BoardColumnId;
  readonly actionDetail: BoardActionDetail;
  readonly quickAction: BoardQuickAction;
  readonly providerLabel: string;
  readonly modelLabel: string | null;
  readonly prNumber: number | null;
  readonly activeChildWorkersCount: number;
  readonly totalChildWorkersCount: number;
}

export interface BoardProjectSwimlane {
  readonly projectKey: string;
  readonly projectRef: ScopedProjectRef;
  readonly project: EnvironmentProject;
  readonly totalCount: number;
  readonly activeAttentionCount: number;
  readonly byColumn: Readonly<Record<BoardColumnId, ReadonlyArray<BoardThreadCardItem>>>;
}

export interface BoardSnapshot {
  readonly swimlanes: ReadonlyArray<BoardProjectSwimlane>;
  readonly items: ReadonlyArray<BoardThreadCardItem>;
  readonly columnCounts: Readonly<Record<BoardColumnId, number>>;
  readonly totalProjectsCount: number;
  readonly totalSessionsCount: number;
}

function emptyColumnBuckets(): Record<BoardColumnId, BoardThreadCardItem[]> {
  return {
    on_hold: [],
    in_progress: [],
    action_required: [],
    review: [],
    idle: [],
  };
}

function fallbackProviderLabel(instanceId: ProviderInstanceId | string): string {
  const raw = String(instanceId);
  if (raw === "codex") return "Codex";
  if (raw === "antigravity") return "Antigravity";
  if (raw === "grok") return "Grok";
  if (raw === "cursor") return "Cursor";
  if (raw.startsWith("claudeAgent")) return "Claude";
  return raw;
}

export function buildBoardSnapshot(input: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly threads: ReadonlyArray<BoardClassifiableThread>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly providerLabelsByEnv?: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly now: string;
  readonly searchQuery?: string | undefined;
  readonly columnFilter?: BoardColumnId | undefined;
  readonly projectFilterKey?: string | undefined;
  readonly includeEmptyProjects?: boolean | undefined;
}): BoardSnapshot {
  const normalizedQuery = normalizeSearchText(input.searchQuery ?? "");
  const activeProjects = input.projects.filter((project) => project.archivedAt == null);
  const projectByKey = new Map<string, EnvironmentProject>();
  for (const project of activeProjects) {
    const key = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
    projectByKey.set(key, project);
  }

  const childCountsByRootKey = new Map<string, { active: number; total: number }>();
  for (const thread of input.threads) {
    if (thread.archivedAt != null || thread.deletedAt != null) continue;
    const isChild = isShownUnderParent(
      { environmentId: thread.environmentId, threadId: thread.id },
      thread.lineage,
      input.delegatedUnderParent,
    );
    if (!isChild) continue;
    const ownerThreadId = thread.lineage.rootThreadId ?? thread.lineage.parentThreadId;
    if (!ownerThreadId || ownerThreadId === thread.id) continue;
    const rootKey = `${thread.environmentId}:${ownerThreadId}`;
    const existing = childCountsByRootKey.get(rootKey) ?? { active: 0, total: 0 };
    existing.total += 1;
    if (isThreadActivelyWorking(thread, { now: input.now })) {
      existing.active += 1;
    }
    childCountsByRootKey.set(rootKey, existing);
  }

  const columnCounts: Record<BoardColumnId, number> = {
    on_hold: 0,
    in_progress: 0,
    action_required: 0,
    review: 0,
    idle: 0,
  };

  const bucketsByProjectKey = new Map<string, Record<BoardColumnId, BoardThreadCardItem[]>>();
  const allItems: BoardThreadCardItem[] = [];

  const sortedThreads = [...input.threads].sort((left, right) => {
    const leftPinned = left.pinnedAt != null ? 1 : 0;
    const rightPinned = right.pinnedAt != null ? 1 : 0;
    if (leftPinned !== rightPinned) return rightPinned - leftPinned;
    return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
  });

  for (const thread of sortedThreads) {
    if (thread.archivedAt != null || thread.deletedAt != null) continue;
    if (
      isShownUnderParent(
        { environmentId: thread.environmentId, threadId: thread.id },
        thread.lineage,
        input.delegatedUnderParent,
      )
    ) {
      continue;
    }

    const projectRef = scopeProjectRef(thread.environmentId, thread.projectId);
    const projectKey = scopedProjectKey(projectRef);
    const project = projectByKey.get(projectKey);
    if (!project) continue;
    if (input.projectFilterKey !== undefined && input.projectFilterKey !== projectKey) {
      continue;
    }

    const envProviders = input.providerLabelsByEnv?.get(thread.environmentId);
    const providerLabel =
      envProviders?.get(thread.providerInstanceId) ??
      fallbackProviderLabel(thread.providerInstanceId);
    const modelLabel = thread.modelSelection?.model ? String(thread.modelSelection.model) : null;
    const prNumber = thread.linkedPullRequest?.number ?? thread.branchPullRequest?.number ?? null;
    const childStats = childCountsByRootKey.get(`${thread.environmentId}:${thread.id}`) ?? {
      active: 0,
      total: 0,
    };

    if (normalizedQuery.length > 0) {
      const haystack = normalizeSearchText(
        [
          thread.title,
          project.title,
          providerLabel,
          modelLabel ?? "",
          thread.branch ?? "",
          prNumber !== null ? `#${prNumber}` : "",
        ].join(" "),
      );
      if (!haystack.includes(normalizedQuery)) {
        continue;
      }
    }

    const { column, actionDetail } = classifyBoardThreadColumn(thread, { now: input.now });
    columnCounts[column] += 1;

    if (input.columnFilter !== undefined && input.columnFilter !== column) {
      continue;
    }

    const item: BoardThreadCardItem = {
      thread,
      threadRef: { environmentId: thread.environmentId, threadId: thread.id },
      projectKey,
      projectTitle: project.title,
      column,
      actionDetail,
      quickAction: resolveBoardCardQuickAction(column),
      providerLabel,
      modelLabel,
      prNumber,
      activeChildWorkersCount: childStats.active,
      totalChildWorkersCount: childStats.total,
    };

    allItems.push(item);
    let projectBuckets = bucketsByProjectKey.get(projectKey);
    if (!projectBuckets) {
      projectBuckets = emptyColumnBuckets();
      bucketsByProjectKey.set(projectKey, projectBuckets);
    }
    projectBuckets[column].push(item);
  }

  const swimlanes: BoardProjectSwimlane[] = [];
  for (const project of activeProjects) {
    const projectRef = scopeProjectRef(project.environmentId, project.id);
    const projectKey = scopedProjectKey(projectRef);
    if (input.projectFilterKey !== undefined && input.projectFilterKey !== projectKey) {
      continue;
    }
    const buckets = bucketsByProjectKey.get(projectKey) ?? emptyColumnBuckets();
    const totalCount =
      buckets.on_hold.length +
      buckets.in_progress.length +
      buckets.action_required.length +
      buckets.review.length +
      buckets.idle.length;
    if (totalCount === 0 && !input.includeEmptyProjects) {
      continue;
    }
    const activeAttentionCount =
      buckets.action_required.length * 100 +
      buckets.review.length * 20 +
      buckets.in_progress.length * 10 +
      buckets.on_hold.length;
    swimlanes.push({
      projectKey,
      projectRef,
      project,
      totalCount,
      activeAttentionCount,
      byColumn: buckets,
    });
  }

  swimlanes.sort((left, right) => {
    if (left.activeAttentionCount !== right.activeAttentionCount) {
      return right.activeAttentionCount - left.activeAttentionCount;
    }
    if (left.totalCount !== right.totalCount) {
      return right.totalCount - left.totalCount;
    }
    return left.project.title.localeCompare(right.project.title);
  });

  return {
    swimlanes,
    items: allItems,
    columnCounts,
    totalProjectsCount: swimlanes.length,
    totalSessionsCount: allItems.length,
  };
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatBoardCardTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  const day = String(parsed.getDate()).padStart(2, "0");
  const month = MONTH_SHORT[parsed.getMonth()] ?? "";
  const year = parsed.getFullYear();
  const hours = String(parsed.getHours()).padStart(2, "0");
  const minutes = String(parsed.getMinutes()).padStart(2, "0");
  return `${day} ${month} ${year} ${hours}:${minutes}`;
}
