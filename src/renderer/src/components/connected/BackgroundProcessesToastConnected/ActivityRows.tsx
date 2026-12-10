// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, ProgressIndicator, themeVars } from "@epicgames/eds-react";
import { useAppSelector } from "@renderer/state/hooks";
import { selectActivityRows } from "@renderer/state/slices/longRunningOperationsSlice";
import { spacing } from "@renderer/theme/spacing";
import { commandName, phaseLabel } from "@renderer/utils/inFlightCommandNames";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { ElapsedLabel } from "./ElapsedLabel";

import type { CssProps } from "@renderer/theme/styles";
import type { InFlightCommand } from "@shared/inFlightCommands";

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

const ActivityRow = memo(function ActivityRow({
  commands,
  isBackground,
}: {
  commands: InFlightCommand[];
  isBackground: boolean;
}) {
  const { t } = useTranslation();
  const [oldest] = commands;
  const cancellable = useMemo(
    () => commands.filter((command) => command.cancellable),
    [commands]
  );
  // Background reads are safe to stop: the next refresh starts them again.
  const handleCancel = useCallback(() => {
    for (const command of cancellable) {
      window.api.loreCancel(command.commandId);
    }
  }, [cancellable]);
  const phase = phaseLabel(t, oldest.phase);
  return (
    <div css={rowStyle} data-testid="activity-row">
      <div css={labelStyle}>
        <ProgressIndicator
          label={
            <ElapsedLabel
              since={oldest.startedAt}
              messageKey={
                isBackground
                  ? "activity.label.background"
                  : "activity.label.user"
              }
              params={{ name: commandName(t, oldest.command), phase }}
            />
          }
        />
      </div>
      {cancellable.length > 0 ? (
        <Button variant="ghost" onClick={handleCancel}>
          {t("activity.cancel")}
        </Button>
      ) : null}
    </div>
  );
});

// Announces each command once, when it first appears; later ticks and phase
// changes stay silent.
function useAnnouncement(
  user: InFlightCommand[],
  background: InFlightCommand[]
): string {
  const { t } = useTranslation();
  const announced = useRef<Record<string, true>>(Object.create(null));
  const [message, setMessage] = useState("");
  useEffect(() => {
    const current = [...user, ...background];
    const present: Record<string, true> = Object.create(null);
    for (const command of current) present[command.commandId] = true;
    for (const id of Object.keys(announced.current)) {
      if (!present[id]) delete announced.current[id];
    }
    const fresh = current.filter(
      (command) => !announced.current[command.commandId]
    );
    if (fresh.length === 0) return;
    for (const command of fresh) announced.current[command.commandId] = true;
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
  }, [user, background, t]);
  return message;
}

export const ActivityRows = memo(function ActivityRows() {
  const { user, background } = useAppSelector(selectActivityRows);
  const message = useAnnouncement(user, background);
  return (
    <>
      <div
        css={liveRegionStyle}
        role="status"
        aria-live="polite"
        data-testid="activity-live-region"
      >
        {message}
      </div>
      {user.map((command) => (
        <ActivityRow
          key={command.commandId}
          commands={[command]}
          isBackground={false}
        />
      ))}
      {background.length > 0 ? (
        <ActivityRow commands={background} isBackground />
      ) : null}
    </>
  );
});
