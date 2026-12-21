import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ScheduledTask } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";

import { m, type MessageResolver } from "../../i18n/messages";
import type { FactoryModelPreset } from "./boardView.logic";

export const FACTORY_STAGES = ["full_auto", "human_approval", "unautomated"] as const;

export type FactoryStage = (typeof FACTORY_STAGES)[number];

const FactoryStageSchema = Schema.Literals(FACTORY_STAGES);

const FactoryModelPresetSchema = Schema.Literals([
  "carbon-commander",
  "astra-high",
  "astra-medium",
  "astra-low",
  "default",
]);

const StoredFactoryWorkflowSchema = Schema.Struct({
  id: Schema.String,
  projectKey: Schema.String,
  title: Schema.String,
  stage: FactoryStageSchema,
  triggerLabel: Schema.String,
  modelLabel: Schema.String,
  modelPreset: Schema.optionalKey(FactoryModelPresetSchema),
  promptTemplate: Schema.String,
});

export const FactoryRegistryStateSchema = Schema.Struct({
  customWorkflows: Schema.Array(StoredFactoryWorkflowSchema),
  scheduledTaskStageOverrides: Schema.Record(Schema.String, FactoryStageSchema),
});

export type FactoryRegistryState = typeof FactoryRegistryStateSchema.Type;

export const EMPTY_FACTORY_REGISTRY_STATE: FactoryRegistryState = {
  customWorkflows: [],
  scheduledTaskStageOverrides: {},
};

export const FACTORY_REGISTRY_STORAGE_KEY = "t3code:factory-registry:v1";

export interface FactoryWorkflowCardItem {
  readonly id: string;
  readonly projectKey: string;
  readonly title: string;
  readonly stage: FactoryStage;
  readonly triggerLabel: string;
  readonly modelLabel: string;
  readonly modelPreset?: FactoryModelPreset | undefined;
  readonly promptTemplate: string;
  readonly source: "custom" | "scheduled_task";
  readonly scheduledTask?: {
    readonly environmentId: EnvironmentId;
    readonly taskId: ScheduledTask["id"];
    readonly enabled: boolean;
  };
}

export interface ProjectFactoryRow {
  readonly projectKey: string;
  readonly project: EnvironmentProject;
  readonly byStage: Readonly<Record<FactoryStage, ReadonlyArray<FactoryWorkflowCardItem>>>;
  readonly fullAutoCount: number;
  readonly humanApprovalCount: number;
  readonly unautomatedCount: number;
  readonly totalWorkflows: number;
  readonly readinessPercent: number;
  readonly runningSessionsCount: number;
  readonly reviewSessionsCount: number;
}

export interface FactorySnapshot {
  readonly rows: ReadonlyArray<ProjectFactoryRow>;
  readonly totals: {
    readonly fullAutoCount: number;
    readonly humanApprovalCount: number;
    readonly unautomatedCount: number;
    readonly totalWorkflows: number;
    readonly readinessPercent: number;
  };
}

export interface FactoryPresetTemplate {
  readonly key: string;
  readonly title: string;
  readonly stage: FactoryStage;
  readonly triggerLabel: string;
  readonly modelLabel: string;
  readonly modelPreset: FactoryModelPreset;
  readonly promptTemplate: string;
}

