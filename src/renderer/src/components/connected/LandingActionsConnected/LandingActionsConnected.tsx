// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ProgressIndicator, Text, themeVars } from "@epicgames/eds-react";
import { CloneRepositoryModalConnected } from "@renderer/components/connected/CloneRepositoryModalConnected";
import { CreateRepositoryFormConnected } from "@renderer/components/connected/CreateRepositoryFormConnected";
import { LandingActions } from "@renderer/components/LandingActions";
import {
  loreLoadRepository,
  openRepositoryOperation,
} from "@renderer/state/actions/loreLoadRepository";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { selectHasRemoteServers } from "@renderer/state/selectors/remoteServersSelector";
import { spacing } from "@renderer/theme/spacing";
import { centeredBoxStyle, type CssProps } from "@renderer/theme/styles";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { runtimeSettings } from "@renderer/utils/runtimeSettings";
import { use, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

const subtitleStyle: CssProps = {
  textAlign: "center",
  color: themeVars.color.foreground.disabled.default,
  marginTop: spacing(1),
};

const contentBoxStyle: CssProps = {
  height: "100%",
};

export function LandingActionsConnected() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { token } = use(runtimeSettings);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCloneOpen, setIsCloneOpen] = useState(false);
  const onCreateNew = useCallback(() => setIsCreateOpen(true), []);
  const handleClone = useCallback(() => setIsCloneOpen(true), []);
  const handleCloseClone = useCallback(() => setIsCloneOpen(false), []);

  const hasRemotes = useAppSelector(selectHasRemoteServers);

  const repositoryLoadError = useAppSelector(
    (state) => state.repositories.repositoryLoadError
  );
  const lastUsedLocation = useAppSelector(
    (state) => state.global.lastUsedRepositoryLocation
  );

  const handleAddExisting = useCallback(async () => {
    // Open the picker at the same default as create/clone.
    const defaultPath =
      lastUsedLocation || (await window.api.getDefaultRepositoryLocation());
    const result = await window.api.openDirectory(
      "existing-repository",
      defaultPath
    );
    if (result.canceled || !result.path) return;

    setIsLoading(true);
    try {
      await dispatch(
        loreLoadRepository({
          path: result.path,
          authToken: token,
          forceCheckAuth: true,
          activate: false,
          operation: openRepositoryOperation("user", false),
        })
      ).unwrap();
    } catch (error) {
      // Per-repository ordering means this can now lose to a newer load of
      // the same path — nothing failed, so don't log it as an error.
      if (!isCancellation(error)) {
        console.error("Error loading repository:", error);
      }
    } finally {
      setIsLoading(false);
    }
  }, [dispatch, token, lastUsedLocation]);

  if (isLoading) {
    return (
      <div css={[centeredBoxStyle, contentBoxStyle]}>
        <ProgressIndicator label={t("repository.loading")} />
      </div>
    );
  }

  return (
    <>
      <Text variant="headingMD">{t("landing.title")}</Text>
      <Text variant="paragraphSM" css={subtitleStyle}>
        {t("landing.subtitle")}
      </Text>
      <LandingActions
        onClone={hasRemotes ? handleClone : undefined}
        cloneTooltip={hasRemotes ? undefined : t("clone.noRemoteHint")}
        onAddExisting={handleAddExisting}
        onCreateNew={onCreateNew}
        errorText={
          repositoryLoadError ? t("landing.error.selectLoreProject") : null
        }
      />
      <CloneRepositoryModalConnected
        isOpen={isCloneOpen}
        onClose={handleCloseClone}
      />
      {isCreateOpen ? (
        <CreateRepositoryFormConnected onClose={() => setIsCreateOpen(false)} />
      ) : null}
    </>
  );
}
