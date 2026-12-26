import { decodeInvitation, encodeInvitation, validateInvitation } from '../../src/peers/invitation';
import { validateSelectedReview, verificationCode } from '../../src/peers/webrtc';
import type { PeerInvitation, SelectedReview } from '../../src/peers/types';

function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
function rejects(action: () => unknown, message: string): void { let failed = false; try { action(); } catch { failed = true; } assert(failed, message); }

/** Lightweight browser-run contract checks; call from a dev console or browser test harness. */
export async function runPeerContractChecks(): Promise<void> {
  const now = Date.now();
  const invitation: PeerInvitation = { version: 1, kind: 'offer', sessionId: '0123456789abcdef', expiresAt: now + 60_000, fingerprint: 'a'.repeat(64), sdp: 'v=0\r\no=- local host candidates only' };
  assert(decodeInvitation(encodeInvitation(invitation)).sessionId === invitation.sessionId, 'manual invitation round trip');
  rejects(() => validateInvitation({ ...invitation, expiresAt: now - 1 }, now), 'expired invitation is denied');
  rejects(() => decodeInvitation('CRP1:%%%'), 'malformed invitation is denied');
  assert(await verificationCode('a'.repeat(64), 'b'.repeat(64)) === await verificationCode('b'.repeat(64), 'a'.repeat(64)), 'both peers derive the same verification code');
  const selected: SelectedReview = { reviewId: 'review-one', title: 'Selected agreement', agreementText: 'Agreement text', review: { findings: [] }, notes: 'Review note', sample: false };
  validateSelectedReview(selected);
  rejects(() => validateSelectedReview({ ...selected, playbooks: ['unrelated'] }), 'unrelated records are denied');
  rejects(() => validateSelectedReview({ ...selected, agreementText: 'x'.repeat(6 * 1024 * 1024 + 1) }), 'oversized agreement is denied');
}
