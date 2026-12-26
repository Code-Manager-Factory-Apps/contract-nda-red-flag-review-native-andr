/** Offline invitation exchanged by QR or copy/paste. It contains SDP only, never review data. */
export interface PeerInvitation {
  version: 1;
  kind: 'offer' | 'answer';
  sessionId: string;
  expiresAt: number;
  fingerprint: string;
  inReplyTo?: string;
  sdp: string;
}

/** Deliberately narrow: a transfer can describe exactly one selected review. */
export interface SelectedReview {
  reviewId: string;
  title: string;
  agreementText: string;
  review: unknown;
  notes?: string;
  sample?: boolean;
}

export interface ReviewTransfer {
  version: 1;
  kind: 'selected-review';
  transferId: string;
  sentAt: string;
  review: SelectedReview;
}

export interface TransferAcknowledgement {
  kind: 'ack';
  transferId: string;
  receivedAt: string;
}

export type PeerMessage = ReviewTransfer | TransferAcknowledgement;

export type PeerState = 'new' | 'connecting' | 'connected' | 'verified' | 'sent' | 'acknowledged' | 'closed' | 'failed';

export interface PeerTransport {
  readonly state: PeerState;
  createOffer(): Promise<PeerInvitation>;
  acceptOffer(offer: PeerInvitation): Promise<PeerInvitation>;
  acceptAnswer(answer: PeerInvitation): Promise<void>;
  verify(remoteFingerprint: string, displayedCode: string): Promise<boolean>;
  sendSelectedReview(review: SelectedReview): Promise<string>;
  acknowledge(transferId: string): void;
  onMessage(listener: (message: PeerMessage) => void): () => void;
  close(): void;
  onMessage(listener: (message: PeerMessage) => void): () => void;
}

export interface NativePeerPort {
  readonly state: PeerState;
  available(): boolean;
  createOffer(): Promise<PeerInvitation>;
  acceptOffer(offer: PeerInvitation): Promise<PeerInvitation>;
  acceptAnswer(answer: PeerInvitation): Promise<void>;
  verify(remoteFingerprint: string, displayedCode: string): Promise<boolean>;
  sendSelectedReview(review: SelectedReview): Promise<string>;
  acknowledge(transferId: string): void;
  onMessage(listener: (message: PeerMessage) => void): () => void;
  close(): void;
}
