export const CHAT_PRESETS = [
  { id: 'copilot', label: 'Microsoft 365 Copilot Chat', url: 'https://m365.cloud.microsoft/chat' },
  { id: 'copilot-web', label: 'Copilot (web)', url: 'https://copilot.microsoft.com/' },
  { id: 'chatgpt', label: 'ChatGPT', url: 'https://chatgpt.com/' },
  { id: 'claude', label: 'Claude', url: 'https://claude.ai/' },
  { id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com/app' },
  { id: 'perplexity', label: 'Perplexity', url: 'https://www.perplexity.ai/' },
] as const;
export function customChatUrl(value: string): string | null {
  try {
    const url = new URL(value.includes('://') ? value.trim() : `https://${value.trim()}`);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.'))
      return null;
    return url.href;
  } catch {
    return null;
  }
}
