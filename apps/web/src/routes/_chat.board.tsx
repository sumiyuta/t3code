import { createFileRoute } from "@tanstack/react-router";

import { BoardWorkspacePage } from "../components/board/BoardWorkspacePage";
import { parseBoardSearch } from "../components/board/boardView.logic";

export const Route = createFileRoute("/_chat/board")({
  validateSearch: parseBoardSearch,
  component: BoardWorkspacePage,
});
