// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  CheckIcon,
  ChevronDownIcon,
  IconButton,
  Menu,
  MenuItem,
  MenuSection,
  PlusIcon,
  Tab,
  Tabs,
  themeVars,
} from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { matchActiveView } from "./matchActiveView";

import type { CssProps } from "@renderer/theme/styles";
import type { ReactNode } from "react";

export interface ITabView {
  label: string;
  path: string;
  description?: string;
}

interface ITabData {
  label: string;
  path: string | null;
  icon?: ReactNode;
  remoteServerName?: string;
  // 2+ views renders an inline switcher.
  views?: ITabView[];
}

const tabsRowStyle: CssProps = {
  position: "relative",
  display: "flex",
  alignItems: "center",
  width: "fit-content",
};

const tabsWrapperStyle: CssProps = {
  flexWrap: "wrap",
  boxSizing: "border-box",
  rowGap: spacing(2),
};

const addButtonStyle: CssProps = {
  marginLeft: spacing(6),
};

const draggingTabStyle: CssProps = { opacity: 0.5 };

const dropIndicatorStyle: CssProps = {
  position: "absolute",
  top: spacing(1),
  bottom: spacing(1),
  width: "2px",
  backgroundColor: themeVars.color.foreground.accent,
  pointerEvents: "none",
};

export const remoteServerTabAttribute = "data-remote-server-name";

// Switcher lives inside the Tab's label so EDS's animated underline (measured
// on the Tab element) spans it — no separate underline strip.
const labelWithSwitcherStyle: CssProps = {
  display: "inline-flex",
  alignItems: "center",
};

// Tab's 40px line-height would otherwise baseline-align the chevron.
const switcherWrapperStyle: CssProps = {
  display: "inline-flex",
  alignItems: "center",
};

const switcherTriggerStyle: CssProps = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  marginLeft: spacing(1),
  padding: spacing(0.5),
  borderRadius: spacing(1),
  cursor: "pointer",
  "&:hover": {
    backgroundColor: themeVars.color.background.fill.subtle.hover,
  },
};

// Chevron dropdown switching a tab's views; the row matching the URL is
// checked. Rendered inline inside the owning Tab's label.
const ViewSwitcher = memo(function ViewSwitcher({
  views,
  currentPath,
  onSelect,
}: {
  views: ITabView[];
  currentPath: string;
  onSelect: (path: string) => void;
}) {
  const activeViewPath = matchActiveView(
    currentPath,
    views.map((v) => v.path)
  );
  // Capture phase (Pressable stops the click bubbling): cancels the enclosing
  // Tab <a>'s navigation without blocking the trigger from opening the menu.
  const preventTabNavigation = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);
  return (
    <span css={switcherWrapperStyle} onClickCapture={preventTabNavigation}>
      <Menu
        trigger={
          <span
            role="button"
            tabIndex={0}
            aria-label="view-switcher"
            css={switcherTriggerStyle}
          >
            <ChevronDownIcon size={12} />
          </span>
        }
      >
        <MenuSection>
          {views.map((view) => (
            <MenuItem
              key={view.path}
              description={view.description}
              onAction={() => onSelect(view.path)}
              endAdornment={
                view.path === activeViewPath ? (
                  <CheckIcon data-testid="view-checkmark" />
                ) : undefined
              }
            >
              {view.label}
            </MenuItem>
          ))}
        </MenuSection>
      </Menu>
    </span>
  );
});

interface INavigationTabItemProps {
  label: string;
  // Must be a visible prop so Tabs reads it via React.Children.map.
  // Without it Tabs falls back to integer indexes and the active indicator never fires.
  value: string;
  icon?: ReactNode;
  isDragging: boolean;
  draggable: boolean;
  remoteServerName?: string;
  views?: ITabView[];
  currentPath: string;
  onViewSelect: (path: string) => void;
  onDragStart: (path: string, e: React.DragEvent) => void;
  onDragEnd: (path: string) => void;
}

const NavigationTabItem = memo(
  forwardRef<HTMLAnchorElement, INavigationTabItemProps>(
    function NavigationTabItem(
      {
        label,
        value,
        icon,
        isDragging,
        draggable,
        remoteServerName,
        views,
        currentPath,
        onViewSelect,
        onDragStart,
        onDragEnd,
        ...tabInternals
      },
      ref
    ) {
      const handleDragStart = useCallback(
        (e: React.DragEvent) => onDragStart(value, e),
        [onDragStart, value]
      );
      const handleDragEnd = useCallback(
        () => onDragEnd(value),
        [onDragEnd, value]
      );

      const tabLabel =
        views && views.length >= 2 ? (
          <span css={labelWithSwitcherStyle}>
            {label}
            <ViewSwitcher
              views={views}
              currentPath={currentPath}
              onSelect={onViewSelect}
            />
          </span>
        ) : (
          label
        );

      return (
        <Tab
          // Tabs injects _selected/_size via cloneElement — forward so Tab renders the active underline.
          {...tabInternals}
          ref={ref as never}
          as={Link}
          to={value}
          label={tabLabel}
          value={value}
          icon={icon}
          css={isDragging && draggingTabStyle}
          draggable={draggable}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          {...(remoteServerName
            ? { [remoteServerTabAttribute]: remoteServerName }
            : {})}
        />
      );
    }
  )
);

export interface INavigationTabsProps {
  tabsData: Array<ITabData>;
  currentPath: string;
  onAdd?: () => void;
  onReorder?: (from: number, to: number) => void;
}

