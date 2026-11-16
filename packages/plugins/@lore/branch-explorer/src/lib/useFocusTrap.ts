// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useEffect, type RefObject } from "react";

// ContextMenuItem keeps the real attribute off so the tooltip still gets hover
// events, so aria-disabled is the only signal.
const MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])';

export function useFocusTrap<T extends HTMLElement>(
  containerRef: RefObject<T | null>
): void {
  useEffect(() => {
    const opener = document.activeElement;
    // Captured here, not in the cleanup: React detaches the ref before cleanup
    // runs, and contains() still answers correctly on a detached subtree.
    const mounted = containerRef.current;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Tab") return;
      const container = containerRef.current;
      if (!container) return;
      const items = container.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR);
      // A popover on an already-synced revision renders no actions; leave Tab
      // alone rather than trapping focus in a menu with nothing to focus.
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;

      if (!(active instanceof Node && container.contains(active))) {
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

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (!(opener instanceof HTMLElement) || !opener.isConnected) return;
      // Only reclaim focus that left with the menu; never yank it from wherever
      // the user clicked while it was open.
      const active = document.activeElement;
      const wentWithMenu =
        active === null ||
        active === document.body ||
        (mounted !== null && mounted.contains(active));
      if (wentWithMenu) opener.focus();
    };
  }, [containerRef]);
}
