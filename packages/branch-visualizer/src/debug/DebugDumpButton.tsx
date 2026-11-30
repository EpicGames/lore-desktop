// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, Text, themeVars } from "@epicgames/eds-react";
import { useCallback, useRef, useState } from "react";

import { DEBUG_DUMP_ENABLED, getCapturedLogs } from "./captureConsole";
import { getDebugViewport } from "./debugState";
import { runDiagnostics } from "./diagnostics";
import { getEventHistory } from "./eventHistory";
import {
  getDumpSummary,
  loadDumpFromClipboard,
  loadDumpFromFile,
} from "./replayDump";
import {
  selectBranches,
  selectCurrentBranchId,
} from "../state/selectors/selectBranches";
import { selectRevealedArchivedBranchIds } from "../state/selectors/selectRevealedArchivedBranchIds";
import { selectRevisions } from "../state/selectors/selectRevisions";
import { selectCurrentUser } from "../state/selectors/selectUsers";
import { findEffectiveSyncedBranchId } from "../utils/findEffectiveSyncedBranchId";
import { DATE_AXIS_HEIGHT_PX } from "../utils/graph/constants";
import { buildGraphLayout } from "../utils/graph/graphLayout";

import type { IDebugDump } from "./createDebugDump";
import type { RootState } from "../state/store";
import type { Store } from "@reduxjs/toolkit";

export interface IDebugDumpButtonProps {
  store: Store;
  onDumpLoaded?: (dump: IDebugDump) => void;
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  reuseLanes?: boolean;
}

const positionStyles = {
  "top-left": { top: DATE_AXIS_HEIGHT_PX + 10, left: 10 },
  "top-right": { top: DATE_AXIS_HEIGHT_PX + 10, right: 10 },
  "bottom-left": { bottom: 10, left: 10 },
  "bottom-right": { bottom: 10, right: 10 },
};

const readRenderedBranchLabels = (): string[] =>
  Array.from(document.querySelectorAll("[data-branch-name]")).flatMap((el) => {
    const name = el.getAttribute("data-branch-name");
    return name ? [name] : [];
  });

