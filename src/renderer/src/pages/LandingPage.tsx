// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LandingActionsConnected } from "@renderer/components/connected/LandingActionsConnected";
import { CenteredContentLayout } from "@renderer/layouts/CenteredContentLayout";
import { type CssProps } from "@renderer/theme/styles";

const layoutStyle: CssProps = {
  height: "100%",
  alignItems: "center",
  justifyContent: "center",
};

export const LandingPage = () => {
  return (
    <CenteredContentLayout rootCss={layoutStyle}>
      <LandingActionsConnected />
    </CenteredContentLayout>
  );
};
