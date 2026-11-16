// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type BreakpointKey = "xs" | "sm" | "md" | "lg" | "xl";

type Breakpoints = Record<BreakpointKey, string>;
export type BreakpointsValuesObject = Record<BreakpointKey, number>;

export const breakpointValues: BreakpointsValuesObject = {
  xs: 520,
  sm: 768,
  md: 1024,
  lg: 1280,
  xl: 1640,
};

export const getBreakpoints = (
  valuesObject: Partial<BreakpointsValuesObject>
): Partial<Breakpoints> => {
  const breakpoints: Partial<Breakpoints> = {};
  Object.entries(valuesObject).forEach(([key, value]) => {
    breakpoints[key as BreakpointKey] = `@media (min-width: ${value}px)`;
  });
  return breakpoints;
};

// Viewport media-query at-rules, e.g. "@media (min-width: 1024px)".
export const breakpoints = getBreakpoints(breakpointValues) as Breakpoints;

// Bare conditions (no prefix) so they compose with @media or @container.
export const belowBreakpoint = (bp: number): string =>
  `(max-width: ${bp - 1}px)`;

export const aboveBreakpoint = (bp: number): string => `(min-width: ${bp}px)`;

// Container queries: react to the nearest container-type ancestor's width
// (the panel), not the viewport.
export const belowContainer = (name: string, bp: number): string =>
  `@container ${name} ${belowBreakpoint(bp)}`;

export const aboveContainer = (name: string, bp: number): string =>
  `@container ${name} ${aboveBreakpoint(bp)}`;
