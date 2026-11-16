// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "../config/i18n";

export const unresolvedUserName = (): string =>
  `[${i18n.t("graph.unknownUser")}]`;
