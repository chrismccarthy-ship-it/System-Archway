"use client";
import "@openuidev/react-ui/styles/index.css";

import { ArchwayMark } from "@/components/archway-mark";
import { ARCHWAY_MARK, STARTERS } from "@/lib/starters";
import { darkTheme, lightTheme } from "@/lib/theme";
import { library, ThemeProvider } from "@openuidev/intelligent-ui-library";
import {
  AgentInterface,
  fetchLLM,
  useThemeModePreference,
  vercelAIAdapter,
  vercelAIMessageFormat,
} from "@openuidev/react-ui";

const llm = fetchLLM({
  url: "/api/chat",
  streamAdapter: vercelAIAdapter(),
  messageFormat: vercelAIMessageFormat,
});

export default function Home() {
  // Follows the system theme until the footer toggle is first used, then
  // remembers the choice.
  const { setPreference, mode } = useThemeModePreference();

  return (
    // .archway carries the mode for src/app/theme.css (the glass and the glow behind it).
    <div className="archway" data-mode={mode}>
      <ThemeProvider mode={mode} lightTheme={lightTheme} darkTheme={darkTheme}>
        <AgentInterface
          llm={llm}
          componentLibrary={library}
          logoUrl={ARCHWAY_MARK}
          theme={{ mode, lightTheme, darkTheme }}
          starters={STARTERS}
        >
          <AgentInterface.SidebarHeader
            agentName={
              // Same wrapper class the starter's wordmark used, so the name hides when the sidebar is collapsed.
              <div className="openui-agent-sidebar-header__agent-name">Archway Assistant</div>
            }
          />
          <AgentInterface.SidebarFooter>
            <AgentInterface.ThemeModeToggle mode={mode} onModeChange={setPreference} />
          </AgentInterface.SidebarFooter>
          <AgentInterface.ThreadHeader />
          <AgentInterface.Welcome
            image={<ArchwayMark size={52} />}
            title="Describe a system. Archway grades it."
            starterVariant="card"
          />
        </AgentInterface>
      </ThemeProvider>
    </div>
  );
}
