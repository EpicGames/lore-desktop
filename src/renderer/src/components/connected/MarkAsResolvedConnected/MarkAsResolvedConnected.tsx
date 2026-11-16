// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, CheckIcon } from "@epicgames/eds-react";
import { markFileAsResolved } from "@renderer/state/actions/markFileAsResolved";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { conflictResolutionSelector } from "@renderer/state/selectors/conflictResolutionSelector";
import { lastLoadedRepositorySelectedFileStatusSelector } from "@renderer/state/selectors/lastLoadedRepositorySelectedFileStatusSelector";
import { lastLoadedRepositoryIdSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { ConflictResolutionSide } from "@shared/conflicts";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

export const MarkAsResolvedConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const fileStatus = useAppSelector(
    lastLoadedRepositorySelectedFileStatusSelector
  );

  const storedResolution = useAppSelector((state) =>
    conflictResolutionSelector(
      state,
      repositoryId ?? "",
      fileStatus?.path ?? ""
    )
  );

  const isResolved = storedResolution !== ConflictResolutionSide.INDETERMINATE;
  const [isValidating, setIsValidating] = useState(false);

  const onPress = useCallback(async () => {
    if (!repositoryId || !fileStatus?.path) return;

    setIsValidating(true);
    try {
      await dispatch(
        markFileAsResolved({
          repositoryId,
          filePath: fileStatus.path,
        })
      ).unwrap();
    } catch {
      // Thunk rejected unexpectedly — no extra handling needed
    } finally {
      setIsValidating(false);
    }
  }, [dispatch, repositoryId, fileStatus?.path]);

  return (
    <Button
      variant="outline"
      size="md"
      icon={<CheckIcon size={16} />}
      onClick={onPress}
      disabled={isResolved || isValidating}
    >
      {t("filesTree.files.conflictingTextFile.markAsResolved")}
    </Button>
  );
};
