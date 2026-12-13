// Colour, type and corner tokens for both modes. The UI kit turns each key into a CSS variable
// (textNeutralPrimary -> --openui-text-neutral-primary) that its components read.
//
// The direction: near-black and near-white surfaces, hairline borders, strong text contrast,
// small corners. The frosted glass itself is CSS and lives in src/app/theme.css.
import type { Theme } from "@openuidev/intelligent-ui-library";

const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';

const shared: Theme = {
  fontBody: FONT,
  fontHeading: FONT,
  fontLabel: FONT,
  fontNumbers: FONT,
  intelligentFont: FONT,
  // Small corners throughout: the main panel, then cards, then controls.
  radius3xl: "12px",
  intelligentRadiusXl: "10px",
  intelligentRadiusLg: "8px",
  intelligentRadiusMd: "6px",
  intelligentRadiusSm: "4px",
  // A teal deep enough to carry white text (about 5:1), from Archway's arch mark.
  interactiveAccentDefault: "#0a7f6d",
  interactiveAccentHover: "#0c8f7b",
  interactiveAccentPressed: "#086c5d",
};

export const darkTheme: Theme = {
  ...shared,
  background: "#08090a",
  foreground: "#0c0d0f",
  popoverBackground: "#141518",
  sunk: "rgba(255, 255, 255, 0.04)",
  sunkDeep: "rgba(255, 255, 255, 0.07)",
  elevated: "rgba(255, 255, 255, 0.06)",
  highlightSubtle: "rgba(255, 255, 255, 0.035)",
  highlight: "rgba(255, 255, 255, 0.055)",
  highlightStrong: "rgba(255, 255, 255, 0.09)",
  invertedBackground: "#f7f8f8",
  textNeutralPrimary: "#f7f8f8",
  textNeutralSecondary: "#a3a9b1", // about 8:1 on the panel
  textNeutralTertiary: "#6b7078",
  textAccentPrimary: "#34d3b7",
  borderDefault: "rgba(255, 255, 255, 0.09)",
  borderInteractive: "rgba(255, 255, 255, 0.15)",
  borderInteractiveEmphasis: "rgba(255, 255, 255, 0.24)",
  borderAccent: "#34d3b7",
  chatUserResponseBg: "rgba(255, 255, 255, 0.07)",
  chatUserResponseText: "#f7f8f8",
};

export const lightTheme: Theme = {
  ...shared,
  background: "#f3f4f6",
  foreground: "#fcfcfd",
  popoverBackground: "#ffffff",
  sunk: "rgba(10, 12, 16, 0.035)",
  sunkDeep: "rgba(10, 12, 16, 0.065)",
  elevated: "rgba(10, 12, 16, 0.05)",
  highlightSubtle: "rgba(10, 12, 16, 0.03)",
  highlight: "rgba(10, 12, 16, 0.05)",
  highlightStrong: "rgba(10, 12, 16, 0.085)",
  invertedBackground: "#0b0c0e",
  textNeutralPrimary: "#0b0c0e",
  textNeutralSecondary: "#50565e", // about 7:1 on the panel
  textNeutralTertiary: "#8a9098",
  textAccentPrimary: "#0a7f6d",
  borderDefault: "rgba(10, 12, 16, 0.1)",
  borderInteractive: "rgba(10, 12, 16, 0.17)",
  borderInteractiveEmphasis: "rgba(10, 12, 16, 0.28)",
  borderAccent: "#0a7f6d",
  chatUserResponseBg: "rgba(10, 12, 16, 0.055)",
  chatUserResponseText: "#0b0c0e",
};
