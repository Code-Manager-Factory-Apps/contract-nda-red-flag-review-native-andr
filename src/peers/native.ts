import type { NativePeerPort, PeerInvitation, PeerMessage, PeerState, SelectedReview } from './types';

/** Tauri command adapter for a platform transport plugin supplied by the host. */
export class TauriNativePeerPort implements NativePeerPort {
  private currentState: PeerState = 'new';
  private listeners = new Set<(message: PeerMessage) => void>();
  get state(): PeerState { return this.currentState; }
  onMessage(listener: (message: PeerMessage) => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  available(): boolean { return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window; }
  private async call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (!this.available()) throw new Error('Native peer transport is only available in the Tauri app.');
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(command, args);
  }
  createOffer(): Promise<PeerInvitation> { return this.call('peer_create_offer'); }
  acceptOffer(offer: PeerInvitation): Promise<PeerInvitation> { return this.call('peer_accept_offer', { offer }); }
  acceptAnswer(answer: PeerInvitation): Promise<void> { return this.call('peer_accept_answer', { answer }); }
  verify(remoteFingerprint: string, displayedCode: string): Promise<boolean> { return this.call('peer_verify', { remoteFingerprint, displayedCode }); }
  sendSelectedReview(review: SelectedReview): Promise<string> { return this.call('peer_send_selected_review', { review }); }
  acknowledge(transferId: string): void { void this.call('peer_acknowledge', { transferId }); }
  close(): void { this.currentState = 'closed'; void this.call('peer_close'); }
}
