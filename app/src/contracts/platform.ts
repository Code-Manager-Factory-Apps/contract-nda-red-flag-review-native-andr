export type RuntimeKind = 'browser' | 'tauri';
export type PlatformKind = 'web' | 'android' | 'ios' | 'macos' | 'windows' | 'linux';

export interface OpenDocumentResult {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

/** Platform capabilities are asynchronous so web and native adapters share one boundary. */
export interface PlatformAdapter {
  readonly runtime: RuntimeKind;
  readonly platform: PlatformKind;
  openDocument(): Promise<OpenDocumentResult | null>;
  saveTextFile(name: string, text: string): Promise<void>;
  shareText(title: string, text: string): Promise<boolean>;
}
