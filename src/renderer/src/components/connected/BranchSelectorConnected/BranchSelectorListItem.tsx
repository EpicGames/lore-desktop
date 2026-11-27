// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text } from "@epicgames/eds-react";
import { memo, useMemo } from "react";

import type { CssProps } from "@renderer/theme/styles";
import type { ReactNode } from "react";

const labelStyle: CssProps = {
  paddingBlockStart: "var(--eds3-selection-paddingTop-child)",
};

const highlightMatches = (label: string, query: string): ReactNode => {
  if (!query) {
    return label;
  }
  const haystack = label.toLowerCase();
  const needle = query.toLowerCase();
  const parts: ReactNode[] = [];
  let start = 0;
  let match = haystack.indexOf(needle);
  while (match !== -1) {
    parts.push(label.slice(start, match));
    parts.push(
      <mark key={match}>{label.slice(match, match + needle.length)}</mark>
    );
    start = match + needle.length;
    match = haystack.indexOf(needle, start);
  }
  parts.push(label.slice(start));
  return parts;
};

interface IBranchSelectorListItemProps {
  label: string;
  highlight: string;
}

export const BranchSelectorListItem = memo(function BranchSelectorListItem({
  label,
  highlight,
}: IBranchSelectorListItemProps) {
  const content = useMemo(
    () => highlightMatches(label, highlight),
    [label, highlight]
  );

  return (
    <Text variant="uiMD" css={labelStyle}>
      {content}
    </Text>
  );
});
