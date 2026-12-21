import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { BotIcon, CheckCircle2Icon, GitBranchIcon, RotateCcwIcon } from "lucide-react";

import { cn } from "../../lib/utils";
import { ProjectFavicon } from "../ProjectFavicon";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  formatBoardCardTimestamp,
  type BoardColumnId,
  type BoardThreadCardItem,
} from "./boardView.logic";

export function BoardColumnPill({
  column,
  count,
  active,
  onClick,
}: {
  readonly column: BoardColumnId;
  readonly count?: number | undefined;
  readonly active?: boolean | undefined;
  readonly onClick?: (() => void) | undefined;
}) {
  const styles: Record<
    BoardColumnId,
    { readonly dot: string; readonly chip: string; readonly activeChip: string }
  > = {
    on_hold: {
      dot: "bg-warning",
      chip: "border-warning/30 bg-warning/10 text-warning-foreground",
      activeChip: "border-warning/70 bg-warning/20 text-warning-foreground",
    },
    in_progress: {
      dot: "bg-info animate-pulse",
      chip: "border-info/30 bg-info/10 text-info-foreground",
      activeChip: "border-info/70 bg-info/20 text-info-foreground",
    },
    action_required: {
      dot: "bg-error",
      chip: "border-error/30 bg-error/10 text-error-foreground",
      activeChip: "border-error/70 bg-error/20 text-error-foreground",
    },
    review: {
      dot: "bg-guest",
      chip: "border-guest/30 bg-guest/12 text-guest-foreground",
      activeChip: "border-guest/70 bg-guest/25 text-guest-foreground",
    },
    idle: {
      dot: "bg-muted-foreground/65",
      chip: "border-border/80 bg-muted/45 text-muted-foreground",
      activeChip: "border-foreground/40 bg-muted text-foreground",
    },
  };

  const style = styles[column];
  const label =
    column === "on_hold" ? (
      <T>On hold</T>
    ) : column === "in_progress" ? (
      <T>In progress</T>
    ) : column === "action_required" ? (
      <T>Action required</T>
    ) : column === "review" ? (
      <T>Review</T>
    ) : (
      <T>Idle</T>
    );

  const badge = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
        active ? style.activeChip : style.chip,
        onClick && "cursor-pointer hover:brightness-110",
      )}
    >
      <span className={cn("size-1.5 rounded-full", style.dot)} />
      {label}
    </span>
  );

  if (!onClick) {
    return (
      <span className="inline-flex items-center gap-1.5">
        {badge}
        {count !== undefined ? (
          <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
        ) : null}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {badge}
      {count !== undefined ? (
        <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
      ) : null}
    </button>
  );
}

export function BoardTableView({
  items,
  projectByKey,
  selectedThreadKey,
  onSelect,
  onSettle,
  onUnsettle,
}: {
  readonly items: ReadonlyArray<BoardThreadCardItem>;
  readonly projectByKey: ReadonlyMap<string, EnvironmentProject>;
  readonly selectedThreadKey: string | null;
  readonly onSelect: (threadRef: ScopedThreadRef) => void;
  readonly onSettle: (threadRef: ScopedThreadRef) => void;
  readonly onUnsettle: (threadRef: ScopedThreadRef) => void;
}) {
  const gt = useGT();

  if (items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-12 text-sm text-muted-foreground">
        <T>No matching threads found.</T>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto px-4 pb-6">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 border-b border-border bg-background/95 text-xs text-muted-foreground backdrop-blur-xs">
          <tr>
            <th className="py-2.5 pr-3 pl-2 font-medium">
              <T>Status</T>
            </th>
            <th className="px-3 py-2.5 font-medium">
              <T>Thread</T>
            </th>
            <th className="px-3 py-2.5 font-medium">
              <T>Project</T>
            </th>
            <th className="px-3 py-2.5 font-medium">
              <T>Provider</T>
            </th>
            <th className="px-3 py-2.5 font-medium">
              <T>Updated</T>
            </th>
            <th className="py-2.5 pr-2 pl-3 text-right font-medium">
              <T>Action</T>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {items.map((item) => {
            const key = scopedThreadKey(item.threadRef);
            const isSelected = key === selectedThreadKey;
            const project = projectByKey.get(item.projectKey);
            const title = item.thread.title.trim() || gt("Untitled thread");

            return (
              <tr
                key={key}
                onClick={() => onSelect(item.threadRef)}
                className={cn(
                  "cursor-pointer transition-colors",
                  isSelected ? "bg-guest/12" : "hover:bg-accent/35",
                )}
              >
                <td className="py-2.5 pr-3 pl-2 whitespace-nowrap">
                  <BoardColumnPill column={item.column} />
                </td>
                <td className="max-w-md px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-foreground">{title}</span>
                    {item.activeChildWorkersCount > 0 ? (
                      <Badge variant="info" size="sm">
                        <BotIcon className="size-3" />
                        <T>
                          Astra x <Var>{item.activeChildWorkersCount}</Var>
                        </T>
                      </Badge>
                    ) : item.totalChildWorkersCount > 0 ? (
                      <Badge variant="secondary" size="sm">
                        <BotIcon className="size-3" />
                        <T>
                          Commander · <Var>{item.totalChildWorkersCount}</Var>
                        </T>
                      </Badge>
                    ) : null}
                  </div>
                  {item.thread.branch ? (
                    <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <GitBranchIcon className="size-3 shrink-0" />
                      <span className="truncate">{item.thread.branch}</span>
                    </div>
                  ) : null}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    {project ? <ProjectFavicon project={project} className="size-3.5" /> : null}
                    <span className="max-w-40 truncate">{item.projectTitle}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
                  {item.providerLabel}
                </td>
                <td className="px-3 py-2.5 text-xs tabular-nums whitespace-nowrap text-muted-foreground">
                  {formatBoardCardTimestamp(item.thread.updatedAt)}
                </td>
                <td
                  className="py-2.5 pr-2 pl-3 text-right whitespace-nowrap"
                  onClick={(event) => event.stopPropagation()}
                >
                  {item.quickAction === "settle" ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={gt("Mark as done")}
                            onClick={() => onSettle(item.threadRef)}
                          />
                        }
                      >
                        <CheckCircle2Icon className="size-4 text-guest-foreground" />
                      </TooltipTrigger>
                      <TooltipPopup side="left">
                        <T>Mark as done</T>
                      </TooltipPopup>
                    </Tooltip>
                  ) : item.quickAction === "unsettle" ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            aria-label={gt("Move back to review")}
                            onClick={() => onUnsettle(item.threadRef)}
                          />
                        }
                      >
                        <RotateCcwIcon className="size-3.5 text-muted-foreground" />
                      </TooltipTrigger>
                      <TooltipPopup side="left">
                        <T>Move back to review</T>
                      </TooltipPopup>
                    </Tooltip>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
