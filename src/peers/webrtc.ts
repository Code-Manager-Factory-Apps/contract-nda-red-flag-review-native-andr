import { INVITATION_TTL_MS, validateInvitation } from './invitation';
import type { NativePeerPort, PeerInvitation, PeerMessage, PeerState, PeerTransport, ReviewTransfer, SelectedReview } from './types';

const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_BYTES = 6 * 1024 * 1024;
const DATA_CHANNEL_LABEL = 'contract-review-selected-transfer-v1';

/** No ICE servers are configured: this gathers LAN host candidates only. */
export class WebRtcPeerTransport implements PeerTransport {
  private connection: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private ownFingerprint = '';
  private remoteFingerprint = '';
  private verified = false;
  private currentState: PeerState = 'new';
  private listeners = new Set<(message: PeerMessage) => void>();
  private acknowledgementWaiters = new Map<string, (received: boolean) => void>();
  private pendingReceived = new Map<string, ReviewTransfer>();
  private sessionId = crypto.randomUUID();
  private offerSessionId = '';

  constructor() {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('WebRTC is unavailable in this webview; use its native peer transport.');
    this.connection = new RTCPeerConnection({ iceServers: [] });
    this.connection.onconnectionstatechange = () => {
      if (this.connection.connectionState === 'failed') this.currentState = 'failed';
      else if (this.connection.connectionState === 'closed') this.currentState = 'closed';
      else if (this.connection.connectionState === 'connected') this.currentState = this.verified ? 'verified' : 'connected';
    };
  }
  get state(): PeerState { return this.currentState; }

  async createOffer(): Promise<PeerInvitation> {
    this.assertFresh();
    this.currentState = 'connecting';
    this.channel = this.connection.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });
    this.bindChannel(this.channel);
    const offer = await this.connection.createOffer();
    await this.connection.setLocalDescription(offer);
    await this.waitForIce();
    const sdp = this.connection.localDescription?.sdp;
    if (!sdp) throw new Error('Could not create an offline offer.');
    this.ownFingerprint = await fingerprint(this.sessionId, sdp);
    this.offerSessionId = this.sessionId;
    return { version: 1, kind: 'offer', sessionId: this.sessionId, expiresAt: Date.now() + INVITATION_TTL_MS, fingerprint: this.ownFingerprint, sdp };
  }

  async acceptOffer(untrusted: PeerInvitation): Promise<PeerInvitation> {
    this.assertFresh();
    const offer = validateInvitation(untrusted);
    if (offer.kind !== 'offer' || await fingerprint(offer.sessionId, offer.sdp) !== offer.fingerprint) throw new Error('Offer fingerprint does not match its session data.');
    this.currentState = 'connecting';
    this.offerSessionId = offer.sessionId;
    this.remoteFingerprint = offer.fingerprint;
    this.sessionId = crypto.randomUUID();
    this.connection.ondatachannel = (event) => { this.channel = event.channel; this.bindChannel(event.channel); };
    await this.connection.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    const answer = await this.connection.createAnswer();
    await this.connection.setLocalDescription(answer);
    await this.waitForIce();
    const sdp = this.connection.localDescription?.sdp;
    if (!sdp) throw new Error('Could not create an offline answer.');
    this.ownFingerprint = await fingerprint(this.sessionId, sdp);
    return { version: 1, kind: 'answer', sessionId: this.sessionId, expiresAt: Math.min(offer.expiresAt, Date.now() + INVITATION_TTL_MS), fingerprint: this.ownFingerprint, inReplyTo: offer.sessionId, sdp };
  }

  async acceptAnswer(untrusted: PeerInvitation): Promise<void> {
    const answer = validateInvitation(untrusted);
    if (answer.kind !== 'answer' || answer.inReplyTo !== this.offerSessionId || this.currentState !== 'connecting' || await fingerprint(answer.sessionId, answer.sdp) !== answer.fingerprint) throw new Error('Answer fingerprint does not match the active offer session.');
    this.remoteFingerprint = answer.fingerprint;
    await this.connection.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
  }

  async verify(remoteFingerprint: string, displayedCode: string): Promise<boolean> {
    if (!/^[a-f0-9]{64}$/i.test(remoteFingerprint) || remoteFingerprint !== this.remoteFingerprint) return false;
    const expected = await verificationCode(this.ownFingerprint, this.remoteFingerprint);
    this.verified = displayedCode.replace(/\s/g, '') === expected;
    if (this.verified) this.currentState = this.connection.connectionState === 'connected' ? 'verified' : 'connected';
    return this.verified;
  }

  async sendSelectedReview(review: SelectedReview): Promise<string> {
    if (!this.verified || this.channel?.readyState !== 'open') throw new Error('Verify the peer and connect before sending.');
    validateSelectedReview(review);
    const message: ReviewTransfer = { version: 1, kind: 'selected-review', transferId: crypto.randomUUID(), sentAt: new Date().toISOString(), review };
    const encoded = JSON.stringify(message);
    if (new TextEncoder().encode(encoded).byteLength > MAX_MESSAGE_BYTES) throw new Error('Selected review is too large to transfer.');
    const ack = new Promise<boolean>((resolve) => this.acknowledgementWaiters.set(message.transferId, resolve));
    this.channel.send(encoded);
    this.currentState = 'sent';
    const timer = setTimeout(() => this.acknowledgementWaiters.get(message.transferId)?.(false), 30_000);
    const received = await ack;
    clearTimeout(timer);
    this.acknowledgementWaiters.delete(message.transferId);
    if (!received) throw new Error('Transfer acknowledgement timed out. Retry with a new transfer.');
    this.currentState = 'acknowledged';
    return message.transferId;
  }

  acknowledge(transferId: string): void {
    if (!this.verified || this.channel?.readyState !== 'open' || !this.pendingReceived.has(transferId)) throw new Error('No verified pending transfer to acknowledge.');
    this.pendingReceived.delete(transferId);
    this.channel.send(JSON.stringify({ kind: 'ack', transferId, receivedAt: new Date().toISOString() }));
  }
  onMessage(listener: (message: PeerMessage) => void): () => void { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  close(): void {
    this.connection.close(); this.currentState = 'closed';
    for (const resolve of this.acknowledgementWaiters.values()) resolve(false);
    this.acknowledgementWaiters.clear();
  }

  private assertFresh(): void { if (this.currentState !== 'new') throw new Error('A peer session can only be used once; create a new invitation to retry.'); }
  private bindChannel(channel: RTCDataChannel): void {
    channel.onmessage = (event) => {
      if (typeof event.data !== 'string' || new TextEncoder().encode(event.data).byteLength > MAX_MESSAGE_BYTES) { this.close(); return; }
      let value: unknown;
      try { value = JSON.parse(event.data); } catch { this.close(); return; }
      if (isAck(value)) { this.acknowledgementWaiters.get(value.transferId)?.(true); return; }
      try {
        const transfer = validateTransfer(value);
        if (!this.verified) { this.close(); return; }
        this.pendingReceived.set(transfer.transferId, transfer);
        for (const listener of this.listeners) listener(transfer);
      } catch { this.close(); }
    };
    channel.onopen = () => { if (this.currentState === 'connecting') this.currentState = this.verified ? 'verified' : 'connected'; };
    channel.onclose = () => { if (this.currentState !== 'closed') this.currentState = 'closed'; };
  }
  private waitForIce(): Promise<void> {
    if (this.connection.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Local network candidate gathering timed out. Retry nearby.')), 20_000);
      this.connection.addEventListener('icegatheringstatechange', () => {
        if (this.connection.iceGatheringState === 'complete') { clearTimeout(timeout); resolve(); }
      }, { once: false });
    });
  }
}

