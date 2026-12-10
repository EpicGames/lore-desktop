// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { memo, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const TICK_MS = 1000;

// Ticks locally so elapsed time never goes through the store.
function useElapsedSeconds(since: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.floor((now - since) / 1000));
}

// `label` is shown on its own until `minSeconds` have passed, and is passed to
// `messageKey` after that.
export const ElapsedLabel = memo(function ElapsedLabel({
  since,
  messageKey,
  loaded,
  label,
  params,
  minSeconds = 0,
}: {
  since: number;
  messageKey: string;
  loaded?: number;
  label?: string;
  params?: Record<string, string>;
  minSeconds?: number;
}) {
  const { t } = useTranslation();
  const seconds = useElapsedSeconds(since);
  if (seconds < minSeconds && label !== undefined) return <>{label}</>;
  return <>{t(messageKey, { ...params, seconds, loaded, label })}</>;
});
