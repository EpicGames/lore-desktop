// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";
import { useCallback, useState } from "react";

import { useAppSelector } from "../../state/hooks";
import { selectBranches } from "../../state/selectors/selectBranches";
import { selectRevisions } from "../../state/selectors/selectRevisions";
import { PlatformEventTag } from "../../types/platformEvents";
import { correlationId } from "../../utils/correlationId";
import { DATE_AXIS_HEIGHT_PX } from "../../utils/graph/constants";
import { injectCommits } from "../utils/fixtures/injectCommits.js";
import { getActiveFixtureId } from "../utils/fixtures/registry.js";
import { sendPlatformEvent } from "../utils/mockBridge";

const DAY_MS = 24 * 60 * 60 * 1000;

const toDateInput = (ms: number) => {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
};

const fromDateInput = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
};

const panelStyle = {
  position: "fixed" as const,
  // Below the switcher: that row's width follows the longest fixture label.
  top: DATE_AXIS_HEIGHT_PX + 40,
  left: 16,
  zIndex: 10,
  padding: "4px 8px",
  backgroundColor: "rgba(0, 0, 0, 0.6)",
  borderRadius: 4,
  fontSize: "0.75rem",
  fontFamily: "monospace",
  color: "#aaa",
  display: "flex",
  alignItems: "center",
  gap: 8,
};

const inputStyle = {
  backgroundColor: themeVars.color.background.elevated.medium,
  color: themeVars.color.foreground.primary,
  border: "none",
  borderRadius: 4,
  fontFamily: "monospace",
  fontSize: "0.75rem",
};

interface IDraft {
  fixtureId: string;
  branchId: string;
  date: string;
  count: number;
  pushed: boolean;
}

export const CommitInjectorConnected = () => {
  // From the store, so a fixture switch cannot leave a dead branch selected.
  const branches = useAppSelector(selectBranches);
  const revisions = useAppSelector(selectRevisions);
  const fixtureId = getActiveFixtureId();
  const [draft, setDraft] = useState<IDraft | null>(null);
  const [status, setStatus] = useState("");

  const newestMs = revisions.at(-1)?.metadata?.timestamp;
  const stale = draft?.fixtureId !== fixtureId;
  const branchId =
    !stale && branches.some((branch) => branch.id === draft?.branchId)
      ? draft.branchId
      : (branches[0]?.id ?? "");
  const date =
    !stale && draft
      ? draft.date
      : toDateInput((newestMs ?? Date.now()) + DAY_MS);
  const count = stale ? 1 : (draft?.count ?? 1);
  const pushed = stale ? true : (draft?.pushed ?? true);

  const update = useCallback(
    (patch: Partial<IDraft>) => {
      setDraft({ fixtureId, branchId, date, count, pushed, ...patch });
      setStatus("");
    },
    [fixtureId, branchId, date, count, pushed]
  );

  const handleInject = useCallback(() => {
    try {
      const { revisionId, isAppend } = injectCommits({
        branchId,
        dayMs: fromDateInput(date),
        count,
        pushed,
      });
      // A push moves the remote pointer and must drive the remote-history
      // handler; a commit is local only. Firing the wrong one exercises the
      // wrong path and leaves the branch's two pointers disagreeing.
      sendPlatformEvent(
        correlationId(),
        pushed
          ? {
              tagName: PlatformEventTag.BRANCH_PUSHED,
              data: { branchId, revisionId },
            }
          : {
              tagName: PlatformEventTag.BRANCH_COMMITTED,
              data: { branchId, revisionId },
            }
      );
      setStatus(
        `${String(count)} ${pushed ? "pushed" : "committed"}, ${isAppend ? "appended" : "inserted"} on ${date}`
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "failed");
    }
  }, [branchId, date, count, pushed]);

  if (branches.length === 0) {
    return null;
  }

  return (
    <div style={panelStyle}>
      <label>
        Inject:{" "}
        <select
          value={branchId}
          onChange={(event) => update({ branchId: event.target.value })}
          style={inputStyle}
        >
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.displayName}
            </option>
          ))}
        </select>
      </label>
      <input
        type="date"
        value={date}
        onChange={(event) => update({ date: event.target.value })}
        style={inputStyle}
      />
      <input
        type="number"
        min={1}
        max={50}
        value={count}
        onChange={(event) => update({ count: Number(event.target.value) || 1 })}
        style={{ ...inputStyle, width: "48px" }}
      />
      <select
        value={pushed ? "push" : "commit"}
        onChange={(event) => update({ pushed: event.target.value === "push" })}
        style={inputStyle}
      >
        <option value="push">push</option>
        <option value="commit">commit</option>
      </select>
      <button type="button" onClick={handleInject} style={inputStyle}>
        inject
      </button>
      {status && <span>{status}</span>}
    </div>
  );
};
