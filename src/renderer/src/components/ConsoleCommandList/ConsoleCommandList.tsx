// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  ChevronRightIcon,
  Counter,
  ProgressIndicator,
  SlashCircleIcon,
  Tag,
  Text,
  themeVars,
  Toggle,
  Tooltip,
} from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { VList } from "virtua";

import type { EventsLogState } from "../ConsoleContent";
import type { CssProps } from "@renderer/theme/styles";

const consoleCommandListWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  flexGrow: 0,
  flexShrink: 0,
  borderRight: `1px solid ${themeVars.color.border.strong.default}`,
  height: "100%",
  width: "25%",
};
const consoleCommandListHeaderStyle: CssProps = {
  flexGrow: 0,
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-start",
  padding: spacing(),
  borderBottom: `1px solid ${themeVars.color.border.strong.default}`,
  gap: spacing(),
};
const consoleCommandListItemStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  borderBottom: `1px solid ${themeVars.color.border.strong.default}`,
  padding: spacing(),
  gap: spacing(),
  cursor: "pointer",
  "&:hover": {
    background: themeVars.color.neutral[200],
  },
};

const listStyle: CssProps = {
  overflowY: "auto",
  flexGrow: 1,
};

// 28 is the size of a single line of a single command line
const COMMAND_LIST_ROW_SIZE = 28;

type ICommandListProps = {
  eventsLog: EventsLogState;
  selectedCommandId: string;
  onSelect: (id: string) => void;
  showDebugEvents: boolean;
  setShowDebugEvents: (val: boolean) => void;
  setClearEvents: () => void;
};

export const ConsoleCommandList = ({
  eventsLog,
  selectedCommandId,
  onSelect,
  showDebugEvents,
  setShowDebugEvents,
  setClearEvents,
}: ICommandListProps) => {
  const { t } = useTranslation();
  const commandIds = useMemo(() => {
    return Object.keys(eventsLog).sort((a, b) => b.localeCompare(a));
  }, [eventsLog]);

  return (
    <div css={consoleCommandListWrapperStyle}>
      <div css={consoleCommandListHeaderStyle}>
        <Tooltip label={t("console.header.clear-events")}>
          <Button
            icon={<SlashCircleIcon />}
            variant="solid"
            onClick={() => setClearEvents()}
          />
        </Tooltip>
        <Toggle
          label={t("console.header.show-debug")}
          size="sm"
          selected={showDebugEvents}
          onClick={() => setShowDebugEvents(!showDebugEvents)}
        />
      </div>
      <VList css={listStyle} itemSize={COMMAND_LIST_ROW_SIZE}>
        {commandIds.map((commandId) => (
          <div
            key={commandId}
            css={consoleCommandListItemStyle}
            onClick={() => onSelect(commandId)}
          >
            <Text variant="uiSM">{eventsLog[commandId].commandName}</Text>
            <Tag label={commandId.slice(commandId.length - 5)}></Tag>
            <Counter value={eventsLog[commandId].events.length} size="sm" />
            {eventsLog[commandId].inProgress ? (
              <ProgressIndicator
                variant="circular"
                aria-label={t("console.command.in-progress")}
              />
            ) : null}
            {commandId === selectedCommandId ? (
              <ChevronRightIcon size={12} />
            ) : null}
          </div>
        ))}
      </VList>
    </div>
  );
};
