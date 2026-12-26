import type { PeerReviewStorage } from '../storage/peer';
import type { PeerTransport, ReviewTransfer } from './types';

/** Acknowledge only after the user accepts and the local shared copy is durable. */
export async function acceptPeerReview(transport: PeerTransport, storage: PeerReviewStorage, transfer: ReviewTransfer, verifiedSenderFingerprint: string): Promise<void> {
  await storage.accept(transfer, verifiedSenderFingerprint);
  transport.acknowledge(transfer.transferId);
}
