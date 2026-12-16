# Phase 3 decisions — provisional defaults

Phase 3 questionnaire answers were not available at generation time. The package therefore uses these reversible defaults:

- Backend: Node.js + Express (selected to provide a JavaScript backend alongside HTML/CSS/JavaScript).
- Database: MySQL 8.
- Rollout: build a reusable multi-institution foundation, then pilot with selected institutions before expanding.
- Payments: no online payment processing in the initial release; direct landlord payment is outside Campus Nest.
- Commission: ledger schema only; no collection or charging until the team approves a model.
- Verification: keep identity, ownership-document, video and physical-inspection checks distinct.
- Room reservation: requests are not reservations; landlord approval, inspection and student confirmation are separate.
- Currency: store numeric values with ISO currency code GHS; format as Ghana cedis in the interface.
- Property listings: unpublished until moderator/admin review.
- Student privacy: phone numbers and identity documents are not public by default.
- SHS/minor accounts: guardian consent and institution safeguards must be completed before enabling minors in production.

These are engineering defaults, not a claim that the team submitted these answers.
