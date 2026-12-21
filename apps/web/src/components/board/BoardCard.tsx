import type { ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { BotIcon, CheckCircle2Icon, FileTextIcon, PinIcon, RotateCcwIcon } from "lucide-react";

import { cn } from "../../lib/utils";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { Badge } from "../ui/badge";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  formatBoardCardTimestamp,
  type BoardActionDetail,
  type BoardThreadCardItem,
} from "./boardView.logic";

function BoardActionBadge({ detail }: { readonly detail: BoardActionDetail }) {
  if (detail === "approval") {
    return (
      <Badge variant="warning" size="sm">
        <T>Approval</T>
      </Badge>
    );
  }
  if (detail === "user_input") {
    return (
      <Badge variant="info" size="sm">
        <T>Input</T>
      </Badge>
    );
  }
  if (detail === "failed") {
    return (
      <Badge variant="error" size="sm">
        <T>Error</T>
      </Badge>
    );
  }
  if (detail === "plan_ready") {
    return (
      <Badge variant="secondary" size="sm">
        <T>Plan</T>
      </Badge>
    );
  }
  if (detail === "guest") {
    return (
      <Badge variant="outline" size="sm">
        <T>Guest</T>
      </Badge>
    );
  }
  return null;
}

export function BoardCard({
  item,
  isSelected,
  onSelect,
  onSettle,
  onUnsettle,
}: {
  readonly item: BoardThreadCardItem;
  readonly isSelected: boolean;
  readonly onSelect: (threadRef: ScopedThreadRef) => void;
  readonly onSettle: (threadRef: ScopedThreadRef) => void;
  readonly onUnsettle: (threadRef: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const title = item.thread.title.trim() || gt("Untitled thread");
  const timestamp = formatBoardCardTimestamp(item.thread.updatedAt);

  return (
    <article
      data-board-card={item.thread.id}
      className={cn(
        "group/card relative rounded-xl border text-left transition-colors",
        isSelected
          ? "border-guest/70 bg-guest/15 shadow-xs"
          : "border-border/70 bg-card/85 hover:border-border hover:bg-accent/40 dark:bg-card/65 dark:hover:bg-accent/35",
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(item.threadRef)}
        className="flex w-full flex-col gap-2.5 rounded-xl p-3 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <div className="flex items-start gap-2">
          <FileTextIcon
            className={cn(
              "mt-0.5 size-3.5 shrink-0",
              isSelected ? "text-guest-foreground" : "text-muted-foreground",
            )}
          />
          <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-semibold text-foreground">
            {title}
          </span>
          {item.thread.pinnedAt != null ? (
            <PinIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground/75" />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="truncate font-medium">{item.providerLabel}</span>
          {item.prNumber !== null ? (
            <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
              <PullRequestGlyph.pullRequest className="size-3" />#{item.prNumber}
            </span>
          ) : null}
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
          <BoardActionBadge detail={item.actionDetail} />
        </div>

        <div className="flex items-center justify-between gap-2 pr-7 text-xs tabular-nums text-muted-foreground/85">
          <span>{timestamp}</span>
        </div>
      </button>

      {item.quickAction === "settle" ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={gt("Mark as done")}
                onClick={(event) => {
                  event.stopPropagation();
                  onSettle(item.threadRef);
                }}
                className="absolute right-2.5 bottom-2.5 inline-flex size-7 items-center justify-center rounded-lg border border-guest/40 bg-guest/15 text-guest-foreground opacity-0 shadow-xs transition-all group-hover/card:opacity-100 hover:border-guest/70 hover:bg-guest/25 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-hidden"
              />
            }
          >
            <CheckCircle2Icon className="size-4" />
          </TooltipTrigger>
          <TooltipPopup side="top">
            <T>Mark as done</T>
          </TooltipPopup>
        </Tooltip>
      ) : item.quickAction === "unsettle" ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={gt("Move back to review")}
                onClick={(event) => {
                  event.stopPropagation();
                  onUnsettle(item.threadRef);
                }}
                className="absolute right-2.5 bottom-2.5 inline-flex size-7 items-center justify-center rounded-lg border border-border bg-background/90 text-muted-foreground opacity-0 shadow-xs transition-all group-hover/card:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-hidden"
              />
            }
          >
            <RotateCcwIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">
            <T>Move back to review</T>
          </TooltipPopup>
        </Tooltip>
      ) : null}
    </article>
  );
}
