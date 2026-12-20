import { spawn } from 'node:child_process';
import path from 'node:path';

const messages = {
  en: {
    PORT_INVALID: 'Set FLOWSLATE_PORT to a whole number between 0 and 65535.',
    PORT_BUSY: 'That port is already in use. Check whether another FlowSlate window is running.',
    CONFIG_INVALID:
      "Couldn't read .local/settings.json. Move this file aside and run setup again. Don't delete your backups or edited JSON.",
    START_FAILED: "Couldn't start FlowSlate. Extract the entire ZIP into a new writable folder.",
    BROWSER_FAILED:
      "Couldn't open your browser automatically. Open the local URL shown above manually.",
  },
};
export function reportStartup(code: keyof (typeof messages)['en']) {
  console.error(`[${code}] ${messages.en[code]}`);
}
export function openBrowser(url: string) {
  if (process.platform !== 'win32' || process.env.FLOWSLATE_OPEN_BROWSER !== '1') return;
  const child = spawn(
    path.join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe',
    ),
    ['-NoLogo', '-NoProfile', '-Command', 'Start-Process -FilePath $env:FLOWSLATE_BROWSER_URL'],
    {
      env: { ...process.env, FLOWSLATE_BROWSER_URL: url },
      windowsHide: true,
      shell: false,
      stdio: 'ignore',
    },
  );
  child.once('error', () => reportStartup('BROWSER_FAILED'));
  child.once('exit', (code) => {
    if (code !== 0) reportStartup('BROWSER_FAILED');
  });
}