export const NavigationTabs = ({
  tabsData,
  currentPath,
  onAdd,
  onReorder,
}: INavigationTabsProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // EDS `Tabs value` must be a tab's own path, so the matcher's hit (which may
  // be on a child route or a non-default view) maps back to its owning tab.
  const activePath = useMemo(() => {
    for (const tab of tabsData) {
      if (tab.path === null) continue;
      const candidates = tab.views?.length
        ? tab.views.map((v) => v.path)
        : [tab.path];
      if (matchActiveView(currentPath, candidates)) return tab.path;
    }
    return currentPath;
  }, [tabsData, currentPath]);

  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [indicatorX, setIndicatorX] = useState<number | null>(null);

  const draggingPathRef = useRef<string | null>(null);
  const dragOverPathRef = useRef<string | null>(null);
  const dragOverEndRef = useRef(false);
  draggingPathRef.current = draggingPath;

  useEffect(() => {
    if (!draggingPath) return;
    const onDragOver = (e: DragEvent) => {
      if (dragOverEndRef.current) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (dragOverEndRef.current) e.preventDefault();
    };
    document.addEventListener("dragover", onDragOver);
    document.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("drop", onDrop);
    };
  }, [draggingPath]);

  const clearDragState = useCallback(() => {
    setDraggingPath(null);
    dragOverPathRef.current = null;
    dragOverEndRef.current = false;
    setIndicatorX(null);
  }, []);

  const handleDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (!draggingPathRef.current) return;
      const x = e.clientX;
      const containerLeft = e.currentTarget.getBoundingClientRect().left;
      // Query tab elements via aria role to avoid passing ref to Tab (React 19
      // deprecates element.ref access which EDS Tabs uses internally).
      const tabEls =
        e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
      let lastRight = 0;
      for (let i = 0; i < tabEls.length; i++) {
        const { left, right } = tabEls[i].getBoundingClientRect();
        lastRight = right;
        if (x >= left && x <= right) {
          const path = tabsData[i]?.path ?? null;
          if (path && path !== dragOverPathRef.current) {
            dragOverPathRef.current = path;
            dragOverEndRef.current = false;
            setIndicatorX(left - containerLeft - 4);
          }
          return;
        }
      }
      if (tabEls.length > 0 && x > lastRight && !dragOverEndRef.current) {
        dragOverPathRef.current = null;
        dragOverEndRef.current = true;
        setIndicatorX(lastRight - containerLeft + 4);
      }
    },
    [tabsData]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const fromPath = draggingPathRef.current;
      const toPath = dragOverPathRef.current;
      const isEnd = dragOverEndRef.current;
      // Clear refs synchronously so onDragEnd (which fires after) doesn't re-run the reorder
      dragOverEndRef.current = false;
      dragOverPathRef.current = null;
      if (onReorder && fromPath) {
        const from = tabsData.findIndex((tab) => tab.path === fromPath);
        if (isEnd) {
          const to = tabsData.length - 1;
          if (from !== -1 && from !== to) onReorder(from, to);
        } else if (toPath && fromPath !== toPath) {
          const to = tabsData.findIndex((tab) => tab.path === toPath);
          if (from !== -1 && to !== -1) onReorder(from, to);
        }
      }
      clearDragState();
    },
    [onReorder, tabsData, clearDragState]
  );

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      dragOverPathRef.current = null;
      const { right } = e.currentTarget.getBoundingClientRect();
      if (e.clientX < right) {
        dragOverEndRef.current = false;
        setIndicatorX(null);
      }
    }
  }, []);

  const handleTabDragStart = useCallback((path: string, e: React.DragEvent) => {
    setDraggingPath(path);
    e.dataTransfer.setData("text/plain", path);
  }, []);

  const handleViewSelect = useCallback(
    (path: string) => navigate(path),
    [navigate]
  );

  const handleTabDragEnd = useCallback(
    (path: string) => {
      if (dragOverEndRef.current && onReorder) {
        const from = tabsData.findIndex((tab) => tab.path === path);
        const to = tabsData.length - 1;
        if (from !== -1 && from !== to) onReorder(from, to);
      }
      clearDragState();
    },
    [onReorder, tabsData, clearDragState]
  );

  return (
    <div
      css={tabsRowStyle}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onDragLeave={handleDragLeave}
    >
      <Tabs size="md" css={tabsWrapperStyle} value={activePath}>
        {tabsData.map(
          ({ label, path, icon, remoteServerName, views }: ITabData) =>
            path ? (
              <NavigationTabItem
                key={path}
                label={label}
                value={path}
                icon={icon}
                isDragging={draggingPath === path}
                draggable={!!onReorder}
                remoteServerName={remoteServerName}
                views={views}
                currentPath={currentPath}
                onViewSelect={handleViewSelect}
                onDragStart={handleTabDragStart}
                onDragEnd={handleTabDragEnd}
              />
            ) : null
        )}
      </Tabs>
      {indicatorX !== null && (
        <div css={dropIndicatorStyle} style={{ left: indicatorX }} />
      )}
      {onAdd && (
        <IconButton
          icon={<PlusIcon />}
          variant="ghost"
          aria-label={t("repositories.button.newRemote")}
          onClick={onAdd}
          css={tabsData.length > 0 ? addButtonStyle : undefined}
        />
      )}
    </div>
  );
};
