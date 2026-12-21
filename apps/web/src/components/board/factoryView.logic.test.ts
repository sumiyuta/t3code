import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ScheduledTaskId,
  type ScheduledTask,
} from "@t3tools/contracts";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { describe, expect, it } from "vite-plus/test";

import {
  buildFactorySnapshot,
  computeFactoryReadinessPercent,
  inferScheduledTaskFactoryStage,
  nextFactoryStage,
  type FactoryRegistryState,
} from "./factoryView.logic";

const ENV_ID = EnvironmentId.make("env-local");
const PROJECT_ID = ProjectId.make("proj-lmp");

function makeProject(): EnvironmentProject {
  return {
    environmentId: ENV_ID,
    id: PROJECT_ID,
    title: "lmp",
    workspaceRoot: "/Users/ys/lmp/lmp",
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
  };
}

function makeScheduledTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: ScheduledTaskId.make("sched-1"),
    projectId: PROJECT_ID,
    title: "Daily smoke patrol",
    prompt: "Run smoke checks and log anomalies.",
    enabled: true,
    schedule: {
      type: "interval",
      everyMs: 15 * 60_000,
    },
    modelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-6.3-astra",
    },
    threadId: null,
    threadMode: "new_thread",
    workspaceStrategy: { type: "root" },
    runtimeMode: "full-access",
    interactionMode: "default",
    createdBy: "user",
    creationSource: "web",
    nextRunAt: null,
    lastRunAt: null,
    lastRunStatus: "never",
    lastRunError: null,
    runCount: 0,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("factoryView.logic", () => {
  it("computes factory readiness across full_auto, human_approval, and unautomated stages", () => {
    expect(
      computeFactoryReadinessPercent({
        fullAutoCount: 2,
        humanApprovalCount: 1,
        unautomatedCount: 1,
      }),
    ).toBe(68);
    expect(
      computeFactoryReadinessPercent({
        fullAutoCount: 0,
        humanApprovalCount: 0,
        unautomatedCount: 0,
      }),
    ).toBe(0);
  });

  it("infers scheduled task default stage and promotes/demotes stages cleanly", () => {
    expect(
      inferScheduledTaskFactoryStage({
        title: "Daily smoke",
        prompt: "Run checks automatically",
      }),
    ).toBe("full_auto");

    expect(
      inferScheduledTaskFactoryStage({
        title: "Slack patrol",
        prompt: "Draft reply for human review",
      }),
    ).toBe("human_approval");

    expect(nextFactoryStage("unautomated", -1)).toBe("human_approval");
    expect(nextFactoryStage("human_approval", -1)).toBe("full_auto");
    expect(nextFactoryStage("full_auto", 1)).toBe("human_approval");
  });

  it("combines live scheduled tasks and custom project workflows into 3 factory stages", () => {
    const project = makeProject();
    const projectKey = `${ENV_ID}:${PROJECT_ID}`;
    const registry: FactoryRegistryState = {
      customWorkflows: [
        {
          id: "wf-1",
          projectKey,
          title: "Slack 洗い出し (Astra Low)",
          stage: "human_approval",
          triggerLabel: "15分おき",
          modelLabel: "codex / gpt-6.3-astra (low)",
          promptTemplate: "Check Slack mentions",
        },
        {
          id: "wf-2",
          projectKey,
          title: "手動コピー調整",
          stage: "unautomated",
          triggerLabel: "手動",
          modelLabel: "antigravity / gemini-4-neon",
          promptTemplate: "",
        },
      ],
      scheduledTaskStageOverrides: {},
    };

    const snapshot = buildFactorySnapshot({
      projects: [project],
      scheduledTasksByEnvironment: new Map([[ENV_ID, [makeScheduledTask()]]]),
      registry,
      liveCountsByProjectKey: new Map([[projectKey, { running: 1, review: 3 }]]),
    });

    expect(snapshot.rows).toHaveLength(1);
    expect(snapshot.rows[0]?.fullAutoCount).toBe(1);
    expect(snapshot.rows[0]?.humanApprovalCount).toBe(1);
    expect(snapshot.rows[0]?.unautomatedCount).toBe(1);
    expect(snapshot.rows[0]?.reviewSessionsCount).toBe(3);
    expect(snapshot.totals.totalWorkflows).toBe(3);
    expect(snapshot.totals.readinessPercent).toBe(57);
  });
});
