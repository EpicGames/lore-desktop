// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Grants "open" to one caller at a time; a losing request is declined via
// onDeclined immediately, instead of sitting stuck true until the owner
// frees up (which would otherwise pop it open unannounced later).

import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  claimRepositoryViewModal,
  releaseRepositoryViewModal,
} from "@renderer/state/slices/repositoryViewModalSlice";
import { useEffect, useId, useLayoutEffect } from "react";

export const useSingleRepositoryViewModalInstance = (
  requestedIsOpen: boolean,
  onDeclined: () => void
): boolean => {
  const dispatch = useAppDispatch();
  const instanceId = useId();
  const ownerId = useAppSelector((state) => state.repositoryViewModal.ownerId);
  const isOwner = ownerId === instanceId;

  // Layout, not passive: claims before paint, so two requesters mounted
  // in the same commit can't both render open — whichever claims first wins.
  useLayoutEffect(() => {
    if (requestedIsOpen) {
      dispatch(claimRepositoryViewModal(instanceId));
    } else {
      dispatch(releaseRepositoryViewModal(instanceId));
    }
  }, [requestedIsOpen, instanceId, dispatch]);

  // Also releases on unmount, in case requestedIsOpen never went false first.
  useLayoutEffect(() => {
    return () => {
      dispatch(releaseRepositoryViewModal(instanceId));
    };
  }, [dispatch, instanceId]);

  useEffect(() => {
    if (requestedIsOpen && ownerId !== null && !isOwner) {
      onDeclined();
    }
  }, [requestedIsOpen, ownerId, isOwner, onDeclined]);

  // Strictly isOwner: an optimistic grant while ownerId is null would let
  // two same-commit requesters both open before either claim lands.
  return requestedIsOpen && isOwner;
};
