// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Global } from "@emotion/react";
import { themeVars } from "@epicgames/eds-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { fitMenuToViewport, type MenuAnchor } from "./fitMenuToViewport";

import type { CssProps } from "@renderer/theme/styles";
import type React from "react";

export type { MenuAnchor };

const defaultSelectedStyles: CssProps = {
  ['[data-context-selected="true"]']: {
    div: {
      backgroundColor: themeVars.color.neutral[400],
      borderRadius: themeVars.size.borderRadius[4],
    },
  },
};

type MenuState =
  | { visible: false }
  | {
      visible: true;
      // Unplaced menus render at 0,0 so they measure at their natural size;
      // a right-edge position would shrink-wrap the fixed element.
      placed: boolean;
      x: number;
      y: number;
      anchor: MenuAnchor;
      attributeValue: string;
      target: HTMLElement;
    };

const cursorAnchor = (event: MouseEvent): MenuAnchor => ({
  top: event.clientY,
  bottom: event.clientY,
  left: event.clientX,
  right: event.clientX,
});

// The console is a native view over the window's bottom strip, so no z-index
// lifts the menu above it; #root ends where the console begins.
const visibleViewport = () => ({
  width: window.innerWidth,
  height:
    document.getElementById("root")?.getBoundingClientRect().bottom ??
    window.innerHeight,
});

const containerStyle: React.CSSProperties = { display: "contents" };

type IAttributeContextMenuProps = {
  // Attribute used to identify elements that should have the context menu
  attributeName: string;
  // Box the menu opens against; defaults to the cursor. Must be referentially
  // stable, it re-subscribes the document listeners.
  getAnchor?: (event: MouseEvent, target: HTMLElement) => MenuAnchor;
  // Attribute applied to the element showing the context menu
  selectedAttributeName?: string;
  // Styles applied to the selected element
  selectedStyles?: CssProps;
  children: (props: {
    x: number;
    y: number;
    attributeValue: string;
    target: HTMLElement;
    hide: () => void;
  }) => React.ReactNode;
};

export const AttributeContextMenu = ({
  attributeName,
  getAnchor = cursorAnchor,
  selectedAttributeName = "data-context-selected",
  selectedStyles = defaultSelectedStyles,
  children,
}: IAttributeContextMenuProps) => {
  const [menuState, setMenuState] = useState<MenuState>({ visible: false });
  const containerRef = useRef<HTMLDivElement>(null);

  const hide = useCallback(() => {
    setMenuState((prev) => {
      if (prev.visible) {
        prev.target.removeAttribute(selectedAttributeName);
      }
      return { visible: false };
    });
  }, [selectedAttributeName]);

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      const rawTarget = event.target as HTMLElement | null;
      const target = rawTarget?.closest<HTMLElement>(`[${attributeName}]`);

      // Listener is document-wide; only suppress the native menu on our own
      // targets so text inputs elsewhere keep copy/paste.
      if (!target) {
        return;
      }
      event.preventDefault();

      const attributeValue = target.getAttribute(attributeName) ?? "";

      // Clear previous selection
      const selectedElements = Array.from(
        document.querySelectorAll<HTMLElement>(`[${selectedAttributeName}]`)
      );
      selectedElements.forEach((el) =>
        el.removeAttribute(selectedAttributeName)
      );

      // Mark this element as selected
      target.setAttribute(selectedAttributeName, "true");

      setMenuState({
        visible: true,
        placed: false,
        x: 0,
        y: 0,
        anchor: getAnchor(event, target),
        attributeValue,
        target,
      });
    };

    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("click", hide);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);

    return () => {
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("click", hide);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, [attributeName, getAnchor, selectedAttributeName, hide]);

  // Layout effect so the measured placement is committed before first paint.
  useLayoutEffect(() => {
    if (!menuState.visible || menuState.placed) {
      return;
    }
    const menu = containerRef.current?.firstElementChild;
    const { width, height } = menu?.getBoundingClientRect() ?? {
      width: 0,
      height: 0,
    };
    const { x, y } = fitMenuToViewport(
      menuState.anchor,
      { width, height },
      visibleViewport()
    );
    setMenuState((prev) =>
      prev === menuState ? { ...prev, placed: true, x, y } : prev
    );
  }, [menuState]);

  return (
    <>
      <Global styles={selectedStyles} />
      {menuState.visible &&
        createPortal(
          <div ref={containerRef} style={containerStyle}>
            {children({
              x: menuState.x,
              y: menuState.y,
              attributeValue: menuState.attributeValue,
              target: menuState.target,
              hide,
            })}
          </div>,
          document.querySelector("#context-menu-root")!
        )}
    </>
  );
};