export function buildFactoryPresetTemplates(
  resolve: MessageResolver = m,
): ReadonlyArray<FactoryPresetTemplate> {
  return [
    {
      key: "carbon-commander-astra-loop",
      title: resolve(msg("Carbon Commander x Codex Astra Continuous Loop")),
      stage: "human_approval",
      triggerLabel: resolve(msg("Goal / Backlog Intake")),
      modelLabel: resolve(msg("Gemini Carbon (High) -> Codex Astra (High)")),
      modelPreset: "carbon-commander",
      promptTemplate: resolve(
        msg(
          "Act as the Carbon Commander: break this goal into implementation slices, delegate coding & testing to Codex gpt-6.3-astra (high) via delegate_task continuously until every slice and check passes, and stop before commit/push in the Review column.",
        ),
      ),
    },
    {
      key: "issue-intake-carbon-commander",
      title: resolve(msg("Issue Intake (Carbon Commander -> Astra Worktree)")),
      stage: "human_approval",
      triggerLabel: resolve(msg("GitHub Issue (t3-auto)")),
      modelLabel: resolve(msg("Gemini Carbon (High) -> Codex Astra (High)")),
      modelPreset: "carbon-commander",
      promptTemplate: resolve(
        msg(
          "Inspect the labeled GitHub Issue as Carbon Commander, orchestrate Codex gpt-6.3-astra implementation & test iterations in an isolated worktree until green, and park in the Review column without committing or pushing.",
        ),
      ),
    },
    {
      key: "slack-patrol-astra-low",
      title: resolve(msg("Slack Triage & Reply Drafts (Astra Low)")),
      stage: "human_approval",
      triggerLabel: resolve(msg("Every 15m / Slack Bot")),
      modelLabel: resolve(msg("Codex / gpt-6.3-astra (low)")),
      modelPreset: "astra-low",
      promptTemplate: resolve(
        msg(
          "Review recent unread Slack messages for this project, classify into Needs Reply / Candidate Task / FYI, and prepare concise reply drafts without posting externally.",
        ),
      ),
    },
    {
      key: "daily-smoke-patrol",
      title: resolve(msg("Scheduled Smoke & Health Patrol")),
      stage: "full_auto",
      triggerLabel: resolve(msg("Daily 09:00")),
      modelLabel: resolve(msg("Codex / gpt-6.3-astra (low)")),
      modelPreset: "astra-low",
      promptTemplate: resolve(
        msg(
          "Run read-only project health and test checks, and summarize only regressions or anomalies.",
        ),
      ),
    },
    {
      key: "manual-feature-exploration",
      title: resolve(msg("Ad-hoc Spec & Manual Prompting")),
      stage: "unautomated",
      triggerLabel: resolve(msg("Manual thread")),
      modelLabel: resolve(msg("Project default")),
      modelPreset: "default",
      promptTemplate: "",
    },
  ];
}

const APPROVAL_HINT_PATTERN =
  /approval|approve|review|draft|承認|レビュー|下書き|レス案|確認待ち|human/i;

export function inferScheduledTaskFactoryStage(
  task: Pick<ScheduledTask, "title" | "prompt">,
): FactoryStage {
  const combined = `${task.title} ${task.prompt}`;
  return APPROVAL_HINT_PATTERN.test(combined) ? "human_approval" : "full_auto";
}

function formatScheduledTaskTrigger(
  task: Pick<ScheduledTask, "schedule">,
  resolve: MessageResolver = m,
): string {
  const schedule = task.schedule;
  if (schedule.type === "interval") {
    const mins = Math.max(1, Math.round(schedule.everyMs / 60_000));
    return mins % 60 === 0
      ? resolve(msg("Every {hours}h", { hours: String(mins / 60) }))
      : resolve(msg("Every {minutes}m", { minutes: String(mins) }));
  }
  if (schedule.type === "fixed_time") {
    return resolve(msg("Daily {time}", { time: schedule.timeOfDay }));
  }
  if (schedule.type === "webhook") {
    return resolve(msg("Webhook"));
  }
  return resolve(msg("One-time"));
}

export function computeFactoryReadinessPercent(counts: {
  readonly fullAutoCount: number;
  readonly humanApprovalCount: number;
  readonly unautomatedCount: number;
}): number {
  const total = counts.fullAutoCount + counts.humanApprovalCount + counts.unautomatedCount;
  if (total === 0) return 0;
  const weighted = counts.fullAutoCount * 100 + counts.humanApprovalCount * 70;
  return Math.round(weighted / total);
}

export function nextFactoryStage(stage: FactoryStage, direction: -1 | 1): FactoryStage {
  const index = FACTORY_STAGES.indexOf(stage);
  const nextIndex = Math.min(FACTORY_STAGES.length - 1, Math.max(0, index + direction));
  return FACTORY_STAGES[nextIndex] ?? stage;
}

