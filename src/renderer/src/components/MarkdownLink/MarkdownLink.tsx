// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import type { ExtraProps } from "react-markdown";

// Scroll container for in-page anchor jumps.
export const MARKDOWN_ROOT_ATTR = "data-markdown-root";

// A native #fragment jump would overwrite the hash router's route and blank the
// view, so scroll to the heading ourselves. http(s) links fall through to the
// main-process handler; other schemes/relative links are suppressed.
export const MarkdownLink = ({
  node: _node,
  href,
  children,
  ...rest
}: ComponentPropsWithoutRef<"a"> & ExtraProps) => {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (href === undefined) return;

    if (href.startsWith("#")) {
      event.preventDefault();
      const root = event.currentTarget.closest(`[${MARKDOWN_ROOT_ATTR}]`);
      try {
        const id = decodeURIComponent(href.slice(1));
        root?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView();
      } catch {
        // Malformed fragment — nothing to scroll to.
      }
      return;
    }

    if (!/^https?:\/\//i.test(href)) {
      event.preventDefault();
    }
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};
