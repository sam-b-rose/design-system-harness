export default {
  agent: {
    command: "claude",
    args: [
      "-p",
      "{prompt}",
      "--output-format",
      "json",
      "--permission-mode",
      "acceptEdits",
      "--allowedTools",
      "Bash(pnpm *)",
      "--setting-sources",
      "project",
      "--strict-mcp-config",
      "--disable-slash-commands",
    ],
    instructionFileCopies: ["CLAUDE.md"],
  },
};
