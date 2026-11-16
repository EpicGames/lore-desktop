// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { keyframes } from "@emotion/react";
import {
  ArrowsRotateRightIcon,
  Button,
  Tag,
  Text,
  Tooltip,
} from "@epicgames/eds-react";
import { loreRepositoryList } from "@renderer/state/actions/loreRepositoryList";
import { useAppDispatch } from "@renderer/state/hooks";
import { cacheRepositories } from "@renderer/state/slices/serversSlice";
import {
  alignedItemsWithSpacingStyle,
  pageTitleStyle,
  type CssProps,
} from "@renderer/theme/styles";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

const spinningStyle: CssProps = {
  "& svg": { animation: `${spin} 1s linear infinite` },
};

interface Props {
  pageTitle: string;
  repoCount: number;
  serverUrl: string | undefined;
}

export function RepositoriesRemoteHeaderConnected({
  pageTitle,
  repoCount,
  serverUrl,
}: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    if (!serverUrl) return;
    setIsRefreshing(true);
    try {
      const result = await dispatch(loreRepositoryList({ serverUrl })).unwrap();
      dispatch(cacheRepositories({ serverUrl, repos: result }));
    } catch {
      // errors are non-fatal for manual refresh
    } finally {
      setIsRefreshing(false);
    }
  }, [dispatch, serverUrl]);

  return (
    <div css={alignedItemsWithSpacingStyle}>
      <Text variant="headingMD" css={pageTitleStyle}>
        {pageTitle}
      </Text>
      {!!repoCount && <Tag label={String(repoCount)} />}
      <Tooltip label={t("repositories.reloadButtonTooltip")}>
        <Button
          aria-label={t("repositories.reloadButtonTooltip")}
          variant="ghost"
          size="md"
          css={isRefreshing ? spinningStyle : undefined}
          icon={<ArrowsRotateRightIcon />}
          disabled={isRefreshing}
          onClick={handleRefresh}
        />
      </Tooltip>
    </div>
  );
}
