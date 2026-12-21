import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ScheduledTask, ScopedProjectRef } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BotIcon,
  CircleDashedIcon,
  Clock3Icon,
  CpuIcon,
  PlayIcon,
  PlusIcon,
  RadarIcon,
  Settings2Icon,
  Trash2Icon,
  UserCheckIcon,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn, newDraftId } from "../../lib/utils";
import { useEnvironments, type EnvironmentPresentation } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { ProjectFavicon } from "../ProjectFavicon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { FactoryModelPreset } from "./boardView.logic";
import {
  buildFactoryPresetTemplates,
  buildFactorySnapshot,
  EMPTY_FACTORY_REGISTRY_STATE,
  FACTORY_REGISTRY_STORAGE_KEY,
  FACTORY_STAGES,
  FactoryRegistryStateSchema,
  nextFactoryStage,
  type FactoryStage,
  type FactoryWorkflowCardItem,
} from "./factoryView.logic";

function EnvironmentScheduledTasksReader({
  environment,
  onTasks,
}: {
  readonly environment: EnvironmentPresentation;
  readonly onTasks: (environmentId: EnvironmentId, tasks: ReadonlyArray<ScheduledTask>) => void;
}) {
  const connected =
    environment.connection.phase === "connected" && environment.serverConfig !== null;
  const query = useEnvironmentQuery(
    connected
      ? serverEnvironment.scheduledTasksLive({
          environmentId: environment.environmentId,
          input: {},
        })
      : null,
    useMessages(),
  );
  const tasks = query.data?.tasks;
  const [reportedRef, setReportedRef] = useState<ReadonlyArray<ScheduledTask> | null>(null);
  if (tasks && tasks !== reportedRef) {
    setReportedRef(tasks);
    onTasks(environment.environmentId, tasks);
  }
  return null;
}

function StageHeaderBadge({
  stage,
  count,
}: {
  readonly stage: FactoryStage;
  readonly count: number;
}) {
  if (stage === "full_auto") {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success-foreground">
          <BotIcon className="size-3.5" />
          <T>Full automation</T>
        </span>
        <Badge variant="success" size="sm">
          {count}
        </Badge>
      </div>
    );
  }
  if (stage === "human_approval") {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-guest-foreground">
          <UserCheckIcon className="size-3.5" />
          <T>Human approval</T>
        </span>
        <Badge variant="secondary" size="sm">
          {count}
        </Badge>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <CircleDashedIcon className="size-3.5" />
        <T>Not automated yet</T>
      </span>
      <Badge variant="outline" size="sm">
        {count}
      </Badge>
    </div>
  );
}

