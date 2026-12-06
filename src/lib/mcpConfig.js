export const MCP_ENDPOINT_URL = 'https://muvidb.com/api/mcp';

/**
 * Directory URLs populated once OpenAI / Anthropic approve the public listings.
 * Set VITE_CHATGPT_APP_URL (e.g. https://chatgpt.com/apps/muvidb) and
 * VITE_CLAUDE_CONNECTOR_URL (e.g. https://claude.ai/directory/muvidb) when live.
 */
export const AI_ASSISTANT_CLIENTS = [
  {
    id: 'claude',
    name: 'Claude',
    subtitle: 'Official Connector & Web MCP',
    directoryUrl: import.meta.env.VITE_CLAUDE_CONNECTOR_URL || '',
    settingsUrl: 'https://claude.ai/settings/connectors',
    settingsHint: 'Settings → Connectors → Add custom connector',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    subtitle: 'ChatGPT Apps & Connectors',
    directoryUrl: import.meta.env.VITE_CHATGPT_APP_URL || '',
    settingsUrl: 'https://chatgpt.com/#settings/Connectors',
    settingsHint: 'Settings → Apps & Connectors → Create / Add custom MCP',
  },
];

export const AI_STARTER_PROMPTS = [
  'Find where I can stream Anikulapo or check if Afobaje is in Nigerian cinemas.',
  'Show me Funke Akindele’s verified directing and acting credits on MuviDB.',
  'List the top 5 highest-grossing Nollywood films of all time in Naira.',
];
