// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { themeVars } from "@epicgames/eds-react";
import { zIndex, type CssProps } from "@renderer/theme/styles";
import { useClickAway } from "@renderer/utils/useClickAway";
import { throttle } from "radash";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type React from "react";

const wrapperStyle: CssProps = {
  position: "relative",
};

const triggerStyle: CssProps = {
  display: "flex",
};

const openContentStyle: CssProps = {
  position: "absolute",
  zIndex: zIndex.menuLevel,
  background: themeVars.color.material.elevated.high.strong,
  backdropFilter: themeVars.effect.material.blur[75],
  borderRadius: themeVars.size.borderRadius[8],
  padding: themeVars.size.dimension[16],
  boxShadow: themeVars.shadow.bottom.md,
};

export interface IPopoverProps {
  trigger?: React.ReactNode;
  side?: "right" | "down"; // Add more supported sides
  verticalOffset?: number;
  horizontalOffset?: number;
  wrapperCss?: CssProps;
  rootCss?: CssProps;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  rect?: DOMRect;
}

export const Popover = forwardRef<
  HTMLDivElement,
  React.PropsWithChildren<IPopoverProps>
>(
  (
    {
      trigger = null,
      children,
      side = "down",
      verticalOffset = 0,
      horizontalOffset = 0,
      wrapperCss = {},
      rootCss = {},
      open,
      onOpenChange = () => {},
      rect,
    },
    _ref
  ) => {
    const triggerRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const initialContentWidth = useRef(0);
    const initialContentX = useRef(0);
    const [triggerBoundingRect, setTriggerBoundingRect] =
      useState<DOMRect | null>(null);
    const [internalOpen, setInternalOpen] = useState(open);
    const isControlled = useMemo(() => open !== undefined, [open]);
    const currentOpen = useMemo(
      () => (isControlled ? open : internalOpen),
      [internalOpen, isControlled, open]
    );
    const wrapperRef = useClickAway<HTMLDivElement>(() => {
      if (currentOpen) {
        setInternalOpen(false);
        onOpenChange(false);
      }
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
    useImperativeHandle(_ref, () => wrapperRef.current as HTMLDivElement, [
      wrapperRef.current,
    ]);

    useLayoutEffect(() => {
      if (contentRef.current) {
        const currentRefRect = contentRef.current.getBoundingClientRect();
        initialContentWidth.current = currentRefRect.x + currentRefRect.width;
        initialContentX.current = currentRefRect.x;
      }
    }, [currentOpen]);

    const throttledSetTriggerBoundingRect = useMemo(
      () => throttle({ interval: 300 }, setTriggerBoundingRect),
      []
    );

    useLayoutEffect(() => {
      if (trigger && triggerRef.current) {
        throttledSetTriggerBoundingRect(
          triggerRef.current.getBoundingClientRect()
        );
      }
      if (!trigger && rect) {
        throttledSetTriggerBoundingRect(rect);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rect?.x, rect?.y, trigger, throttledSetTriggerBoundingRect]);

    const calculateHorizontalPosition = useCallback(() => {
      window.requestAnimationFrame(() => {
        // Use the prop rect if provided, meaning the trigger is managed elsewhere
        const triggerXPosition = rect
          ? rect.x
          : (triggerRef.current?.getBoundingClientRect().x ?? 0);

        if (contentRef.current && triggerXPosition) {
          // Here we calculate the delta between the current trigger position
          // And the content X position when it opened
          const triggerDelta = triggerXPosition - initialContentX.current;
          // Calculating the shift we need to do when resizing
          // Taking the trigger in account as its position moves on resize
          const delta =
            document.documentElement.clientWidth -
            initialContentWidth.current -
            triggerDelta;

          if (delta < 0) {
            // This ensures we don't overflow outside of the window to the left
            let leftMargin = initialContentX.current + delta + triggerDelta;
            leftMargin = leftMargin < 0 ? -leftMargin : 0;

            // Moves the content
            contentRef.current.style.transform = `translateX(${
              delta + leftMargin
            }px)`;
          } else {
            contentRef.current.style.transform = `translateX(0px)`;
          }
        }
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rect?.x]);

    const throttledCalculateHorizontalPosition = useMemo(
      () => throttle({ interval: 300 }, calculateHorizontalPosition),
      [calculateHorizontalPosition]
    );

    useEffect(() => {
      if (currentOpen) {
        window.addEventListener("resize", throttledCalculateHorizontalPosition);
      }

      return () => {
        window.removeEventListener(
          "resize",
          throttledCalculateHorizontalPosition
        );
      };
    }, [throttledCalculateHorizontalPosition, currentOpen]);

    // @ts-ignore - temporary, until we have an EDS Web Popover
    const alignCss = useMemo(() => {
      if (side === "down") {
        return {
          top: triggerBoundingRect
            ? triggerBoundingRect.height + verticalOffset
            : verticalOffset,
          left: horizontalOffset,
        };
      }
      if (side === "right") {
        return {
          top: verticalOffset,
          left: triggerBoundingRect
            ? triggerBoundingRect.width + horizontalOffset
            : horizontalOffset,
        };
      }
    }, [horizontalOffset, side, triggerBoundingRect, verticalOffset]);

    const onClick = useCallback(() => {
      setInternalOpen(!currentOpen);
      onOpenChange(!currentOpen);
    }, [onOpenChange, currentOpen]);

    useLayoutEffect(() => {
      if (currentOpen) {
        throttledCalculateHorizontalPosition();
      }
    }, [throttledCalculateHorizontalPosition, currentOpen]);

    return (
      <div ref={wrapperRef} css={[wrapperStyle, wrapperCss]}>
        {trigger && (
          <div ref={triggerRef} css={triggerStyle} onClick={onClick}>
            {trigger}
          </div>
        )}
        {currentOpen && (
          <div ref={contentRef} css={[openContentStyle, alignCss, rootCss]}>
            {children}
          </div>
        )}
      </div>
    );
  }
);
