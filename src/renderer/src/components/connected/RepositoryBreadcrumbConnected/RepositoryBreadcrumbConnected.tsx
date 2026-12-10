// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  ChevronRightIcon,
  HouseFilledIcon,
  themeVars,
} from "@epicgames/eds-react";
import {
  loreLoadRepository,
  openRepositoryOperation,
} from "@renderer/state/actions/loreLoadRepository";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  repositoryNameSelector,
  repositoryOrgNameSelector,
  repositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import config from "@shared/config";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: themeVars.size.dimension[6],
};

const chevronStyle: CssProps = {
  color: themeVars.color.transparent.light["035"],
};

const breadcrumbButtonStyle: CssProps = {
  color: themeVars.color.foreground.secondary,
  minWidth: "auto",
  height: "auto",
  minHeight: "unset",
  padding: spacing(0),
  fontWeight: 400,
};

const homeIcon = <HouseFilledIcon size={14} />;

export const RepositoryBreadcrumbConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryName = useAppSelector(repositoryNameSelector);
  const orgName = useAppSelector(repositoryOrgNameSelector);
  const repositoryPath = useAppSelector(repositoryPathSelector);
  const handleHomeClick = useCallback(() => {
    dispatch(push(config.paths.frontend.repositoriesLocal));
  }, [dispatch]);

  const handleOrgClick = useCallback(() => {
    if (!orgName) return;
    dispatch(
      push(
        `${config.paths.frontend.repositoriesLocal}/${encodeURIComponent(orgName)}`
      )
    );
  }, [dispatch, orgName]);

  const handleRepoClick = useCallback(() => {
    if (!repositoryPath) return;
    dispatch(
      loreLoadRepository({
        path: repositoryPath,
        operation: openRepositoryOperation("user"),
      })
    );
  }, [dispatch, repositoryPath]);

  return (
    <div css={containerStyle}>
      <Button
        variant="ghost"
        size="sm"
        icon={homeIcon}
        css={breadcrumbButtonStyle}
        onClick={handleHomeClick}
      >
        {t("repository.breadcrumb.home")}
      </Button>
      {orgName && (
        <>
          <ChevronRightIcon size={12} css={chevronStyle} />
          <Button
            variant="ghost"
            size="sm"
            css={breadcrumbButtonStyle}
            onClick={handleOrgClick}
          >
            {orgName}
          </Button>
        </>
      )}
      <ChevronRightIcon size={12} css={chevronStyle} />
      <Button
        variant="ghost"
        size="sm"
        css={breadcrumbButtonStyle}
        onClick={handleRepoClick}
      >
        {repositoryName}
      </Button>
      <ChevronRightIcon size={12} css={chevronStyle} />
    </div>
  );
};