export const DebugDumpButton = ({
  store,
  onDumpLoaded,
  position = "bottom-right",
  reuseLanes = false,
}: IDebugDumpButtonProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createDump = useCallback((): IDebugDump | null => {
    if (!DEBUG_DUMP_ENABLED) return null;
    try {
      // Via the same selectors the live layout uses. Deriving these by hand
      // drifts from what the app renders: the branch list has to be
      // de-duplicated across local/remote and filtered by the personal-branch
      // settings, or the dump shows branches the user cannot see.
      const state = store.getState() as RootState;
      const reduxState = state as unknown as Record<string, unknown>;

      const branches = selectBranches(state);
      const revisions = selectRevisions(state);
      const currentUser = selectCurrentUser(state);
      const currentBranchId = selectCurrentBranchId(state);
      const { archivedBranches } = state.branchesSlice;
      const revealedArchivedBranchIds = selectRevealedArchivedBranchIds(state);
      const { parentResolutionRevisions, currentRevision } =
        state.revisionsSlice;

      const syncedBranchId = findEffectiveSyncedBranchId(
        currentBranchId,
        (id) => branches.find((b) => b.id === id) ?? archivedBranches[id]
      );

      const graphLayout = buildGraphLayout(
        revisions,
        branches,
        currentUser,
        parentResolutionRevisions,
        undefined,
        archivedBranches,
        revealedArchivedBranchIds,
        syncedBranchId,
        currentRevision,
        { reuseLanes }
      );

      const consoleLogs = getCapturedLogs();
      const eventHistory = getEventHistory();
      const renderedBranchLabels = readRenderedBranchLabels();
      const viewport = getDebugViewport() ?? {
        x: 0,
        y: 0,
        scale: 1,
        width: window.innerWidth || 0,
        height: window.innerHeight || 0,
      };

      const diagnostics = runDiagnostics({
        graphLayout,
        visibleNodeIds: Object.keys(graphLayout.nodes),
        renderedBranchLabels,
        reduxState: reduxState as Record<string, unknown>,
      });

      const dump: IDebugDump = {
        meta: {
          timestamp: new Date().toISOString(),
          version: "1.0.0",
          url: typeof window !== "undefined" ? window.location.href : "",
          userAgent:
            typeof navigator !== "undefined" ? navigator.userAgent : "",
        },
        redux: reduxState as Record<string, unknown>,
        props: { reuseLanes },
        viewport,
        computed: {
          graphLayout,
          visibleNodeIds: Object.keys(graphLayout.nodes),
          visibleEdgeKeys: graphLayout.edges.map((e) => `${e.from}-${e.to}`),
          renderedBranchLabels,
        },
        realtime: eventHistory,
        console: consoleLogs,
        diagnostics,
      };

      return dump;
    } catch (error) {
      console.error("Failed to create debug dump:", error);
      setStatus(
        `Error: ${error instanceof Error ? error.message : String(error)}`
      );
      return null;
    }
  }, [store, reuseLanes]);

  const copyToClipboard = async (dump: IDebugDump): Promise<boolean> => {
    try {
      const json = JSON.stringify(dump, null, 2);
      await navigator.clipboard.writeText(json);
      return true;
    } catch (error) {
      console.error("Failed to copy to clipboard:", error);
      return false;
    }
  };

  const downloadAsFile = (dump: IDebugDump): void => {
    const json = JSON.stringify(dump, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `branch-visualizer-debug-${dump.meta.timestamp.replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyToClipboard = useCallback(async () => {
    const dump = createDump();
    if (!dump) return;

    const success = await copyToClipboard(dump);
    if (success) {
      setStatus("Copied to clipboard!");
      setSummary(getDumpSummary(dump));
    } else {
      setStatus("Failed to copy to clipboard");
    }

    setTimeout(() => setStatus(null), 3000);
  }, [createDump]);

  const handleDownload = useCallback(() => {
    const dump = createDump();
    if (!dump) return;

    downloadAsFile(dump);
    setStatus("Downloaded!");
    setSummary(getDumpSummary(dump));

    setTimeout(() => setStatus(null), 3000);
  }, [createDump]);

  const handleLoadFromClipboard = useCallback(async () => {
    const result = await loadDumpFromClipboard();
    if (result.success && result.dump) {
      setStatus("Loaded from clipboard!");
      setSummary(getDumpSummary(result.dump));
      onDumpLoaded?.(result.dump);
    } else {
      setStatus(`Error: ${result.error}`);
    }

    setTimeout(() => setStatus(null), 3000);
  }, [onDumpLoaded]);

  const handleLoadFromFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      const result = await loadDumpFromFile(file);
      if (result.success && result.dump) {
        setStatus("Loaded from file!");
        setSummary(getDumpSummary(result.dump));
        onDumpLoaded?.(result.dump);
      } else {
        setStatus(`Error: ${result.error}`);
      }

      // Reset input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setTimeout(() => setStatus(null), 3000);
    },
    [onDumpLoaded]
  );

  // Early return after all hooks
  if (!DEBUG_DUMP_ENABLED) {
    return null;
  }

  const containerStyle = {
    position: "fixed",
    ...positionStyles[position],
    zIndex: 9999,
    fontSize: 12,
  } as const;

  const buttonStyle = {
    padding: "8px 12px",
    backgroundColor: themeVars.color.background.elevated.medium,
    color: themeVars.color.foreground.primary,
    border: `1px solid ${themeVars.color.neutral["400"]}`,
    borderRadius: 4,
    cursor: "pointer",
    marginBottom: 4,
    display: "flex",
    alignItems: "center",
    width: "100%",
    textAlign: "left",
  } as const;

  const panelStyle = {
    backgroundColor: themeVars.color.neutral["200"],
    border: `1px solid ${themeVars.color.neutral["400"]}`,
    borderRadius: 4,
    padding: 8,
    minWidth: 200,
  };

  const statusStyle = {
    padding: "4px 8px",
    backgroundColor: status?.startsWith("Error")
      ? themeVars.color.foreground.critical
      : themeVars.color.foreground.success,
    color: themeVars.color.foreground.primary,
    borderRadius: 4,
    marginTop: 8,
  };

  const summaryStyle = {
    marginTop: 8,
    padding: 8,
    backgroundColor: themeVars.color.neutral["100"],
    borderRadius: 4,
    whiteSpace: "pre-wrap",
    maxHeight: 300,
    overflow: "auto",
    fontSize: 10,
  };

  return (
    <div css={containerStyle}>
      {!isExpanded ? (
        <Button
          css={{
            ...buttonStyle,
            backgroundColor: themeVars.color.palette.orange["400"],
            fontWeight: "bold",
          }}
          onClick={() => setIsExpanded(true)}
          title="Debug Tools"
        >
          Debug
        </Button>
      ) : (
        <div css={panelStyle}>
          <div
            css={{
              display: "flex",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <Text
              variant="uiSM"
              css={{
                color: themeVars.color.foreground.primary,
                fontWeight: "bold",
              }}
            >
              Debug Tools
            </Text>
            <Button
              css={{
                background: "none",
                border: "none",
                color: themeVars.color.foreground.secondary,
                cursor: "pointer",
              }}
              onClick={() => {
                setIsExpanded(false);
                setSummary(null);
              }}
            >
              X
            </Button>
          </div>

          <Text
            variant="uiXS"
            css={{
              color: themeVars.color.foreground.secondary,
              marginBottom: 8,
              fontSize: 10,
            }}
          >
            Capture:
          </Text>
          <Button css={buttonStyle} onClick={handleCopyToClipboard}>
            Copy to Clipboard
          </Button>
          <Button css={buttonStyle} onClick={handleDownload}>
            Download JSON
          </Button>

          {onDumpLoaded && (
            <>
              <Text
                variant="uiXS"
                css={{
                  color: themeVars.color.foreground.secondary,
                  marginBottom: 8,
                  marginTop: 12,
                  fontSize: 10,
                }}
              >
                Load (for replay):
              </Text>
              <Button css={buttonStyle} onClick={handleLoadFromClipboard}>
                Load from Clipboard
              </Button>
              <Button
                css={buttonStyle}
                onClick={() => fileInputRef.current?.click()}
              >
                Load from File
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                style={{ display: "none" }}
                onChange={handleLoadFromFile}
              />
            </>
          )}

          {status && <div css={statusStyle}>{status}</div>}

          {summary && <div css={summaryStyle}>{summary}</div>}
        </div>
      )}
    </div>
  );
};
