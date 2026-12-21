// @effect-diagnostics globalDate:off -- UI snooze clock and board snapshot timestamp.
import {
  scopedProjectKey,
  scopeProjectRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { T, useGT, Var } from "gt-react";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  Columns3Icon,
  CpuIcon,
  ExternalLinkIcon,
  FactoryIcon,
  GripVerticalIcon,
  PlusIcon,
  RotateCcwIcon,
  SquarePenIcon,
  Table2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { isCommandPaletteOpen, openCommandPalette } from "../../commandPaletteBus";
import { useComposerDraftStore } from "../../composerDraftStore";
import { isElectron } from "../../env";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useThreadActions } from "../../hooks/useThreadActions";
import { isEditableFocused } from "../../lib/editableFocus";
import { cn } from "../../lib/utils";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import {
  useDelegatedUnderParent,
  useProjects,
  useThreadShell,
  useVisibleThreadShells,
} from "../../state/entities";
import { useEnvironmentProviders } from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatView from "../ChatView";
import { ProjectFavicon } from "../ProjectFavicon";
import { useSnoozeWakeClock } from "../Sidebar.logic";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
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
import { Kbd } from "../ui/kbd";
import { Label } from "../ui/label";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset, SidebarTrigger, useSidebar } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BoardCard } from "./BoardCard";
import { BoardColumnPill, BoardTableView } from "./BoardTableView";
import {
  BOARD_COLUMNS,
  buildBoardSnapshot,
  buildCarbonCommanderBrief,
  classifyBoardThreadColumn,
  resolveModelSelectionForPreset,
  type BoardColumnId,
  type BoardSearch,
  type BoardViewMode,
  type FactoryModelPreset,
} from "./boardView.logic";
import { FactoryTabView } from "./FactoryTabView";

const SPLIT_RATIO_STORAGE_KEY = "t3code:board-split-ratio:v1";
const COLLAPSED_SWIMLANES_STORAGE_KEY = "t3code:board-collapsed-swimlanes:v1";
const SHOW_EMPTY_PROJECTS_STORAGE_KEY = "t3code:board-show-empty-projects:v1";

const SplitRatioSchema = Schema.Number;
const CollapsedSwimlanesSchema = Schema.Array(Schema.String);
const BooleanPreferenceSchema = Schema.Boolean;

function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(0.72, Math.max(0.3, ratio));
}

