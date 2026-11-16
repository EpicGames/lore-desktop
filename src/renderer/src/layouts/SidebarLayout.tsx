// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text, themeVars } from "@epicgames/eds-react";
import { OverridableSlot } from "@renderer/components/plugins/OverridableSlot";
import { centeredBoxStyle, resizeHandleStyle } from "@renderer/theme/styles";
import { initialSettings } from "@renderer/utils/appSettings";
import {
  Suspense,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";
import type { PropsWithChildren, ReactNode } from "react";

export interface ISidebarLayoutProps {
  sidebar: React.ReactNode;
  contentHeader?: ReactNode;
}

const sidebarStyle: CssProps = {
  width: "20%",
  borderRight: `1px solid ${themeVars.color.border.subtle}`,
  height: "100%",
  display: "flex",
  flexDirection: "column",
};

const contentWrapperStyle: CssProps = {
  position: "relative",
  height: "100%",
  flexShrink: 1,
  flexGrow: 0,
};

// Flex column: optional header at natural height + scroll region beneath.
// Column itself does not scroll — only contentScrollStyle does.
const contentStyle: CssProps = {
  width: "80%",
  flexGrow: 1,
  display: "flex",
  flexDirection: "column",
  minHeight: 0,
  overflow: "hidden",
  contain: "strict",
};

// Scroll region for page content. Bounds children's height: 100% so they
// size correctly with or without a contentHeader.
const contentScrollStyle: CssProps = {
  flex: 1,
  minHeight: 0,
  overflow: "auto",
  willChange: "scroll-position",
};

export const SidebarLayout = ({
  children,
  sidebar,
  contentHeader,
}: PropsWithChildren<ISidebarLayoutProps>) => {
  const { t } = useTranslation();
  const handleRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const sidebarMinMax = useRef<{ min: number; max: number }>({
    min: 0,
    max: 0,
  });
  const [dragging, setDragging] = useState(false);
  const appSettings = use(initialSettings);

  useLayoutEffect(() => {
    if (sidebarRef.current && appSettings.fileBrowserSidebarWidth) {
      sidebarRef.current.style = `width: ${appSettings.fileBrowserSidebarWidth}px`;
    }
  }, [appSettings.fileBrowserSidebarWidth]);

  useEffect(() => {
    function onPointerMove(e: PointerEvent) {
      if (!dragging) return;
      if (sidebarRef.current && sidebarMinMax.current) {
        const sidebarWidth = Math.min(
          Math.max(sidebarMinMax.current.min, e.clientX),
          sidebarMinMax.current.max
        );
        sidebarRef.current.style = `width: ${sidebarWidth}px`;
      }
    }
    async function onPointerUp(e: PointerEvent) {
      if (!dragging) return;
      setDragging(false);
      handleRef.current?.releasePointerCapture(e.pointerId);

      if (sidebarRef.current) {
        const currentSettings = await window.api.loadAppSettings();
        await window.api.saveAppSettings({
          ...currentSettings,
          fileBrowserSidebarWidth:
            sidebarRef.current.getBoundingClientRect().width,
        });
      }
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [dragging]);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    setDragging(true);
    handleRef.current?.setPointerCapture(e.pointerId);

    // Use the current window size to determine min/max sidebar sizes
    const windowWidth = window.innerWidth;
    sidebarMinMax.current = {
      min: Math.ceil(windowWidth * 0.15),
      max: Math.ceil(windowWidth * 0.4),
    };
  }, []);

  return (
    <>
      <div ref={sidebarRef} css={sidebarStyle}>
        {sidebar}
      </div>
      <div css={contentWrapperStyle}>
        <div
          ref={handleRef}
          css={resizeHandleStyle}
          onPointerDown={onPointerDown}
        />
      </div>
      <div css={contentStyle} data-testid="sidebar-layout-content">
        {/* content.header slot — children is the host default */}
        <OverridableSlot tag="content.header">{contentHeader}</OverridableSlot>
        <div css={contentScrollStyle}>
          <Suspense
            fallback={
              <div css={centeredBoxStyle}>
                <Text variant="uiMD">{t("sidebar.loading")}</Text>
              </div>
            }
          >
            {children}
          </Suspense>
        </div>
      </div>
    </>
  );
};