export function buildFactorySnapshot(
  input: {
    readonly projects: ReadonlyArray<EnvironmentProject>;
    readonly scheduledTasksByEnvironment: ReadonlyMap<EnvironmentId, ReadonlyArray<ScheduledTask>>;
    readonly registry: FactoryRegistryState;
    readonly liveCountsByProjectKey?: ReadonlyMap<
      string,
      { readonly running: number; readonly review: number }
    >;
    readonly searchQuery?: string | undefined;
    readonly projectFilterKey?: string | undefined;
  },
  resolve: MessageResolver = m,
): FactorySnapshot {
  const query = (input.searchQuery ?? "").trim().toLowerCase();
  const activeProjects = input.projects.filter((project) => project.archivedAt == null);

  const scheduledByProjectKey = new Map<string, FactoryWorkflowCardItem[]>();
  for (const [environmentId, tasks] of input.scheduledTasksByEnvironment.entries()) {
    for (const task of tasks) {
      const projectKey = scopedProjectKey(scopeProjectRef(environmentId, task.projectId));
      const overrideKey = `${environmentId}:${task.id}`;
      const stage =
        input.registry.scheduledTaskStageOverrides[overrideKey] ??
        inferScheduledTaskFactoryStage(task);
      const modelLabel = task.modelSelection
        ? `${task.modelSelection.instanceId} / ${task.modelSelection.model}`
        : resolve(msg("Default model"));
      const item: FactoryWorkflowCardItem = {
        id: `sched:${overrideKey}`,
        projectKey,
        title: task.title || resolve(msg("Scheduled task")),
        stage,
        triggerLabel: formatScheduledTaskTrigger(task, resolve),
        modelLabel,
        promptTemplate: task.prompt,
        source: "scheduled_task",
        scheduledTask: {
          environmentId,
          taskId: task.id,
          enabled: task.enabled,
        },
      };
      const bucket = scheduledByProjectKey.get(projectKey) ?? [];
      bucket.push(item);
      scheduledByProjectKey.set(projectKey, bucket);
    }
  }

  const customByProjectKey = new Map<string, FactoryWorkflowCardItem[]>();
  for (const workflow of input.registry.customWorkflows) {
    const item: FactoryWorkflowCardItem = {
      id: workflow.id,
      projectKey: workflow.projectKey,
      title: workflow.title,
      stage: workflow.stage,
      triggerLabel: workflow.triggerLabel,
      modelLabel: workflow.modelLabel,
      modelPreset: workflow.modelPreset,
      promptTemplate: workflow.promptTemplate,
      source: "custom",
    };
    const bucket = customByProjectKey.get(workflow.projectKey) ?? [];
    bucket.push(item);
    customByProjectKey.set(workflow.projectKey, bucket);
  }

  const rows: ProjectFactoryRow[] = [];
  let totalFullAuto = 0;
  let totalHumanApproval = 0;
  let totalUnautomated = 0;

  for (const project of activeProjects) {
    const projectKey = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
    if (input.projectFilterKey !== undefined && input.projectFilterKey !== projectKey) {
      continue;
    }

    const combined = [
      ...(scheduledByProjectKey.get(projectKey) ?? []),
      ...(customByProjectKey.get(projectKey) ?? []),
    ];

    if (query.length > 0) {
      const projectMatches = project.title.toLowerCase().includes(query);
      const anyItemMatches = combined.some((item) =>
        `${item.title} ${item.triggerLabel} ${item.modelLabel}`.toLowerCase().includes(query),
      );
      if (!projectMatches && !anyItemMatches) {
        continue;
      }
    }

    const byStage: Record<FactoryStage, FactoryWorkflowCardItem[]> = {
      full_auto: [],
      human_approval: [],
      unautomated: [],
    };
    for (const item of combined) {
      byStage[item.stage].push(item);
    }

    const fullAutoCount = byStage.full_auto.length;
    const humanApprovalCount = byStage.human_approval.length;
    const unautomatedCount = byStage.unautomated.length;
    const totalWorkflows = fullAutoCount + humanApprovalCount + unautomatedCount;
    const readinessPercent = computeFactoryReadinessPercent({
      fullAutoCount,
      humanApprovalCount,
      unautomatedCount,
    });
    const live = input.liveCountsByProjectKey?.get(projectKey);

    totalFullAuto += fullAutoCount;
    totalHumanApproval += humanApprovalCount;
    totalUnautomated += unautomatedCount;

    rows.push({
      projectKey,
      project,
      byStage,
      fullAutoCount,
      humanApprovalCount,
      unautomatedCount,
      totalWorkflows,
      readinessPercent,
      runningSessionsCount: live?.running ?? 0,
      reviewSessionsCount: live?.review ?? 0,
    });
  }

  rows.sort((left, right) => {
    if (left.totalWorkflows !== right.totalWorkflows) {
      if (left.totalWorkflows === 0) return 1;
      if (right.totalWorkflows === 0) return -1;
    }
    if (left.readinessPercent !== right.readinessPercent) {
      return right.readinessPercent - left.readinessPercent;
    }
    const leftActive = left.reviewSessionsCount + left.runningSessionsCount;
    const rightActive = right.reviewSessionsCount + right.runningSessionsCount;
    if (leftActive !== rightActive) return rightActive - leftActive;
    return left.project.title.localeCompare(right.project.title);
  });

  return {
    rows,
    totals: {
      fullAutoCount: totalFullAuto,
      humanApprovalCount: totalHumanApproval,
      unautomatedCount: totalUnautomated,
      totalWorkflows: totalFullAuto + totalHumanApproval + totalUnautomated,
      readinessPercent: computeFactoryReadinessPercent({
        fullAutoCount: totalFullAuto,
        humanApprovalCount: totalHumanApproval,
        unautomatedCount: totalUnautomated,
      }),
    },
  };
}