export function BoardWorkspacePage() {
  const gt = useGT();
  const navigate = useNavigate();
  const search: BoardSearch = useSearch({ from: "/_chat/board" });
  const { state: sidebarState } = useSidebar();
  const contentArea = workspaceAreaProps("board", 1, gt("Board"));

  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const providersByEnvironment = useEnvironmentProviders();
  const { settleThread, unsettleThread } = useThreadActions();
  const handleNewThread = useNewThreadHandler();

  const clockMs = useSnoozeWakeClock(threads);
  const nowIso = new Date(clockMs).toISOString();

  const [splitRatio, setSplitRatio] = useLocalStorage(
    SPLIT_RATIO_STORAGE_KEY,
    0.5,
    SplitRatioSchema,
  );
  const [collapsedSwimlanes, setCollapsedSwimlanes] = useLocalStorage(
    COLLAPSED_SWIMLANES_STORAGE_KEY,
    [],
    CollapsedSwimlanesSchema,
  );
  const [showEmptyProjects, setShowEmptyProjects] = useLocalStorage(
    SHOW_EMPTY_PROJECTS_STORAGE_KEY,
    false,
    BooleanPreferenceSchema,
  );
  const [searchInput, setSearchInput] = useState(search.q ?? "");

  const [commanderDialogOpen, setCommanderDialogOpen] = useState(false);
  const [commanderProjectKey, setCommanderProjectKey] = useState("");
  const [commanderGoal, setCommanderGoal] = useState("");
  const [commanderWorkerEffort, setCommanderWorkerEffort] = useState<"high" | "medium">("high");
  const [commanderIsolation, setCommanderIsolation] = useState<"shared" | "worktree">("shared");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewMode: BoardViewMode = search.view ?? "kanban";

  const selectedThreadRef: ScopedThreadRef | null =
    search.selectedEnvironmentId && search.selectedThreadId
      ? {
          environmentId: search.selectedEnvironmentId,
          threadId: search.selectedThreadId,
        }
      : null;
  const selectedThreadShell = useThreadShell(selectedThreadRef);
  const selectedThreadKey = selectedThreadRef ? scopedThreadKey(selectedThreadRef) : null;

  const providerLabelsByEnv = (() => {
    const outer = new Map<string, ReadonlyMap<string, string>>();
    for (const [envId, list] of providersByEnvironment.entries()) {
      outer.set(
        envId,
        new Map(
          list.map((provider) => [
            provider.instanceId as string,
            resolveProviderInstanceDisplayName(provider),
          ]),
        ),
      );
    }
    return outer;
  })();

  const activeProjects = projects.filter((p) => p.archivedAt == null);
  const projectByKey = new Map(
    activeProjects.map((project) => [
      scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
      project,
    ]),
  );

  const snapshot = buildBoardSnapshot({
    projects: activeProjects,
    threads,
    delegatedUnderParent,
    providerLabelsByEnv,
    now: nowIso,
    searchQuery: searchInput,
    columnFilter: search.column,
    projectFilterKey: search.project,
    includeEmptyProjects: showEmptyProjects,
  });

  const liveCountsByProjectKey = (() => {
    const counts = new Map<string, { running: number; review: number }>();
    for (const swimlane of snapshot.swimlanes) {
      counts.set(swimlane.projectKey, {
        running: swimlane.byColumn.in_progress.length,
        review: swimlane.byColumn.review.length + swimlane.byColumn.action_required.length,
      });
    }
    return counts;
  })();

  const updateBoardSearch = (patch: Partial<BoardSearch>, replace = true) => {
    const next: BoardSearch = {
      ...search,
      ...patch,
    };
    if (!next.selectedEnvironmentId || !next.selectedThreadId) {
      delete (next as { selectedEnvironmentId?: unknown }).selectedEnvironmentId;
      delete (next as { selectedThreadId?: unknown }).selectedThreadId;
    }
    void navigate({
      to: "/board",
      search: next,
      replace,
    });
  };

  const closeSplitChat = () => {
    updateBoardSearch({
      selectedEnvironmentId: undefined,
      selectedThreadId: undefined,
    });
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window Escape keydown to dismiss the split chat panel when no modal/editor consumes it
  useEffect(() => {
    if (!selectedThreadRef) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (isCommandPaletteOpen()) return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.closest('[role="dialog"], [role="menu"], [role="listbox"]') ||
          isEditableFocused(event.target))
      ) {
        return;
      }
      event.preventDefault();
      void navigate({
        to: "/board",
        search: {
          ...search,
          selectedEnvironmentId: undefined,
          selectedThreadId: undefined,
        },
        replace: true,
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, search, selectedThreadRef]);

  const handleSelectCard = (threadRef: ScopedThreadRef) => {
    updateBoardSearch(
      {
        selectedEnvironmentId: threadRef.environmentId,
        selectedThreadId: threadRef.threadId,
      },
      false,
    );
  };

  const handleSettleCard = (threadRef: ScopedThreadRef) => {
    void settleThread(threadRef);
  };

  const handleUnsettleCard = (threadRef: ScopedThreadRef) => {
    void unsettleThread(threadRef);
  };

  const handleStartNewThreadInProject = async (
    projectRef: ScopedProjectRef,
    promptTemplate = "",
    modelPreset?: FactoryModelPreset,
  ) => {
    const opened = await handleNewThread(projectRef);
    if (!opened) return;
    const selection = resolveModelSelectionForPreset(modelPreset);
    if (selection) {
      useComposerDraftStore
        .getState()
        .setModelSelection(opened.draftId, selection, { explicit: true, replaceOptions: true });
    }
    if (promptTemplate.trim().length > 0) {
      useComposerDraftStore.getState().setPrompt(opened.draftId, promptTemplate.trim());
    }
  };

  const openCommanderDialog = (preferredProjectKey?: string) => {
    const fallbackProject = snapshot.swimlanes[0]?.project ?? activeProjects[0] ?? null;
    const defaultKey =
      preferredProjectKey ??
      (fallbackProject
        ? scopedProjectKey(scopeProjectRef(fallbackProject.environmentId, fallbackProject.id))
        : "");
    setCommanderProjectKey(defaultKey);
    setCommanderGoal("");
    setCommanderWorkerEffort("high");
    setCommanderIsolation("shared");
    setCommanderDialogOpen(true);
  };

  const handleLaunchCarbonCommander = () => {
    const targetProject = projectByKey.get(commanderProjectKey) ?? activeProjects[0] ?? null;
    if (!targetProject || commanderGoal.trim().length === 0) return;
    const brief = buildCarbonCommanderBrief({
      goal: commanderGoal,
      workerEffort: commanderWorkerEffort,
      isolation: commanderIsolation,
    });
    setCommanderDialogOpen(false);
    void handleStartNewThreadInProject(
      scopeProjectRef(targetProject.environmentId, targetProject.id),
      brief,
      "carbon-commander",
    );
  };

  const toggleSwimlaneCollapsed = (projectKey: string) => {
    setCollapsedSwimlanes((current) =>
      current.includes(projectKey)
        ? current.filter((key) => key !== projectKey)
        : [...current, projectKey],
    );
  };

  const startResizeDrag = (initialEvent: React.PointerEvent<HTMLDivElement>) => {
    initialEvent.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const nextRatio = clampSplitRatio((moveEvent.clientX - rect.left) / rect.width);
      setSplitRatio(nextRatio);
    };
    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  const collapsedSet = new Set(collapsedSwimlanes);
  const splitChatOpen = selectedThreadRef !== null && viewMode !== "factory";
  const selectedThreadProject =
    selectedThreadShell === null
      ? null
      : (projectByKey.get(
          scopedProjectKey(
            scopeProjectRef(selectedThreadShell.environmentId, selectedThreadShell.projectId),
          ),
        ) ?? null);
  const selectedThreadColumn =
    selectedThreadShell === null
      ? null
      : classifyBoardThreadColumn(selectedThreadShell, { now: nowIso }).column;

  return (
    <SidebarInset
      {...contentArea}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div
        ref={containerRef}
        className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden bg-background"
      >
        <div
          className="flex min-h-0 min-w-0 flex-col overflow-hidden"
          style={
            splitChatOpen ? { width: `${clampSplitRatio(splitRatio) * 100}%` } : { width: "100%" }
          }
        >
          <WorkspacePageHeader
            electron={isElectron}
            reserveNativeControls={isElectron && !splitChatOpen}
            className="justify-between border-b border-border/50"
          >
            <div className="flex min-w-0 items-center gap-2 [-webkit-app-region:no-drag]">
              {sidebarState === "collapsed" ? (
                <SidebarTrigger aria-label={gt("Toggle main sidebar")} />
              ) : null}
              <Columns3Icon className="size-4 shrink-0 text-guest-foreground" />
              <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
                <T>Workspace Board</T>
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]">
              {activeProjects.length > 0 ? (
                <Button size="xs" variant="secondary" onClick={() => openCommanderDialog()}>
                  <CpuIcon className="size-3.5 text-guest-foreground" />
                  <T>Carbon Commander</T>
                </Button>
              ) : null}

              {activeProjects.length === 0 ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => openCommandPalette({ open: "add-project" })}
                >
                  <PlusIcon className="size-3.5" />
                  <T>Add project</T>
                </Button>
              ) : activeProjects.length === 1 ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    const only = activeProjects[0];
                    if (only) {
                      void handleStartNewThreadInProject(
                        scopeProjectRef(only.environmentId, only.id),
                      );
                    }
                  }}
                >
                  <SquarePenIcon className="size-3.5" />
                  <T>New thread</T>
                </Button>
              ) : (
                <Menu>
                  <MenuTrigger
                    render={
                      <Button size="xs" variant="outline">
                        <SquarePenIcon className="size-3.5" />
                        <T>New thread</T>
                      </Button>
                    }
                  />
                  <MenuPopup align="end" className="max-h-80 w-64 overflow-auto">
                    {activeProjects.map((project) => {
                      const projectRef = scopeProjectRef(project.environmentId, project.id);
                      return (
                        <MenuItem
                          key={scopedProjectKey(projectRef)}
                          onClick={() => void handleStartNewThreadInProject(projectRef)}
                        >
                          <ProjectFavicon project={project} className="size-3.5 shrink-0" />
                          <span className="truncate">{project.title}</span>
                        </MenuItem>
                      );
                    })}
                  </MenuPopup>
                </Menu>
              )}
            </div>
          </WorkspacePageHeader>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/50 px-4 py-2.5">
            <div className="inline-flex items-center gap-1 rounded-lg border border-border/75 bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => updateBoardSearch({ view: "kanban" })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "kanban"
                    ? "bg-guest/20 text-guest-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Columns3Icon className="size-3.5" />
                <T>Kanban</T>
              </button>
              <button
                type="button"
                onClick={() => updateBoardSearch({ view: "table" })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "table"
                    ? "bg-guest/20 text-guest-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Table2Icon className="size-3.5" />
                <T>Table</T>
              </button>
              <button
                type="button"
                onClick={() => updateBoardSearch({ view: "factory" })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "factory"
                    ? "bg-guest/20 text-guest-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <FactoryIcon className="size-3.5" />
                <T>Factory</T>
              </button>
            </div>

            <div className="min-w-44 flex-1 sm:max-w-60">
              <Input
                type="search"
                size="compact"
                aria-label={gt("Search threads")}
                placeholder={gt("Search threads")}
                value={searchInput}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  setSearchInput(nextValue);
                  updateBoardSearch({ q: nextValue.trim() || undefined });
                }}
              />
            </div>
          </div>

          {viewMode !== "factory" ? (
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border/50 px-4 py-2">
              {BOARD_COLUMNS.map((column) => (
                <BoardColumnPill
                  key={column}
                  column={column}
                  count={snapshot.columnCounts[column]}
                  active={search.column === column}
                  onClick={() =>
                    updateBoardSearch({
                      column: search.column === column ? undefined : column,
                    })
                  }
                />
              ))}
              {search.column !== undefined ? (
                <button
                  type="button"
                  onClick={() => updateBoardSearch({ column: undefined })}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  <T>Clear filter</T>
                </button>
              ) : null}
            </div>
          ) : null}

          {viewMode === "factory" ? (
            <div className="min-h-0 flex-1 overflow-hidden pt-3">
              <FactoryTabView
                projects={activeProjects}
                liveCountsByProjectKey={liveCountsByProjectKey}
                searchQuery={searchInput}
                projectFilterKey={search.project}
                onStartWorkflowThread={(projectRef, promptTemplate, modelPreset) => {
                  void handleStartNewThreadInProject(projectRef, promptTemplate, modelPreset);
                }}
              />
            </div>
          ) : viewMode === "table" ? (
            <BoardTableView
              items={snapshot.items}
              projectByKey={projectByKey}
              selectedThreadKey={selectedThreadKey}
              onSelect={handleSelectCard}
              onSettle={handleSettleCard}
              onUnsettle={handleUnsettleCard}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
              {snapshot.swimlanes.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
                  <T>No matching threads found.</T>
                </div>
              ) : (
                <div className="min-w-[52rem] space-y-5">
                  {snapshot.swimlanes.map((swimlane) => {
                    const isCollapsed = collapsedSet.has(swimlane.projectKey);
                    const columnsToRender: ReadonlyArray<BoardColumnId> = search.column
                      ? [search.column]
                      : BOARD_COLUMNS;

                    return (
                      <section key={swimlane.projectKey} className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSwimlaneCollapsed(swimlane.projectKey)}
                            className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-accent/50"
                          >
                            {isCollapsed ? (
                              <ChevronRightIcon className="size-3.5 text-muted-foreground" />
                            ) : (
                              <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                            )}
                            <ProjectFavicon
                              project={swimlane.project}
                              className="size-4 shrink-0"
                            />
                            <span className="truncate">{swimlane.project.title}</span>
                            <span className="text-xs font-normal tabular-nums text-muted-foreground">
                              {swimlane.totalCount}
                            </span>
                          </button>

                          <div className="flex items-center gap-1">
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label={gt("Launch Carbon Commander in project")}
                                    onClick={() => openCommanderDialog(swimlane.projectKey)}
                                  />
                                }
                              >
                                <CpuIcon className="size-3.5 text-guest-foreground" />
                              </TooltipTrigger>
                              <TooltipPopup side="left">
                                <T>Launch Carbon Commander in project</T>
                              </TooltipPopup>
                            </Tooltip>

                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label={gt("New thread in project")}
                                    onClick={() =>
                                      void handleStartNewThreadInProject(swimlane.projectRef)
                                    }
                                  />
                                }
                              >
                                <PlusIcon className="size-3.5" />
                              </TooltipTrigger>
                              <TooltipPopup side="left">
                                <T>New thread in project</T>
                              </TooltipPopup>
                            </Tooltip>
                          </div>
                        </div>

                        {!isCollapsed ? (
                          <div
                            className={cn(
                              "grid gap-2.5",
                              columnsToRender.length === 1 ? "grid-cols-1" : "grid-cols-5",
                            )}
                          >
                            {columnsToRender.map((column) => {
                              const cards = swimlane.byColumn[column];
                              return (
                                <div
                                  key={column}
                                  data-board-column={column}
                                  className="flex min-h-36 flex-col gap-2 rounded-2xl border border-border/45 bg-muted/25 p-2 dark:bg-muted/20"
                                >
                                  {cards.map((card) => (
                                    <BoardCard
                                      key={scopedThreadKey(card.threadRef)}
                                      item={card}
                                      isSelected={
                                        scopedThreadKey(card.threadRef) === selectedThreadKey
                                      }
                                      onSelect={handleSelectCard}
                                      onSettle={handleSettleCard}
                                      onUnsettle={handleUnsettleCard}
                                    />
                                  ))}
                                </div>
                              );
                            })}
                          </div>
                        ) : null}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <footer className="flex h-8 shrink-0 items-center justify-between border-t border-border/60 px-4 text-xs text-muted-foreground">
            <span className="tabular-nums">
              <T>
                <Var>{snapshot.totalProjectsCount}</Var> projects ·{" "}
                <Var>{snapshot.totalSessionsCount}</Var> sessions
              </T>
            </span>
            {viewMode === "kanban" ? (
              <button
                type="button"
                onClick={() => setShowEmptyProjects((current) => !current)}
                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                {showEmptyProjects ? <T>Hide empty projects</T> : <T>Show empty projects</T>}
              </button>
            ) : null}
          </footer>
        </div>

        {splitChatOpen && selectedThreadRef ? (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={startResizeDrag}
              className="group relative flex w-2 shrink-0 cursor-col-resize items-center justify-center border-l border-border/70 bg-background transition-colors hover:bg-guest/15"
            >
              <GripVerticalIcon className="size-3.5 text-muted-foreground/60 group-hover:text-guest-foreground" />
            </div>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
              <div
                className={cn(
                  "flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-2 border-b border-border/60 px-3",
                  isElectron && "drag-region",
                )}
              >
                <div className="flex min-w-0 items-center gap-2 text-xs [-webkit-app-region:no-drag]">
                  {selectedThreadProject ? (
                    <>
                      <ProjectFavicon
                        project={selectedThreadProject}
                        className="size-3.5 shrink-0"
                      />
                      <span className="max-w-36 truncate font-medium text-muted-foreground">
                        {selectedThreadProject.title}
                      </span>
                      <span className="text-muted-foreground/60">/</span>
                    </>
                  ) : null}
                  <span className="truncate font-semibold text-foreground">
                    {selectedThreadShell?.title || gt("Untitled thread")}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 [-webkit-app-region:no-drag]">
                  {selectedThreadColumn && selectedThreadColumn !== "in_progress" ? (
                    selectedThreadColumn === "idle" ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => handleUnsettleCard(selectedThreadRef)}
                      >
                        <RotateCcwIcon className="size-3.5" />
                        <T>Move back to review</T>
                      </Button>
                    ) : (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => handleSettleCard(selectedThreadRef)}
                      >
                        <CheckCircle2Icon className="size-3.5 text-guest-foreground" />
                        <T>Mark as done</T>
                      </Button>
                    )
                  ) : null}

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={gt("Open full thread view")}
                          onClick={() =>
                            void navigate({
                              to: "/$environmentId/$threadId",
                              params: buildThreadRouteParams(selectedThreadRef),
                            })
                          }
                        />
                      }
                    >
                      <ExternalLinkIcon className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipPopup side="bottom">
                      <T>Open full thread view</T>
                    </TooltipPopup>
                  </Tooltip>

                  <Button size="xs" variant="ghost" onClick={closeSplitChat}>
                    <XIcon className="size-3.5" />
                    <T>Close</T>
                    <Kbd>ESC</Kbd>
                  </Button>
                </div>
              </div>

              <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
                <ChatView
                  key={scopedThreadKey(selectedThreadRef)}
                  environmentId={selectedThreadRef.environmentId}
                  threadId={selectedThreadRef.threadId}
                  routeKind="server"
                  reserveTitleBarControlInset={false}
                />
              </div>
            </div>
          </>
        ) : null}
      </div>

      <Dialog open={commanderDialogOpen} onOpenChange={setCommanderDialogOpen}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <T>Carbon Commander x Codex Astra</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                Launch Gemini Carbon (High) as the commander to decompose your goal and drive Codex
                gpt-6.3-astra implementation loops until all checks pass.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="commander-project">
                  <T>Project</T>
                </Label>
                <Select
                  value={commanderProjectKey}
                  onValueChange={(value) => {
                    if (typeof value === "string") setCommanderProjectKey(value);
                  }}
                >
                  <SelectTrigger id="commander-project" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {activeProjects.map((project) => {
                      const key = scopedProjectKey(
                        scopeProjectRef(project.environmentId, project.id),
                      );
                      return (
                        <SelectItem key={key} value={key}>
                          {project.title}
                        </SelectItem>
                      );
                    })}
                  </SelectPopup>
                </Select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="commander-effort">
                    <T>Codex Astra effort</T>
                  </Label>
                  <Select
                    value={commanderWorkerEffort}
                    onValueChange={(value) => {
                      if (value === "high" || value === "medium") setCommanderWorkerEffort(value);
                    }}
                  >
                    <SelectTrigger id="commander-effort" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="high">
                        <T>High (Complex / Multi-file)</T>
                      </SelectItem>
                      <SelectItem value="medium">
                        <T>Medium (Fast iteration)</T>
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="commander-isolation">
                    <T>Worker checkout mode</T>
                  </Label>
                  <Select
                    value={commanderIsolation}
                    onValueChange={(value) => {
                      if (value === "shared" || value === "worktree") {
                        setCommanderIsolation(value);
                      }
                    }}
                  >
                    <SelectTrigger id="commander-isolation" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="shared">
                        <T>Shared (Sequential slices)</T>
                      </SelectItem>
                      <SelectItem value="worktree">
                        <T>Worktree (Parallel branches)</T>
                      </SelectItem>
                    </SelectPopup>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="commander-goal">
                  <T>Goal / Backlog items</T>
                </Label>
                <Textarea
                  id="commander-goal"
                  rows={4}
                  placeholder={gt(
                    "Describe the feature, bug list, or multi-step backlog for Carbon Commander to drive with Codex Astra...",
                  )}
                  value={commanderGoal}
                  onChange={(event) => setCommanderGoal(event.target.value)}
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
              disabled={commanderGoal.trim().length === 0}
              onClick={handleLaunchCarbonCommander}
            >
              <CpuIcon className="size-3.5" />
              <T>Prepare Commander thread</T>
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </SidebarInset>
  );
}
