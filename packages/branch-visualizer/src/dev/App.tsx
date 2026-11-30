// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, highDensityThemeClass } from "@epicgames/eds-react";
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";

import { BranchVisualizerConnected as BranchVisualizer } from "../components/BranchVisualizerConnected";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ErrorRenderer } from "../components/ErrorRenderer";
import { FullscreenErrorLayout } from "../components/FullscreenErrorLayout";
import "../config/i18n";
import { DebugDumpButton, startConsoleCapture } from "../debug";
import { FixtureSwitcherConnected } from "./components/FixtureSwitcherConnected";
import { GlobalStyles } from "./components/GlobalStyles";
import { scriptedPan } from "./components/scriptedPan";
import { IpcProvider } from "./state/ipcProvider";
import {
  branchListRequested,
  revisionInfoRequested,
} from "../state/actions/branchList";
import { initStore } from "../state/actions/initStore";
import { currentUserInfoRequested } from "../state/actions/userInfo";
import { useAppDispatch, useAppSelector } from "../state/hooks";
import { selectCurrentBranchId } from "../state/selectors/selectBranches";
import { hideArchivedBranches } from "../state/slices/branchesSlice";
import { focusRequested } from "../state/slices/revisionsSlice";
import { createStoreWithIpcProvider } from "../state/store";
import { spacing } from "../theme/spacing";
import { BranchStateControls } from "./components/BranchStateControls";
import { CommitInjectorConnected } from "./components/CommitInjectorConnected";
import { switchToBranch } from "./components/contextMenus/editorCommands";
import { renderDevMenu } from "./components/contextMenus/renderDevMenu";
import { dumpToFixture } from "./utils/fixtures/dumpToFixture";
import { registerFixture, setActiveFixtureId } from "./utils/fixtures/registry";

import type { IDebugDump } from "../debug";
import type { RevisionSelectedHandler } from "../types/contextMenu";

// Start capturing console logs for debug dumps
startConsoleCapture();

const mockStore = createStoreWithIpcProvider(new IpcProvider());

const perfControlsStyle = {
  position: "fixed" as const,
  bottom: 56,
  left: 16,
  zIndex: 10,
  display: "flex",
  gap: spacing(2),
  alignItems: "center",
  padding: "4px 8px",
  backgroundColor: "rgba(0, 0, 0, 0.6)",
  borderRadius: 4,
  fontSize: "0.75rem",
  fontFamily: "monospace",
  color: "#aaa",
};

const logRevisionSelected: RevisionSelectedHandler = (selection) => {
  console.info("onRevisionSelected", selection);
};

const AppRoot = () => {
  const dispatch = useAppDispatch();
  const [reuseLanes, setReuseLanes] = useState(false);
  const [remoteBranchesEnabled, setRemoteBranchesEnabled] = useState(true);
  const revealedArchivedBranchIds = useAppSelector(
    (state) => state.branchesSlice.revealedArchivedBranchIds
  );
  const currentRevisionId = useAppSelector(
    (state) => state.revisionsSlice.currentRevision
  );
  const currentBranchId = useAppSelector(selectCurrentBranchId);

  const handleDumpLoaded = useCallback(
    (dump: IDebugDump) => {
      const converted = dumpToFixture(dump);
      registerFixture(converted.fixture);
      setActiveFixtureId(converted.fixture.id);
      setReuseLanes(converted.reuseLanes);
      if (revealedArchivedBranchIds.length > 0) {
        dispatch(
          hideArchivedBranches({ branchIds: revealedArchivedBranchIds })
        );
      }
      dispatch(initStore());
      dispatch(currentUserInfoRequested());
      dispatch(branchListRequested({ remoteBranchesEnabled }));
      dispatch(revisionInfoRequested({ isCurrentRevision: true }));
    },
    [dispatch, revealedArchivedBranchIds, remoteBranchesEnabled]
  );

  const handleScriptedPan = useCallback(() => {
    const svg = document.querySelector("svg");
    if (!svg) return;
    void scriptedPan(svg, () => {
      if (currentRevisionId && currentBranchId) {
        dispatch(
          focusRequested({
            revisionId: currentRevisionId,
            branchId: currentBranchId,
          })
        );
      }
    });
  }, [dispatch, currentRevisionId, currentBranchId]);

  return (
    <div css={{ width: "100vw", height: "100vh", margin: 0, padding: 0 }}>
      <GlobalStyles />
      <FixtureSwitcherConnected />
      <CommitInjectorConnected />
      <div style={perfControlsStyle}>
        <label>
          <input
            type="checkbox"
            checked={reuseLanes}
            onChange={(event) => setReuseLanes(event.target.checked)}
          />{" "}
          reuseLanes
        </label>
        <label>
          <input
            type="checkbox"
            checked={remoteBranchesEnabled}
            onChange={(event) => setRemoteBranchesEnabled(event.target.checked)}
          />{" "}
          remoteBranches
        </label>
        <Button onClick={handleScriptedPan}>Scripted pan</Button>
        <BranchStateControls />
      </div>
      <DebugDumpButton
        store={mockStore}
        onDumpLoaded={handleDumpLoaded}
        position="bottom-left"
        reuseLanes={reuseLanes}
      />
      <ErrorBoundary
        renderError={(error) => (
          <FullscreenErrorLayout>
            <ErrorRenderer error={error} />
          </FullscreenErrorLayout>
        )}
      >
        <BranchVisualizer
          key={String(remoteBranchesEnabled)}
          telemetryEnabled
          reuseLanes={reuseLanes}
          remoteBranchesEnabled={remoteBranchesEnabled}
          onSwitchBranchRequest={switchToBranch}
          onRevisionSelected={logRevisionSelected}
          onMenuTrigger={renderDevMenu}
          nodeMenuTrigger="hover"
        />
      </ErrorBoundary>
    </div>
  );
};

const Root = () => {
  useEffect(() => {
    document.documentElement.classList.add(highDensityThemeClass);

    return () => {
      document.documentElement.classList.remove(highDensityThemeClass);
    };
  }, []);

  return (
    <Provider store={mockStore}>
      <AppRoot />
    </Provider>
  );
};

const container = document.getElementById("root");

const root = createRoot(container!);
root.render(<Root />);
