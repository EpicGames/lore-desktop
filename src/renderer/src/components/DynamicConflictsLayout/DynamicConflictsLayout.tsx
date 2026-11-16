// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  CheckIcon,
  EllipsisHorizontalIcon,
  highDensityThemeClass,
  EDSProvider,
  Menu,
  MenuSection,
  MenuItem,
  Tag,
  themeVars,
} from "@epicgames/eds-react";
import { FilePathBreadcrumbsConnected } from "@renderer/components/connected/FilePathBreadcrumbsConnected";
import { MarkAsResolvedConnected } from "@renderer/components/connected/MarkAsResolvedConnected";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

const containerStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  width: "100%",
  overflow: "hidden",
};

const headerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  paddingBottom: spacing(2),
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
  gap: spacing(2),
  flexShrink: 0,
};

const fullHeightPanelStyle: CssProps = {
  flex: 1,
};

// Wraps the panels so they can be dimmed independently of the header/banner.
const contentWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  overflow: "hidden",
};

const contentDisabledStyle: CssProps = {
  opacity: 0.5,
  pointerEvents: "none",
};

const contentStyle: CssProps = {
  display: "grid",
  gridTemplateRows: "1fr auto 1fr",
  flex: 1,
  overflow: "hidden",
  minHeight: 0,
};

const topRowSingleStyle: CssProps = {
  display: "grid",
  gridTemplateColumns: "1fr",
  flex: 1,
  overflow: "hidden",
  minHeight: 0,
  minWidth: 0,
};

const topRowStyle: CssProps = {
  display: "grid",
  gridTemplateColumns: "1fr auto 1fr",
  flex: 1,
  overflow: "hidden",
  minHeight: 0,
  minWidth: 0,
};

const topRowThreeColumnsStyle: CssProps = {
  display: "grid",
  gridTemplateColumns: "1fr auto 1fr auto 1fr",
  flex: 1,
  overflow: "hidden",
  minHeight: 0,
  minWidth: 0,
};

const panelStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  minWidth: 0,
  minHeight: 0,
  padding: spacing(1, 0),
};

const resizeHandleVerticalStyle: CssProps = {
  width: spacing(0.5),
  cursor: "col-resize",
  touchAction: "none",
  userSelect: "none",
  "&:hover": {
    backgroundColor: themeVars.color.transparent.light["035"],
  },
};

const resizeHandleHorizontalStyle: CssProps = {
  height: spacing(0.5),
  cursor: "row-resize",
  touchAction: "none",
  userSelect: "none",
  "&:hover": {
    backgroundColor: themeVars.color.transparent.light["035"],
  },
};

const headerActionsStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
};

const conflictTagStyle: CssProps = {
  marginRight: "auto",
};

const checkIconPlaceholderStyle: CssProps = {
  width: 16,
  height: 16,
  flexShrink: 0,
};

const MIN_SIZE_PERCENT = 20;
const MAX_SIZE_PERCENT = 80;

export type PanelId = "current" | "incoming" | "base" | "result";

const PANEL_LABEL_KEYS: Record<PanelId, string> = {
  current: "current",
  incoming: "incoming",
  base: "base",
  result: "result",
};

export interface IDynamicConflictsLayoutProps {
  current: ReactNode;
  incoming: ReactNode;
  base?: ReactNode;
  result?: ReactNode;
  conflictCount?: number;
  fullscreenPanel?: PanelId | null;
  // Rendered below the header, above the panels (the resolution banner).
  banner?: ReactNode;
  // Dims the panels and blocks interaction without affecting the header/banner.
  contentDisabled?: boolean;
}

