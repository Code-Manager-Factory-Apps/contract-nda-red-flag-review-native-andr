import type { PeerInvitation } from './types';

export const INVITATION_TTL_MS = 5 * 60_000;
export const MAX_SDP_LENGTH = 96_000;

export function validateInvitation(value: unknown, now = Date.now()): PeerInvitation {
  if (!value || typeof value !== 'object') throw new Error('Malformed invitation');
  const item = value as Partial<PeerInvitation>;
  if (item.version !== 1 || (item.kind !== 'offer' && item.kind !== 'answer') ||
      typeof item.sessionId !== 'string' || !/^[a-f0-9-]{16,64}$/i.test(item.sessionId) ||
      !Number.isSafeInteger(item.expiresAt) || (item.expiresAt as number) <= now ||
      (item.expiresAt as number) > now + INVITATION_TTL_MS + 30_000 ||
      typeof item.fingerprint !== 'string' || !/^[a-f0-9]{64}$/i.test(item.fingerprint) ||
      typeof item.sdp !== 'string' || item.sdp.length < 20 || item.sdp.length > MAX_SDP_LENGTH ||
      (item.kind === 'answer' && (typeof item.inReplyTo !== 'string' || item.inReplyTo.length > 64))) {
    throw new Error('Invalid or expired invitation');
  }
  return item as PeerInvitation;
}

export function encodeInvitation(invitation: PeerInvitation): string {
  validateInvitation(invitation);
  return `CRP1:${toBase64Url(new TextEncoder().encode(JSON.stringify(invitation)))}`;
}

export function decodeInvitation(text: string, now = Date.now()): PeerInvitation {
  if (typeof text !== 'string' || text.length > 130_000 || !text.startsWith('CRP1:')) throw new Error('Malformed invitation code');
  try {
    const bytes = fromBase64Url(text.slice(5));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return validateInvitation(JSON.parse(decoded), now);
  } catch (error) {
    if (error instanceof Error && (error.message.includes('expired') || error.message.includes('invitation'))) throw error;
    throw new Error('Malformed invitation code');
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function fromBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('bad encoding');
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
