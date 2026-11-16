// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useContext, useMemo } from "react";

import {
  PluginPageActivationContext,
  type PluginPageActivation,
} from "./_internal";

// Outside a host that tracks activation, always active: this gate must never
// be what stops a surface from loading.
const ALWAYS_ACTIVE: PluginPageActivation = {
  isActive: () => true,
  subscribe: () => () => {},
};

// Whether this surface is the page the user is on. Keep-alive pages stay
// mounted after navigating away, so their effects and retry loops must stand
// down without unmounting. Read it in an effect: it is deliberately not
// reactive, so observing it costs no re-render.
export function usePageActivation(): PluginPageActivation {
  const activation = useContext(PluginPageActivationContext);
  return useMemo(() => activation ?? ALWAYS_ACTIVE, [activation]);
}
