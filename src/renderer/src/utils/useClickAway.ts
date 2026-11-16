// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useEffect, useLayoutEffect, useRef } from "react";

const isChildOfPortal = (element: Node | null): boolean => {
  if (!element) {
    return false;
  }

  const portals = document.querySelectorAll<HTMLElement>(
    "[data-floating-ui-portal]"
  );

  for (const portal of portals) {
    if (portal.contains(element)) {
      return true;
    }
  }

  return false;
};

export function useClickAway<T extends HTMLElement>(
  cb: (element: MouseEvent | TouchEvent) => void
) {
  const ref = useRef<T>(null);
  const refCb = useRef(cb);

  useLayoutEffect(() => {
    refCb.current = cb;
  }, [cb]);

  useEffect(() => {
    const handler = (e: MouseEvent | TouchEvent) => {
      const element = ref.current;
      if (e.target instanceof Node) {
        if (
          element &&
          !element.contains(e.target) &&
          !isChildOfPortal(e.target)
        ) {
          refCb.current(e);
        }
      }
    };

    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);

    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, []);

  return ref;
}