export const DynamicConflictsLayout = ({
  current,
  incoming,
  base,
  result,
  conflictCount,
  fullscreenPanel,
  banner,
  contentDisabled = false,
}: IDynamicConflictsLayoutProps) => {
  const { t } = useTranslation();
  const [visiblePanels, setVisiblePanels] = useState<Record<PanelId, boolean>>({
    current: true,
    incoming: true,
    base: true,
    result: true,
  });
  const contentRef = useRef<HTMLDivElement>(null);
  const topRowRef = useRef<HTMLDivElement>(null);
  const verticalHandleLeftRef = useRef<HTMLDivElement>(null);
  const verticalHandleRightRef = useRef<HTMLDivElement>(null);
  const horizontalHandleRef = useRef<HTMLDivElement>(null);
  // Which vertical handle is being dragged (0 = none, 1 = left, 2 = right)
  const activeHandleIndex = useRef(0);
  const draggingVerticalRef = useRef(false);
  const draggingHorizontalRef = useRef(false);
  // Stored fixed widths for first and last panels in the top row
  const fixedColumnWidths = useRef<{ first?: number; last?: number }>({});
  const topPanelCountRef = useRef(0);
  const sizeMinMax = useRef<{
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
  }>({
    minWidth: 0,
    maxWidth: 0,
    minHeight: 0,
    maxHeight: 0,
  });

  // Which top-row panels are visible
  const showCurrent = visiblePanels.current;
  const showBase = visiblePanels.base && !!base;
  const showIncoming = visiblePanels.incoming;

  const topPanelCount =
    (showCurrent ? 1 : 0) + (showBase ? 1 : 0) + (showIncoming ? 1 : 0);

  useLayoutEffect(() => {
    topPanelCountRef.current = topPanelCount;
  }, [topPanelCount]);

  // Handles only between adjacent visible panels
  const handleAfterCurrent = showCurrent && (showBase || showIncoming);
  const handleAfterBase = showBase && showIncoming;

  const topRowCss =
    topPanelCount === 3
      ? topRowThreeColumnsStyle
      : topPanelCount === 2
        ? topRowStyle
        : topRowSingleStyle;

  useEffect(() => {
    function onPointerMove(e: PointerEvent) {
      if (draggingVerticalRef.current && topRowRef.current) {
        const rowRect = topRowRef.current.getBoundingClientRect();
        const rowWidth = rowRect.width;
        const relativeX = e.clientX - rowRect.left;

        if (activeHandleIndex.current === 1) {
          const clamped = Math.min(
            Math.max(sizeMinMax.current.minWidth, relativeX),
            sizeMinMax.current.maxWidth
          );
          fixedColumnWidths.current.first = clamped;
        } else if (activeHandleIndex.current === 2) {
          const rightWidth = rowWidth - relativeX;
          const clamped = Math.min(
            Math.max(sizeMinMax.current.minWidth, rightWidth),
            sizeMinMax.current.maxWidth
          );
          fixedColumnWidths.current.last = clamped;
        }

        const { first, last } = fixedColumnWidths.current;
        if (topPanelCountRef.current === 2) {
          topRowRef.current.style.gridTemplateColumns = first
            ? `${first}px auto 1fr`
            : `1fr auto ${last}px`;
        } else if (topPanelCountRef.current === 3) {
          const col1 = first ? `${first}px` : "1fr";
          const col5 = last ? `${last}px` : "1fr";
          topRowRef.current.style.gridTemplateColumns = `${col1} auto 1fr auto ${col5}`;
        }
      }

      if (draggingHorizontalRef.current && contentRef.current) {
        const contentRect = contentRef.current.getBoundingClientRect();
        const relativeY = e.clientY - contentRect.top;
        const clampedHeight = Math.min(
          Math.max(sizeMinMax.current.minHeight, relativeY),
          sizeMinMax.current.maxHeight
        );
        contentRef.current.style.gridTemplateRows = `${clampedHeight}px auto 1fr`;
      }
    }

    function onPointerUp(e: PointerEvent) {
      if (draggingVerticalRef.current) {
        const ref =
          activeHandleIndex.current === 1
            ? verticalHandleLeftRef
            : verticalHandleRightRef;
        ref.current?.releasePointerCapture(e.pointerId);
        draggingVerticalRef.current = false;
        activeHandleIndex.current = 0;
      }
      if (draggingHorizontalRef.current) {
        draggingHorizontalRef.current = false;
        horizontalHandleRef.current?.releasePointerCapture(e.pointerId);
      }
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  const computeVerticalMinMax = useCallback((panelCount: number) => {
    if (!topRowRef.current) return;
    const rowWidth = topRowRef.current.getBoundingClientRect().width;
    if (panelCount === 2) {
      sizeMinMax.current.minWidth = Math.ceil(
        rowWidth * (MIN_SIZE_PERCENT / 100)
      );
      sizeMinMax.current.maxWidth = Math.ceil(
        rowWidth * (MAX_SIZE_PERCENT / 100)
      );
    } else {
      // Each panel should be at least 25%, leaving room for the others
      const minPanelWidth = Math.ceil(rowWidth * 0.25);
      sizeMinMax.current.minWidth = minPanelWidth;
      // Max for this handle = total width minus the other fixed panel's current width
      // minus the minimum for the middle panel, so the middle never disappears.
      const otherFixed =
        activeHandleIndex.current === 1
          ? (fixedColumnWidths.current.last ?? minPanelWidth)
          : (fixedColumnWidths.current.first ?? minPanelWidth);
      sizeMinMax.current.maxWidth = Math.max(
        minPanelWidth,
        rowWidth - otherFixed - minPanelWidth
      );
    }
  }, []);

  const onHandleLeftPointerDown = useCallback(
    (e: React.PointerEvent) => {
      draggingVerticalRef.current = true;
      activeHandleIndex.current = 1;
      verticalHandleLeftRef.current?.setPointerCapture(e.pointerId);
      computeVerticalMinMax(topPanelCount);
    },
    [topPanelCount, computeVerticalMinMax]
  );

  const onHandleRightPointerDown = useCallback(
    (e: React.PointerEvent) => {
      draggingVerticalRef.current = true;
      activeHandleIndex.current = 2;
      verticalHandleRightRef.current?.setPointerCapture(e.pointerId);
      computeVerticalMinMax(topPanelCount);
    },
    [topPanelCount, computeVerticalMinMax]
  );

  const onHorizontalPointerDown = useCallback((e: React.PointerEvent) => {
    draggingHorizontalRef.current = true;
    horizontalHandleRef.current?.setPointerCapture(e.pointerId);

    if (contentRef.current) {
      const contentRect = contentRef.current.getBoundingClientRect();
      const contentHeight = contentRect.height;
      sizeMinMax.current.minHeight = Math.ceil(
        contentHeight * (MIN_SIZE_PERCENT / 100)
      );
      sizeMinMax.current.maxHeight = Math.ceil(
        contentHeight * (MAX_SIZE_PERCENT / 100)
      );
    }
  }, []);

  const togglePanel = useCallback((id: PanelId) => {
    setVisiblePanels((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next.current && !next.incoming && !next.base && !next.result) {
        return prev;
      }
      return next;
    });
  }, []);

  // Reset inline grid columns when top-row panel count changes,
  // because the resize drag handler sets them via DOM style.
  useEffect(() => {
    if (topRowRef.current) {
      topRowRef.current.style.gridTemplateColumns = "";
    }
    fixedColumnWidths.current = {};
  }, [topPanelCount]);

  const sideBySideRow = useMemo(
    () => (
      <div ref={topRowRef} css={topRowCss}>
        {showCurrent && <div css={panelStyle}>{current}</div>}

        {handleAfterCurrent && (
          <div
            ref={verticalHandleLeftRef}
            css={resizeHandleVerticalStyle}
            onPointerDown={onHandleLeftPointerDown}
          />
        )}

        {showBase && <div css={panelStyle}>{base}</div>}

        {handleAfterBase && (
          <div
            ref={verticalHandleRightRef}
            css={resizeHandleVerticalStyle}
            onPointerDown={onHandleRightPointerDown}
          />
        )}

        {showIncoming && <div css={panelStyle}>{incoming}</div>}
      </div>
    ),
    [
      topRowCss,
      showCurrent,
      showBase,
      showIncoming,
      handleAfterCurrent,
      handleAfterBase,
      current,
      incoming,
      base,
      onHandleLeftPointerDown,
      onHandleRightPointerDown,
    ]
  );

  const menuPanelIds = useMemo(() => {
    const ids: PanelId[] = ["current", "incoming"];
    if (base) ids.push("base");
    if (result) ids.push("result");
    return ids;
  }, [base, result]);

  const fullscreenContent = fullscreenPanel
    ? { current, incoming, base, result }[fullscreenPanel]
    : null;

  if (!result) {
    return (
      <div css={containerStyle}>
        <div css={headerStyle}>
          <FilePathBreadcrumbsConnected />
          <EDSProvider themeClass={highDensityThemeClass}>
            <MarkAsResolvedConnected />
          </EDSProvider>
        </div>
        {banner}
        <div
          css={[contentWrapperStyle, contentDisabled && contentDisabledStyle]}
        >
          {fullscreenContent ? (
            <div css={[panelStyle, fullHeightPanelStyle]}>
              {fullscreenContent}
            </div>
          ) : (
            sideBySideRow
          )}
        </div>
      </div>
    );
  }

  return (
    <div css={containerStyle}>
      <div css={headerStyle}>
        <FilePathBreadcrumbsConnected />
        {!!conflictCount && (
          <Tag
            color="red"
            emphasis="high"
            size="sm"
            label={t("conflicts.tag", { count: conflictCount })}
            css={conflictTagStyle}
          />
        )}
        <div css={headerActionsStyle}>
          <EDSProvider themeClass={highDensityThemeClass}>
            <MarkAsResolvedConnected />
            <Menu
              trigger={
                <Button
                  variant="outline"
                  size="md"
                  icon={<EllipsisHorizontalIcon size={16} />}
                  iconPosition="end"
                >
                  {t("filesTree.files.conflictingTextFile.toggleView")}
                </Button>
              }
            >
              <MenuSection>
                {menuPanelIds.map((id) => (
                  <MenuItem
                    key={id}
                    icon={
                      visiblePanels[id] ? (
                        <CheckIcon size={16} />
                      ) : (
                        <div css={checkIconPlaceholderStyle} />
                      )
                    }
                    onAction={() => togglePanel(id)}
                  >
                    {t(PANEL_LABEL_KEYS[id])}
                  </MenuItem>
                ))}
              </MenuSection>
            </Menu>
          </EDSProvider>
        </div>
      </div>

      {banner}
      <div css={[contentWrapperStyle, contentDisabled && contentDisabledStyle]}>
        {fullscreenContent ? (
          <div css={[panelStyle, fullHeightPanelStyle]}>
            {fullscreenContent}
          </div>
        ) : visiblePanels.result && topPanelCount > 0 ? (
          <div css={contentStyle} ref={contentRef}>
            {sideBySideRow}

            <div
              ref={horizontalHandleRef}
              css={resizeHandleHorizontalStyle}
              onPointerDown={onHorizontalPointerDown}
            />

            <div css={panelStyle}>{result}</div>
          </div>
        ) : visiblePanels.result ? (
          <div css={[panelStyle, fullHeightPanelStyle]}>{result}</div>
        ) : (
          sideBySideRow
        )}
      </div>
    </div>
  );
};
