//! Native peer transport port. A platform implementation can provide a direct local
//! network transport when a system webview does not expose WebRTC. No signaling
//! endpoint, discovery service, or external ICE server is part of this interface.

use std::fmt;

pub const INVITATION_TTL_SECONDS: u64 = 300;
pub const MAX_TRANSFER_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Invitation {
    pub version: u8,
    pub kind: InvitationKind,
    pub session_id: String,
    pub expires_at: u64,
    pub fingerprint: String,
    pub in_reply_to: Option<String>,
    pub opaque_offer: Vec<u8>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InvitationKind { Offer, Answer }

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SelectedReview {
    pub review_id: String,
    pub title: String,
    pub agreement_text: String,
    pub review_json: String,
    pub notes: Option<String>,
    pub sample: bool,
}

#[derive(Debug, PartialEq, Eq)]
pub enum PeerError { Unavailable, Malformed, Expired, Unverified, TooLarge, Interrupted }
impl fmt::Display for PeerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result { write!(f, "peer transfer error: {self:?}") }
}
impl std::error::Error for PeerError {}

/// Implemented by a platform direct transport and injected into the Tauri command layer.
/// The session must use authenticated encryption, LAN-only routing, explicit verification,
/// bounded selected-review payloads, and an acknowledgement after local acceptance.
pub trait NativePeerTransport {
    fn available(&self) -> bool;
    fn create_offer(&mut self, now: u64) -> Result<Invitation, PeerError>;
    fn accept_offer(&mut self, offer: Invitation, now: u64) -> Result<Invitation, PeerError>;
    fn accept_answer(&mut self, answer: Invitation, now: u64) -> Result<(), PeerError>;
    fn verify(&mut self, remote_fingerprint: &str, displayed_code: &str) -> Result<bool, PeerError>;
    fn send_selected_review(&mut self, review: SelectedReview) -> Result<String, PeerError>;
    fn acknowledge(&mut self, transfer_id: &str) -> Result<(), PeerError>;
    fn close(&mut self);
}

pub fn validate_invitation(invitation: &Invitation, now: u64) -> Result<(), PeerError> {
    if invitation.version != 1 || invitation.session_id.is_empty() || invitation.session_id.len() > 64 ||
       invitation.fingerprint.len() != 64 || !invitation.fingerprint.bytes().all(|b| b.is_ascii_hexdigit()) ||
       invitation.opaque_offer.is_empty() || invitation.opaque_offer.len() > 96_000 {
        return Err(PeerError::Malformed);
    }
    if invitation.expires_at <= now || invitation.expires_at > now.saturating_add(INVITATION_TTL_SECONDS + 30) {
        return Err(PeerError::Expired);
    }
    if invitation.kind == InvitationKind::Answer && invitation.in_reply_to.as_deref().unwrap_or("").is_empty() {
        return Err(PeerError::Malformed);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn offer(expiry: u64) -> Invitation {
        Invitation { version: 1, kind: InvitationKind::Offer, session_id: "abcdef0123456789".into(), expires_at: expiry,
            fingerprint: "a".repeat(64), in_reply_to: None, opaque_offer: b"offline-sdp".to_vec() }
    }
    #[test]
    fn accepts_fresh_local_invitation() { assert_eq!(validate_invitation(&offer(200), 100), Ok(())); }
    #[test]
    fn rejects_expired_invitation() { assert_eq!(validate_invitation(&offer(100), 100), Err(PeerError::Expired)); }
    #[test]
    fn rejects_malformed_fingerprint() { let mut value = offer(200); value.fingerprint = "bad".into(); assert_eq!(validate_invitation(&value, 100), Err(PeerError::Malformed)); }
}
