// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ChevronRightIcon, Text, themeVars } from "@epicgames/eds-react";
import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { spacing } from "@renderer/theme/spacing";
import { highlightJsonObject } from "@renderer/utils/highlight/highlightJsonObject";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { VList } from "virtua";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";

const consoleEventsPanelEventStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  borderBottom: `1px solid ${themeVars.color.border.strong.default}`,
  padding: spacing(),
  gap: spacing(),
  cursor: "pointer",
  "&:hover": {
    background: themeVars.color.neutral[200],
  },
  "&:last-of-type": {
    borderBottom: "none",
  },
};

const consoleEventsEmptyPanelStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "100%",
  minHeight: "100px",
};

const consoleEventIconStyle: CssProps = {
  height: "10px",
  width: "10px",
  alignSelf: "flex-start",
  marginTop: spacing(),
};
const consoleEventContentStyle: CssProps = {
  fontSize: themeVars.typography.text.size.sm,
  padding: 0,
  margin: spacing(),
  whiteSpace: "break-spaces",
};

const listStyle: CssProps = {
  position: "relative",
  flexGrow: 1,
  height: "100%",
  overflowY: "auto",
  overflowX: "hidden",
};

// Estimated size for 1 event line containing non-wrapped content
const EVENTS_LIST_ROW_SIZE = 28;

type IConsoleEventRowProps = {
  event: LoreEvent;
  expanded: boolean;
  onToggleExpand: () => void;
};
const ConsoleEventRow = memo(
  ({ event, expanded, onToggleExpand }: IConsoleEventRowProps) => {
    const highlighted = useMemo(
      () => highlightJsonObject(event, expanded),
      [event, expanded]
    );

    return (
      <div css={consoleEventsPanelEventStyle} onClick={onToggleExpand}>
        <ChevronRightIcon
          css={consoleEventIconStyle}
          style={{ transform: expanded ? "rotate(90deg)" : "none" }}
        />
        <pre css={consoleEventContentStyle}>{highlighted}</pre>
      </div>
    );
  }
);

type IConsoleEventsPanelProps = {
  events: LoreEvent[] | undefined;
  showDebugEvents: boolean;
};

export const ConsoleEventsPanel = ({
  events,
  showDebugEvents,
}: IConsoleEventsPanelProps) => {
  const { t } = useTranslation();
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const filteredEvents = useMemo(() => {
    if (!events || events.length === 0) return [];
    return events.filter((e) =>
      showDebugEvents
        ? !!e
        : e.tag !== LoreEventTag.LOG || e.data?.level !== LoreLogLevel.DEBUG
    );
  }, [events, showDebugEvents]);

  const onToggleExpand = useCallback((idx: number) => {
    setExpandedIndex((prev) => (prev === idx ? null : idx));
  }, []);

  if (!filteredEvents.length) {
    return (
      <div css={consoleEventsEmptyPanelStyle}>
        <Text variant="uiMD">{t("console.events.empty")}</Text>
      </div>
    );
  }

  return (
    <VList css={listStyle} itemSize={EVENTS_LIST_ROW_SIZE}>
      {filteredEvents.map((event, idx) => (
        <ConsoleEventRow
          key={idx}
          event={event}
          expanded={expandedIndex === idx}
          onToggleExpand={() => onToggleExpand(idx)}
        />
      ))}
    </VList>
  );
};