export function FactoryTabView({
  projects,
  liveCountsByProjectKey,
  searchQuery,
  projectFilterKey,
  onStartWorkflowThread,
}: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly liveCountsByProjectKey: ReadonlyMap<
    string,
    { readonly running: number; readonly review: number }
  >;
  readonly searchQuery?: string | undefined;
  readonly projectFilterKey?: string | undefined;
  readonly onStartWorkflowThread: (
    projectRef: ScopedProjectRef,
    promptTemplate: string,
    modelPreset?: FactoryModelPreset,
  ) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();
  const { environments } = useEnvironments();
  const [registry, setRegistry] = useLocalStorage(
    FACTORY_REGISTRY_STORAGE_KEY,
    EMPTY_FACTORY_REGISTRY_STATE,
    FactoryRegistryStateSchema,
  );
  const [scheduledByEnv, setScheduledByEnv] = useState<
    ReadonlyMap<EnvironmentId, ReadonlyArray<ScheduledTask>>
  >(() => new Map());

  const [dialogProjectKey, setDialogProjectKey] = useState<string | null>(null);
  const [draftStage, setDraftStage] = useState<FactoryStage>("human_approval");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftTrigger, setDraftTrigger] = useState("");
  const [draftModelPreset, setDraftModelPreset] = useState<FactoryModelPreset>("carbon-commander");
  const [draftModel, setDraftModel] = useState(() =>
    gt("Gemini Carbon (High) -> Codex Astra (High)"),
  );
  const [draftPrompt, setDraftPrompt] = useState("");

  const handleScheduledTasksLoaded = (
    environmentId: EnvironmentId,
    tasks: ReadonlyArray<ScheduledTask>,
  ) => {
    setScheduledByEnv((current) => {
      if (current.get(environmentId) === tasks) return current;
      const next = new Map(current);
      next.set(environmentId, tasks);
      return next;
    });
  };

  const snapshot = buildFactorySnapshot(
    {
      projects,
      scheduledTasksByEnvironment: scheduledByEnv,
      registry,
      liveCountsByProjectKey,
      searchQuery,
      projectFilterKey,
    },
    messages,
  );

  const openAddDialog = (projectKey: string, stage: FactoryStage = "human_approval") => {
    setDialogProjectKey(projectKey);
    setDraftStage(stage);
    setDraftTitle("");
    setDraftTrigger("");
    setDraftModelPreset("carbon-commander");
    setDraftModel(gt("Gemini Carbon (High) -> Codex Astra (High)"));
    setDraftPrompt("");
  };

  const applyPresetToProject = (projectKey: string) => {
    const presets = buildFactoryPresetTemplates(messages);
    setRegistry((current) => {
      const existingTitles = new Set(
        current.customWorkflows
          .filter((item) => item.projectKey === projectKey)
          .map((item) => item.title),
      );
      const additions = presets
        .filter((preset) => !existingTitles.has(preset.title))
        .map((preset) => ({
          id: `wf:${newDraftId()}`,
          projectKey,
          title: preset.title,
          stage: preset.stage,
          triggerLabel: preset.triggerLabel,
          modelLabel: preset.modelLabel,
          modelPreset: preset.modelPreset,
          promptTemplate: preset.promptTemplate,
        }));
      if (additions.length === 0) return current;
      return {
        ...current,
        customWorkflows: [...current.customWorkflows, ...additions],
      };
    });
  };

  const handleSaveCustomWorkflow = () => {
    if (!dialogProjectKey || draftTitle.trim().length === 0) return;
    const targetProjectKey = dialogProjectKey;
    setRegistry((current) => ({
      ...current,
      customWorkflows: [
        ...current.customWorkflows,
        {
          id: `wf:${newDraftId()}`,
          projectKey: targetProjectKey,
          title: draftTitle.trim(),
          stage: draftStage,
          triggerLabel: draftTrigger.trim() || gt("Manual / Custom"),
          modelLabel: draftModel.trim() || gt("Default model"),
          modelPreset: draftModelPreset,
          promptTemplate: draftPrompt.trim(),
        },
      ],
    }));
    setDialogProjectKey(null);
  };

  const handleShiftStage = (item: FactoryWorkflowCardItem, direction: -1 | 1) => {
    const nextStage = nextFactoryStage(item.stage, direction);
    if (nextStage === item.stage) return;
    if (item.source === "scheduled_task" && item.scheduledTask) {
      const key = `${item.scheduledTask.environmentId}:${item.scheduledTask.taskId}`;
      setRegistry((current) => ({
        ...current,
        scheduledTaskStageOverrides: {
          ...current.scheduledTaskStageOverrides,
          [key]: nextStage,
        },
      }));
      return;
    }
    setRegistry((current) => ({
      ...current,
      customWorkflows: current.customWorkflows.map((wf) =>
        wf.id === item.id ? { ...wf, stage: nextStage } : wf,
      ),
    }));
  };

  const handleDeleteCustomWorkflow = (workflowId: string) => {
    setRegistry((current) => ({
      ...current,
      customWorkflows: current.customWorkflows.filter((wf) => wf.id !== workflowId),
    }));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-8">
      {environments.map((environment) => (
        <EnvironmentScheduledTasksReader
          key={environment.environmentId}
          environment={environment}
          onTasks={handleScheduledTasksLoaded}
        />
      ))}

      <div className="mb-3 grid gap-2.5 rounded-xl border border-guest/30 bg-guest/8 p-3.5 sm:grid-cols-3">
        <div className="flex items-start gap-2.5">
          <CpuIcon className="mt-0.5 size-4 shrink-0 text-guest-foreground" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground">
              <T>Commander: Gemini Carbon (High)</T>
            </div>
            <div className="text-2xs text-muted-foreground">
              <T>Plans slices, reviews diffs, and drives continuous loops</T>
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <BotIcon className="mt-0.5 size-4 shrink-0 text-info-foreground" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground">
              <T>Builder: Codex Astra (High / Med)</T>
            </div>
            <div className="text-2xs text-muted-foreground">
              <T>Continuous implementation & test execution via delegate_task</T>
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <RadarIcon className="mt-0.5 size-4 shrink-0 text-success-foreground" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground">
              <T>Patrol: Codex Astra (Low)</T>
            </div>
            <div className="text-2xs text-muted-foreground">
              <T>Low-cost Slack triage, reply drafts, and scheduled checks</T>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-4 grid gap-3 rounded-xl border border-border/75 bg-card/60 p-4 sm:grid-cols-4">
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">
            <T>Factory readiness</T>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-foreground">
              {snapshot.totals.readinessPercent}%
            </span>
            <span className="text-xs text-muted-foreground">
              ({snapshot.totals.totalWorkflows})
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-guest transition-all"
              style={{ width: `${snapshot.totals.readinessPercent}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-success/25 bg-success/10 px-3 py-2">
          <div className="text-xs font-medium text-success-foreground">
            <T>Full automation</T>
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {snapshot.totals.fullAutoCount}
          </div>
          <div className="text-2xs text-muted-foreground">
            <T>Zero-touch end-to-end runs</T>
          </div>
        </div>

        <div className="rounded-lg border border-guest/25 bg-guest/10 px-3 py-2">
          <div className="text-xs font-medium text-guest-foreground">
            <T>Human approval</T>
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {snapshot.totals.humanApprovalCount}
          </div>
          <div className="text-2xs text-muted-foreground">
            <T>Agent runs first, human reviews</T>
          </div>
        </div>

        <div className="rounded-lg border border-border/75 bg-muted/35 px-3 py-2">
          <div className="text-xs font-medium text-muted-foreground">
            <T>Not automated yet</T>
          </div>
          <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {snapshot.totals.unautomatedCount}
          </div>
          <div className="text-2xs text-muted-foreground">
            <T>Next factory candidates</T>
          </div>
        </div>
      </div>

      {snapshot.rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-12 text-sm text-muted-foreground">
          <T>No projects match the current filter.</T>
        </div>
      ) : (
        <div className="space-y-4">
          {snapshot.rows.map((row) => {
            const projectRef = scopeProjectRef(row.project.environmentId, row.project.id);
            return (
              <section
                key={row.projectKey}
                className="rounded-xl border border-border/75 bg-card/45 p-4"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ProjectFavicon project={row.project} className="size-4 shrink-0" />
                    <h3 className="truncate text-sm font-semibold text-foreground">
                      {row.project.title}
                    </h3>
                    <Badge variant="secondary" size="sm">
                      {row.readinessPercent}%
                    </Badge>
                    {row.runningSessionsCount > 0 ? (
                      <Badge variant="info" size="sm">
                        <T>In progress</T>: {row.runningSessionsCount}
                      </Badge>
                    ) : null}
                    {row.reviewSessionsCount > 0 ? (
                      <Badge variant="outline" size="sm">
                        <T>Review</T>: {row.reviewSessionsCount}
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.totalWorkflows === 0 ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => applyPresetToProject(row.projectKey)}
                      >
                        <PlusIcon className="size-3.5" />
                        <T>Load starter presets</T>
                      </Button>
                    ) : null}
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => openAddDialog(row.projectKey, "human_approval")}
                    >
                      <PlusIcon className="size-3.5" />
                      <T>Add workflow</T>
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        void navigate({
                          to: "/settings/scheduled-tasks",
                        })
                      }
                    >
                      <Clock3Icon className="size-3.5" />
                      <T>Schedules</T>
                    </Button>
                  </div>
                </div>

                <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-muted/70">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      row.readinessPercent >= 75
                        ? "bg-success"
                        : row.readinessPercent >= 40
                          ? "bg-guest"
                          : "bg-warning",
                    )}
                    style={{ width: `${row.readinessPercent}%` }}
                  />
                </div>

                <div className="grid gap-3 lg:grid-cols-3">
                  {FACTORY_STAGES.map((stage) => {
                    const items = row.byStage[stage];
                    return (
                      <div
                        key={stage}
                        className="flex min-h-28 flex-col gap-2 rounded-lg border border-border/60 bg-background/55 p-3"
                      >
                        <StageHeaderBadge stage={stage} count={items.length} />

                        {items.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => openAddDialog(row.projectKey, stage)}
                            className="mt-1 flex flex-1 items-center justify-center rounded-md border border-dashed border-border/60 px-3 py-4 text-xs text-muted-foreground/80 transition-colors hover:border-border hover:bg-accent/30 hover:text-foreground"
                          >
                            + <T>Add item</T>
                          </button>
                        ) : (
                          <div className="mt-1 flex flex-col gap-2">
                            {items.map((item) => (
                              <div
                                key={item.id}
                                className="group/wf rounded-lg border border-border/70 bg-card/80 p-2.5 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-medium text-foreground">{item.title}</span>
                                  {item.source === "scheduled_task" ? (
                                    <Badge
                                      variant={item.scheduledTask?.enabled ? "info" : "outline"}
                                      size="sm"
                                    >
                                      <T>Scheduled</T>
                                    </Badge>
                                  ) : null}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-muted-foreground">
                                  <span>{item.triggerLabel}</span>
                                  <span>·</span>
                                  <span>{item.modelLabel}</span>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-1">
                                  <div className="flex items-center gap-1">
                                    {stage !== "full_auto" ? (
                                      <Tooltip>
                                        <TooltipTrigger
                                          render={
                                            <Button
                                              size="icon-xs"
                                              variant="ghost"
                                              aria-label={gt("Promote automation stage")}
                                              onClick={() => handleShiftStage(item, -1)}
                                            />
                                          }
                                        >
                                          <ArrowLeftIcon className="size-3" />
                                        </TooltipTrigger>
                                        <TooltipPopup side="top">
                                          <T>Promote automation stage</T>
                                        </TooltipPopup>
                                      </Tooltip>
                                    ) : null}
                                    {stage !== "unautomated" ? (
                                      <Tooltip>
                                        <TooltipTrigger
                                          render={
                                            <Button
                                              size="icon-xs"
                                              variant="ghost"
                                              aria-label={gt("Move to next stage")}
                                              onClick={() => handleShiftStage(item, 1)}
                                            />
                                          }
                                        >
                                          <ArrowRightIcon className="size-3" />
                                        </TooltipTrigger>
                                        <TooltipPopup side="top">
                                          <T>Move to next stage</T>
                                        </TooltipPopup>
                                      </Tooltip>
                                    ) : null}
                                  </div>

                                  <div className="flex items-center gap-1">
                                    <Tooltip>
                                      <TooltipTrigger
                                        render={
                                          <Button
                                            size="icon-xs"
                                            variant="ghost"
                                            aria-label={gt("Run workflow in new thread")}
                                            onClick={() =>
                                              onStartWorkflowThread(
                                                projectRef,
                                                item.promptTemplate,
                                                item.modelPreset,
                                              )
                                            }
                                          />
                                        }
                                      >
                                        <PlayIcon className="size-3 text-guest-foreground" />
                                      </TooltipTrigger>
                                      <TooltipPopup side="top">
                                        <T>Run workflow in new thread</T>
                                      </TooltipPopup>
                                    </Tooltip>

                                    {item.source === "scheduled_task" && item.scheduledTask ? (
                                      <Tooltip>
                                        <TooltipTrigger
                                          render={
                                            <Button
                                              size="icon-xs"
                                              variant="ghost"
                                              aria-label={gt("Configure scheduled task")}
                                              onClick={() =>
                                                void navigate({
                                                  to: "/settings/scheduled-tasks",
                                                })
                                              }
                                            />
                                          }
                                        >
                                          <Settings2Icon className="size-3" />
                                        </TooltipTrigger>
                                        <TooltipPopup side="top">
                                          <T>Configure scheduled task</T>
                                        </TooltipPopup>
                                      </Tooltip>
                                    ) : (
                                      <Tooltip>
                                        <TooltipTrigger
                                          render={
                                            <Button
                                              size="icon-xs"
                                              variant="ghost"
                                              aria-label={gt("Remove workflow")}
                                              onClick={() => handleDeleteCustomWorkflow(item.id)}
                                            />
                                          }
                                        >
                                          <Trash2Icon className="size-3 text-muted-foreground hover:text-destructive" />
                                        </TooltipTrigger>
                                        <TooltipPopup side="top">
                                          <T>Remove workflow</T>
                                        </TooltipPopup>
                                      </Tooltip>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Dialog
        open={dialogProjectKey !== null}
        onOpenChange={(open) => {
          if (!open) setDialogProjectKey(null);
        }}
      >
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <T>Add factory workflow</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                Track which workflows in this project are fully automated, review-gated, or still
                manual.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="factory-wf-stage">
                    <T>Automation stage</T>
                  </Label>
                  <Select
                    value={draftStage}
                    onValueChange={(value) => {
                      if (
                        value === "full_auto" ||
                        value === "human_approval" ||
                        value === "unautomated"
                      ) {
                        setDraftStage(value);
                      }
                    }}
                  >
                    <SelectTrigger id="factory-wf-stage" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="full_auto">
                        <T>Full automation</T>
                      </SelectItem>
                      <SelectItem value="human_approval">
                        <T>Human approval</T>
                      </SelectItem>
                      <SelectItem value="unautomated">
                        <T>Not automated yet</T>
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="factory-wf-preset">
                    <T>Execution architecture</T>
                  </Label>
                  <Select
                    value={draftModelPreset}
                    onValueChange={(value) => {
                      if (value === "carbon-commander") {
                        setDraftModelPreset("carbon-commander");
                        setDraftModel(gt("Gemini Carbon (High) -> Codex Astra (High)"));
                      } else if (value === "astra-high") {
                        setDraftModelPreset("astra-high");
                        setDraftModel(gt("Codex / gpt-6.3-astra (high)"));
                      } else if (value === "astra-low") {
                        setDraftModelPreset("astra-low");
                        setDraftModel(gt("Codex / gpt-6.3-astra (low)"));
                      } else {
                        setDraftModelPreset("default");
                        setDraftModel(gt("Project default"));
                      }
                    }}
                  >
                    <SelectTrigger id="factory-wf-preset" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="carbon-commander">
                        <T>Carbon Commander -&gt; Codex Astra</T>
                      </SelectItem>
                      <SelectItem value="astra-high">
                        <T>Codex Astra (High)</T>
                      </SelectItem>
                      <SelectItem value="astra-low">
                        <T>Codex Astra (Low / Triage)</T>
                      </SelectItem>
                      <SelectItem value="default">
                        <T>Project default</T>
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="factory-wf-title">
                  <T>Workflow name</T>
                </Label>
                <Input
                  id="factory-wf-title"
                  placeholder={gt("e.g. Slack patrol & reply drafts (Astra Low)")}
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="factory-wf-trigger">
                    <T>Trigger</T>
                  </Label>
                  <Input
                    id="factory-wf-trigger"
                    placeholder={gt("e.g. Every 15m / GitHub Issue")}
                    value={draftTrigger}
                    onChange={(event) => setDraftTrigger(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="factory-wf-model">
                    <T>Model</T>
                  </Label>
                  <Input
                    id="factory-wf-model"
                    placeholder={gt("Gemini Carbon (High) -> Codex Astra (High)")}
                    value={draftModel}
                    onChange={(event) => setDraftModel(event.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="factory-wf-prompt">
                  <T>Prompt template (optional)</T>
                </Label>
                <Textarea
                  id="factory-wf-prompt"
                  rows={3}
                  placeholder={gt("Optional prompt pre-filled when launching this workflow")}
                  value={draftPrompt}
                  onChange={(event) => setDraftPrompt(event.target.value)}
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" size="sm" />}>
              <T>Cancel</T>
            </DialogClose>
            <Button
              size="sm"
              disabled={draftTitle.trim().length === 0}
              onClick={handleSaveCustomWorkflow}
            >
              <T>Save workflow</T>
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
