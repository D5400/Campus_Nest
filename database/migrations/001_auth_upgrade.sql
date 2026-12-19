-- Run once against an existing Campus Nest database after backing it up.
-- Resolve duplicate non-empty phone numbers before adding uq_users_phone:
-- SELECT phone, COUNT(*) FROM users WHERE phone IS NOT NULL AND phone <> ''
-- GROUP BY phone HAVING COUNT(*) > 1;
-- This migration preserves existing user rows and does not create demo users.

ALTER TABLE users
  ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN account_status ENUM('pending_verification','active','suspended') NOT NULL DEFAULT 'pending_verification',
  ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN verification_token_hash CHAR(64) NULL,
  ADD COLUMN last_login_at DATETIME NULL;

-- Existing verified accounts keep their existing access. Legacy is_verified
-- represented one combined check, so it is mapped to the available contacts.
UPDATE users
SET email_verified = is_verified,
    phone_verified = (is_verified AND phone IS NOT NULL AND phone <> ''),
    account_status = CASE
      WHEN is_active = FALSE THEN 'suspended'
      WHEN is_verified = TRUE THEN 'active'
      ELSE 'pending_verification'
    END;

UPDATE users SET phone = NULL WHERE phone IS NOT NULL AND TRIM(phone) = '';

ALTER TABLE users
  ADD UNIQUE KEY uq_users_phone(phone),
  ADD KEY idx_users_account_status(account_status);

CREATE TABLE IF NOT EXISTS auth_codes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  purpose ENUM('email_verification','phone_verification','password_reset') NOT NULL,
  channel ENUM('email','phone') NOT NULL,
  destination VARCHAR(190) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_auth_code_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_auth_code_lookup(user_id,purpose,channel,id),
  INDEX idx_auth_code_expiry(expires_at)
) ENGINE=InnoDB;

ALTER TABLE roommate_profiles
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE institutions
  MODIFY institution_type ENUM('university','technical_university','shs','tvet','tvET','nursing','teacher_training','college_of_education','other_tertiary','other') DEFAULT 'university';

ALTER TABLE users
  ADD COLUMN student_category ENUM('university','technical_university','shs','nursing','college_of_education','tvet','other_tertiary') NULL AFTER institution_id,
  ADD COLUMN guardian_name VARCHAR(160) NULL AFTER student_category,
  ADD COLUMN guardian_phone VARCHAR(30) NULL AFTER guardian_name,
  ADD COLUMN guardian_consent BOOLEAN NOT NULL DEFAULT FALSE AFTER guardian_phone;
