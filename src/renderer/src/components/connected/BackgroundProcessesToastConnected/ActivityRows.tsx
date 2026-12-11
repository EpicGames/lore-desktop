// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, ProgressIndicator, themeVars } from "@epicgames/eds-react";
import { useAppSelector } from "@renderer/state/hooks";
import {
  selectActivityRows,
  selectKnownActivityCommands,
  selectLoadedCount,
} from "@renderer/state/slices/longRunningOperationsSlice";
import { spacing } from "@renderer/theme/spacing";
import { commandName, phaseLabel } from "@renderer/utils/inFlightCommandNames";
import { memo, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { ElapsedLabel } from "./ElapsedLabel";

import type { CssProps } from "@renderer/theme/styles";
import type { InFlightCommand, InFlightPhase } from "@shared/inFlightCommands";

const rowStyle: CssProps = {
  minWidth: "250px",
  maxWidth: "360px",
  padding: spacing(1, 2),
  backgroundColor: themeVars.color.background.elevated.low,
  borderTop: `1px solid ${themeVars.color.border.subtle}`,
  display: "flex",
  alignItems: "center",
  gap: spacing(1),
};

const listStyle: CssProps = { display: "flex", flexDirection: "column" };

const labelStyle: CssProps = { flex: 1, minWidth: 0 };

// The ticking elapsed label is deliberately outside the live region: it would
// be re-announced every second.
const liveRegionStyle: CssProps = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
};

const loadedKeys: Record<string, string> = {
  branchList: "toast.progress.branches",
  revisionHistory: "toast.progress.revisions",
};

const ActivityRow = memo(function ActivityRow({
  command,
  phase,
  startedAt,
  cancelIds,
  isBackground,
  loaded,
}: {
  command: string;
  phase: InFlightPhase;
  startedAt: number;
  cancelIds: string;
  isBackground: boolean;
  loaded?: number;
}) {
  const { t } = useTranslation();
  // Background reads are safe to stop: the next refresh starts them again.
  const handleCancel = useCallback(() => {
    for (const commandId of JSON.parse(cancelIds) as string[]) {
      window.api.loreCancel(commandId);
    }
  }, [cancelIds]);
  return (
    <div css={rowStyle} data-testid="activity-row">
      <div css={labelStyle}>
        <ProgressIndicator
          label={
            <ElapsedLabel
              since={startedAt}
              messageKey={
                isBackground
                  ? "activity.label.background"
                  : loaded === undefined
                    ? "activity.label.user"
                    : "activity.label.userCounted"
              }
              params={{
                name: commandName(t, command),
                phase: phaseLabel(t, phase),
                loaded:
                  loaded === undefined
                    ? ""
                    : t(loadedKeys[command], { count: loaded }),
              }}
            />
          }
        />
      </div>
      {cancelIds !== "[]" ? (
        <Button variant="ghost" onClick={handleCancel}>
          {t("activity.cancel")}
        </Button>
      ) : null}
    </div>
  );
});

const CountedActivityRow = memo(function CountedActivityRow({
  commandId,
  ...rest
}: {
  commandId: string;
  command: string;
  phase: InFlightPhase;
  startedAt: number;
  cancelIds: string;
  isBackground: boolean;
}) {
  const count = useAppSelector((state) => selectLoadedCount(state, commandId));
  const loaded = Object.hasOwn(loadedKeys, rest.command) ? count : undefined;
  return <ActivityRow {...rest} loaded={loaded} />;
});

const cancelIdsOf = (commands: InFlightCommand[]) =>
  JSON.stringify(
    commands
      .filter((command) => command.cancellable)
      .map((command) => command.commandId)
  );

// Module-level so a remount of the monitor does not announce a running command
// again; pruned against every in-flight command, not just the visible rows.
const announced: Record<string, number> = Object.create(null);

// Announces each command once, when it first appears; later ticks and phase
// changes stay silent.
function useAnnouncement(
  user: InFlightCommand[],
  background: InFlightCommand[]
): string {
  const { t } = useTranslation();
  const inFlight = useAppSelector(selectKnownActivityCommands);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const current = [...user, ...background];
    const present: Record<string, true> = Object.create(null);
    for (const command of inFlight) present[command.commandId] = true;
    for (const id of Object.keys(announced)) {
      if (!present[id]) delete announced[id];
    }
    const fresh = current.filter(
      (command) => announced[command.commandId] !== command.startedAt
    );
    if (fresh.length === 0) return;
    for (const command of fresh)
      announced[command.commandId] = command.startedAt;
    // One message per change; a person's command outranks background work.
    const first =
      fresh.find((command) => command.trigger === "user") ?? fresh[0];
    setMessage(
      first.trigger === "background"
        ? t("activity.announce.background")
        : t("activity.announce.user", {
            name: commandName(t, first.command),
            phase: phaseLabel(t, first.phase),
          })
    );
  }, [user, background, inFlight, t]);
  return message;
}

export const ActivityRows = memo(function ActivityRows() {
  const { user, background } = useAppSelector(selectActivityRows);
  const message = useAnnouncement(user, background);
  return (
    <div css={listStyle}>
      <div
        css={liveRegionStyle}
        role="status"
        aria-live="polite"
        data-testid="activity-live-region"
      >
        {message}
      </div>
      {user.map((command) => (
        <CountedActivityRow
          key={command.commandId}
          commandId={command.commandId}
          command={command.command}
          phase={command.phase}
          startedAt={command.startedAt}
          cancelIds={cancelIdsOf([command])}
          isBackground={false}
        />
      ))}
      {background.length > 0 ? (
        <ActivityRow
          command={background[0].command}
          phase={background[0].phase}
          startedAt={background[0].startedAt}
          cancelIds={cancelIdsOf(background)}
          isBackground
        />
      ) : null}
    </div>
  );
});