export function createPeerTransport(nativePort?: NativePeerPort): PeerTransport {
  if (typeof RTCPeerConnection !== 'undefined') return new WebRtcPeerTransport();
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window && nativePort?.available()) return nativePort as PeerTransport;
  throw new Error('Direct peer transfer is unavailable on this device.');
}

export async function verificationCode(firstFingerprint: string, secondFingerprint: string): Promise<string> {
  const pair = [firstFingerprint.toLowerCase(), secondFingerprint.toLowerCase()].sort().join(':');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pair)));
  const value = new DataView(digest.buffer).getUint32(0, false) % 1_000_000;
  return value.toString().padStart(6, '0');
}

export function validateSelectedReview(value: unknown): asserts value is SelectedReview {
  if (!value || typeof value !== 'object') throw new Error('Malformed selected review.');
  const review = value as Partial<SelectedReview>;
  if (typeof review.reviewId !== 'string' || review.reviewId.length < 1 || review.reviewId.length > 200 ||
      typeof review.title !== 'string' || review.title.length > 500 ||
      typeof review.agreementText !== 'string' || new TextEncoder().encode(review.agreementText).byteLength > MAX_TEXT_BYTES ||
      !Object.hasOwn(review, 'review') || (review.notes !== undefined && (typeof review.notes !== 'string' || review.notes.length > 100_000)) ||
      (review.sample !== undefined && typeof review.sample !== 'boolean')) throw new Error('Malformed selected review.');
  const allowed = new Set(['reviewId', 'title', 'agreementText', 'review', 'notes', 'sample']);
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new Error('Transfer scope includes unrelated data.');
  JSON.stringify(review);
}
function validateTransfer(value: unknown): ReviewTransfer {
  if (!value || typeof value !== 'object' || (value as ReviewTransfer).version !== 1 || (value as ReviewTransfer).kind !== 'selected-review' || typeof (value as ReviewTransfer).transferId !== 'string' || !Number.isFinite(Date.parse((value as ReviewTransfer).sentAt))) throw new Error('Malformed peer transfer.');
  const transfer = value as ReviewTransfer;
  validateSelectedReview(transfer.review);
  return transfer;
}
function isAck(value: unknown): value is { kind: 'ack'; transferId: string; receivedAt: string } {
  return !!value && typeof value === 'object' && (value as { kind?: string }).kind === 'ack' && typeof (value as { transferId?: string }).transferId === 'string' && Number.isFinite(Date.parse((value as { receivedAt?: string }).receivedAt ?? ''));
}
async function fingerprint(sessionId: string, sdp: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${sessionId}\n${sdp}`));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
