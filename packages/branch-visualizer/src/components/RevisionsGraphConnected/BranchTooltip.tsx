// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Tooltip } from "@epicgames/eds-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { getAnchorBox } from "./getAnchorBox";

import type { TooltipContent, TooltipData } from "./getAnchorBox";

export interface IBranchTooltipProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  menuOpen?: boolean;
}

const TOOLTIP_SELECTOR =
  "[data-tooltip], [data-branch-name], [data-branch-names]";

const tooltipCss = {
  maxWidth: "unset",
  pointerEvents: "none" as const,
};

const getTooltipElement = (target: Element) =>
  target.closest<Element>(TOOLTIP_SELECTOR);

const getTooltipContent = (element: Element): TooltipContent | null => {
  const namesJson = element.getAttribute("data-branch-names");
  if (namesJson) {
    const parsed = JSON.parse(namesJson) as string[];
    if (Array.isArray(parsed)) {
      return parsed;
    }
  }
  return (
    element.getAttribute("data-tooltip") ||
    element.getAttribute("data-branch-name")
  );
};

export const BranchTooltip = ({ svgRef, menuOpen }: IBranchTooltipProps) => {
  const [tooltipData, setTooltipData] = useState<TooltipData | null>(null);

  useEffect(() => {
    if (menuOpen) {
      setTooltipData(null);
    }
  }, [menuOpen]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const handleMouseEvent = (e: MouseEvent) => {
      const target = e.target as Element;
      const tooltipElement = getTooltipElement(target);

      if (!tooltipElement) {
        if (e.type === "mouseout") {
          setTooltipData(null);
        }
        return;
      }

      if (e.type === "mouseout") {
        setTooltipData(null);
        return;
      }

      const content = getTooltipContent(tooltipElement);
      if (!content) return;

      const isPathElement = tooltipElement.tagName.toLowerCase() === "path";

      if (isPathElement) {
        setTooltipData({
          content,
          type: "position",
          position: { x: e.clientX, y: e.clientY },
        });
      } else if (e.type === "mouseover") {
        const domRect = tooltipElement.getBoundingClientRect();
        setTooltipData({
          content,
          type: "rect",
          rect: {
            left: domRect.left,
            top: domRect.top,
            width: domRect.width,
            bottom: domRect.bottom,
          },
        });
      }
    };

    svg.addEventListener("mouseover", handleMouseEvent);
    svg.addEventListener("mousemove", handleMouseEvent);
    svg.addEventListener("mouseout", handleMouseEvent);

    return () => {
      svg.removeEventListener("mouseover", handleMouseEvent);
      svg.removeEventListener("mousemove", handleMouseEvent);
      svg.removeEventListener("mouseout", handleMouseEvent);
    };
  }, [svgRef]);

  const anchorBox = useMemo(
    () => (tooltipData ? getAnchorBox(tooltipData) : null),
    [tooltipData]
  );

  if (!tooltipData || !anchorBox) {
    return null;
  }

  return createPortal(
    <div
      css={{
        position: "fixed",
        left: anchorBox.left,
        top: anchorBox.top,
        width: anchorBox.width,
        height: anchorBox.height,
        pointerEvents: "none",
        zIndex: 9999,
      }}
    >
      <Tooltip
        label={
          Array.isArray(tooltipData.content) ? (
            <div>
              {tooltipData.content.map((line, i) => (
                <div key={i}>
                  {line}
                  {i < tooltipData.content.length - 1 ? "," : ""}
                </div>
              ))}
            </div>
          ) : (
            tooltipData.content
          )
        }
        side="top"
        open
        css={tooltipCss}
        {...{ updatePositionStrategy: "always" }}
      >
        <div css={{ width: "100%", height: "100%" }} />
      </Tooltip>
    </div>,
    document.body
  );
};
