// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Avatar as UcsAvatar, Text, themeVars } from "@epicgames/eds-react";
import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { getUserInitials } from "./userAvatarUtils";

import type { AvatarProps, TextProps } from "@epicgames/eds-react";
import type { CssProps } from "@renderer/theme/styles";
import type { TAvatarColors } from "@renderer/utils/avatarColors";
import type React from "react";

export interface IUserAvatarProps {
  userName?: string;
  avatarColor?: TAvatarColors;
  userPhotoUrl?: string;
  showHalo?: boolean;
  haloColor?: AvatarProps["color"];
  customBadge?: React.ReactNode;
  rootCss?: CssProps;
  avatarProps?: Omit<AvatarProps, "label">;
}

const avatarSizeLabelTextVariantMap: Record<string, TextProps["variant"]> = {
  sm: "uiSM",
  md: "uiMD",
  lg: "uiLG",
};

const avatarSizeStylesMap: Record<string, CssProps> = {
  sm: {
    width: "20px",
    height: "20px",
  },
  md: { width: "24px", height: "24px" },
  lg: { width: "32px", height: "32px" },
};

const rootContainerStyle: CssProps = {
  position: "relative",
  display: "flex",
};

const textInitialsStyle: CssProps = {
  color: themeVars.color.foreground.inverse,
  fontWeight: 500,
};

const initialsContainerBaseStyle: CssProps = {
  position: "absolute",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

function UserAvatarComponent({
  userName,
  avatarColor,
  userPhotoUrl: userImageUrl,
  showHalo,
  haloColor,
  customBadge,
  rootCss,
  avatarProps,
}: IUserAvatarProps) {
  const { t } = useTranslation();
  const updatedUserName = useMemo(() => {
    if (userName?.includes(" ")) {
      return userName;
    }
    return userName?.split(".").join(" ") ?? "?";
  }, [userName]);

  const userInitials = useMemo(() => {
    return getUserInitials(updatedUserName);
  }, [updatedUserName]);

  const haloStyle = useMemo((): CssProps | undefined => {
    if (showHalo && haloColor) {
      return {
        outline: `${haloColor} solid 2px`,
        outlineOffset: "2px",
        borderRadius: "50%",
      };
    }
    return undefined;
  }, [showHalo, haloColor]);

  return (
    <div css={[rootContainerStyle, rootCss]}>
      <UcsAvatar
        label=""
        color={avatarColor}
        image={userImageUrl}
        hideLabel
        css={haloStyle}
        icon={userName === t("unknown.user")}
        {...avatarProps}
      />
      {customBadge}
      {!userImageUrl && (
        <div
          css={[
            initialsContainerBaseStyle,
            avatarSizeStylesMap[avatarProps?.size ?? "sm"],
          ]}
        >
          <Text
            variant={avatarSizeLabelTextVariantMap[avatarProps?.size ?? "sm"]}
            css={textInitialsStyle}
          >
            {userName === t("unknown.user") ? "" : userInitials}
          </Text>
        </div>
      )}
    </div>
  );
}

export const UserAvatar = memo(UserAvatarComponent);
