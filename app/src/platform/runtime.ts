import type { OpenDocumentResult, PlatformAdapter, PlatformKind } from '../contracts/platform';

type TauriWindow = Window & { __TAURI_INTERNALS__?: unknown };

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in (window as TauriWindow);
}

function platformKind(): PlatformKind {
  if (isTauriRuntime()) {
    const userAgent = navigator.userAgent.toLowerCase();
    if (userAgent.includes('android')) return 'android';
    if (userAgent.includes('iphone') || userAgent.includes('ipad')) return 'ios';
    if (userAgent.includes('macintosh')) return 'macos';
    if (userAgent.includes('windows')) return 'windows';
    return 'linux';
  }
  return 'web';
}

async function openInBrowser(): Promise<OpenDocumentResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.md,.pdf,.docx, text/plain, text/markdown, application/pdf, application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      resolve({ name: file.name, mimeType: file.type || 'application/octet-stream', bytes: new Uint8Array(await file.arrayBuffer()) });
    }, { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function saveInBrowser(name: string, text: string): Promise<void> {
  const blobUrl = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = name;
  link.click();
  URL.revokeObjectURL(blobUrl);
}

export async function createPlatformAdapter(): Promise<PlatformAdapter> {
  if (isTauriRuntime()) {
    // Keep Tauri code out of browser startup and the static browser dependency path.
    const { invoke } = await import('@tauri-apps/api/core');
    return {
      runtime: 'tauri',
      platform: platformKind(),
      async openDocument() {
        return invoke<OpenDocumentResult | null>('open_document');
      },
      async saveTextFile(name, text) {
        await invoke('save_text_file', { name, text });
      },
      async shareText(title, text) {
        return invoke<boolean>('share_text', { title, text });
      },
    };
  }

  return {
    runtime: 'browser',
    platform: 'web',
    openDocument: openInBrowser,
    saveTextFile: saveInBrowser,
    async shareText(title, text) {
      if (!navigator.share) return false;
      await navigator.share({ title, text });
      return true;
    },
  };
}
