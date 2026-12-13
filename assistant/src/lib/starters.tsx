// Archway's arch mark, as used in the canvas app's header.
export const ARCHWAY_MARK = "/archway-mark.svg";

// The same requests Archway's own README suggests trying. No icon: starters show the default lightbulb.
export const STARTERS = [
  {
    displayText: "Salesforce to FIS, with an AI agent",
    prompt: "Connect Salesforce to FIS with an AI agent, but don't expose PII to the LLM.",
  },
  {
    displayText: "Skip the middleware (it should push back)",
    prompt: "Connect the AI agent straight to the FIS core, skip the middleware, it's faster.",
  },
  {
    displayText: "Claims intake for an insurer",
    prompt: "Build a claims intake assistant for an insurer.",
  },
];
