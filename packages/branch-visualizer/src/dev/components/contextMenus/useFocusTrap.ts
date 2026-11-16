// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useEffect } from "react";

import type { RefObject } from "react";

const MENU_ITEM_SELECTOR = '[role="menuitem"]:not([disabled])';

export const useFocusTrap = <T extends HTMLElement>(
  containerRef: RefObject<T | null>
) => {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const container = containerRef.current;
      if (!container) return;
      const items = container.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR);
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const isInside = active instanceof Node && container.contains(active);

      if (!isInside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [containerRef]);
};
