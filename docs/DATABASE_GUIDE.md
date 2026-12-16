# Database overview

The MySQL schema is normalized around these entities:

- `institutions` — universities, SHS, TVET, nursing and teacher-training institutions.
- `users` — account identity, role, institution and student profile, with independent email/phone verification and account/session status.
- `auth_codes` — hashed, expiring email/SMS verification and password-reset codes; never stores plaintext OTPs.
- `guardian_links` — guardian-to-student relationship and consent state.
- `properties`, `rooms`, `amenities`, `property_amenities`, `property_images` — listing catalogue.
- `verification_documents` — private evidence and review state.
- `bookings` — requests, inspection and confirmation lifecycle.
- `favourites` — saved properties.
- `roommate_profiles`, `roommate_requests` — opt-in roommate matching.
- `conversations`, `conversation_members`, `messages` — in-platform communication.
- `notifications` — in-app alerts.
- `reviews` — ratings and moderated comments.
- `reports` — abuse, fraud and listing complaints.
- `payment_records`, `commission_records` — bookkeeping records, not a payment gateway.
- `audit_logs` — privileged action history.

Use decimal columns for monetary values. Never store formatted strings such as `GH₵1,200` in numeric database columns.

## Booking consistency

Booking creation, status changes, and their notifications are committed in MySQL transactions. Booking creation locks the selected room while checking that it is still published and available. Confirmation also locks the room and changes its availability to `reserved` in the same transaction as the booking status update. This prevents concurrent confirmations from reserving one room twice.

Rooms currently have one room-level availability status; individual bed allocation and partial occupancy are not modeled yet.
