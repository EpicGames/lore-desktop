// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

import {
  MENU_BOUNDARY_MARGIN,
  resolveMenuPlacement,
} from "../../utils/resolveMenuPlacement";

import type { MenuState } from "../../types/contextMenu";
import type { IMenuPlacement, IRect } from "../../utils/resolveMenuPlacement";

export interface IContextMenuProps {
  menuState: MenuState;
  onClose: () => void;
  menuBoundingElement?: HTMLElement;
  menuRef: React.RefObject<HTMLDivElement | null>;
}

const menuWrapperCss = {
  overflowY: "auto" as const,
  overflowX: "auto" as const,
  zIndex: 9999,
};

const unconstrainedMeasureStyle = {
  position: "fixed" as const,
  left: 0,
  top: 0,
  visibility: "hidden" as const,
};

export const ContextMenu = ({
  menuState,
  onClose,
  menuBoundingElement,
  menuRef,
}: IContextMenuProps) => {
  const [placement, setPlacement] = useState<IMenuPlacement | null>(null);

  useLayoutEffect(() => {
    if (!menuRef.current) return;
    const boundary: IRect = menuBoundingElement
      ? menuBoundingElement.getBoundingClientRect()
      : {
          left: 0,
          top: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        };
    const { width, height } = menuRef.current.getBoundingClientRect();
    setPlacement(
      resolveMenuPlacement({
        anchor: { x: menuState.clientX, y: menuState.clientY },
        anchorRect: menuState.anchorRect,
        menu: { width, height },
        boundary,
        margin: MENU_BOUNDARY_MARGIN,
      })
    );
  }, [
    menuState.clientX,
    menuState.clientY,
    menuState.anchorRect,
    menuBoundingElement,
    menuRef,
  ]);

  const menuWrapperDynamicStyle = placement
    ? {
        position: "fixed" as const,
        left: `${placement.left}px`,
        top: `${placement.top}px`,
        ...(placement.maxWidth === null
          ? {}
          : { maxWidth: `${placement.maxWidth}px` }),
        ...(placement.maxHeight === null
          ? {}
          : { maxHeight: `${placement.maxHeight}px` }),
        visibility: "visible" as const,
      }
    : unconstrainedMeasureStyle;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    const menuElement = menuRef.current;

    document.addEventListener("mousedown", handleClickOutside);

    if (menuElement) {
      menuElement.addEventListener("contextmenu", handleContextMenu);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      if (menuElement) {
        menuElement.removeEventListener("contextmenu", handleContextMenu);
      }
    };
  }, [onClose, menuRef]);

  return createPortal(
    <div ref={menuRef} css={menuWrapperCss} style={menuWrapperDynamicStyle}>
      {menuState.content}
    </div>,
    document.body
  );
};
