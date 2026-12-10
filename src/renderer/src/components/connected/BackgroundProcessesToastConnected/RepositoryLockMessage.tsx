// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { commandNameWithOrigin } from "@renderer/utils/inFlightCommandNames";
import { memo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { ElapsedLabel } from "./ElapsedLabel";

import type { InFlightCommand } from "@shared/inFlightCommands";

// The banner element lives in the alert slice, outside any one render tree, so
// it reads the store through callbacks rather than a Provider.
export const RepositoryLockMessage = memo(function RepositoryLockMessage({
  since,
  getCommandId,
  subscribe,
  getInFlight,
}: {
  since: number;
  // The banner outlives the command it first showed for; this follows the
  // oldest one still waiting.
  getCommandId: () => string | undefined;
  subscribe: (listener: () => void) => () => void;
  getInFlight: () => InFlightCommand[];
}) {
  const { t } = useTranslation();
  const inFlight = useSyncExternalStore(subscribe, getInFlight);
  const oldestHolder = inFlight.find(
    (command) => command.commandId === getCommandId()
  )?.lockHolders?.[0];
  if (!oldestHolder) {
    return (
      <ElapsedLabel since={since} messageKey="repositoryLock.banner.waiting" />
    );
  }
  return (
    <ElapsedLabel
      since={since}
      messageKey="repositoryLock.banner.waitingOwn"
      params={{
        operation: commandNameWithOrigin(
          t,
          oldestHolder.command,
          oldestHolder.trigger
        ),
      }}
    />
  );
});
