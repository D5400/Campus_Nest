CREATE DATABASE IF NOT EXISTS campus_nest CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campus_nest;

CREATE TABLE IF NOT EXISTS institutions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(180) NOT NULL,
 institution_type ENUM('university','technical_university','shs','tvet','tvET','nursing','teacher_training','college_of_education','other_tertiary','other') DEFAULT 'university',
 region VARCHAR(100), town VARCHAR(120), website VARCHAR(255),
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_institution_name_town(name,town)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 full_name VARCHAR(160) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE,
 phone VARCHAR(30) NULL,
 password_hash VARCHAR(255) NOT NULL,
 role ENUM('student','landlord','property_manager','guardian','university_admin','moderator','admin') NOT NULL DEFAULT 'student',
 institution_id BIGINT UNSIGNED NULL,
 student_category ENUM('university','technical_university','shs','nursing','college_of_education','tvet','other_tertiary') NULL,
 guardian_name VARCHAR(160) NULL,
 guardian_phone VARCHAR(30) NULL,
 guardian_consent BOOLEAN NOT NULL DEFAULT FALSE,
 programme VARCHAR(160), level VARCHAR(40), student_id VARCHAR(100),
 profile_photo VARCHAR(255), is_verified BOOLEAN NOT NULL DEFAULT FALSE,
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 email_verified BOOLEAN NOT NULL DEFAULT FALSE,
 phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
 account_status ENUM('pending_verification','active','suspended') NOT NULL DEFAULT 'pending_verification',
 session_version INT UNSIGNED NOT NULL DEFAULT 0,
 verification_token_hash CHAR(64) NULL,
 last_login_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_user_institution FOREIGN KEY(institution_id) REFERENCES institutions(id) ON DELETE SET NULL,
 UNIQUE KEY uq_users_phone(phone),
 INDEX idx_users_role(role), INDEX idx_users_institution(institution_id), INDEX idx_users_account_status(account_status)
) ENGINE=InnoDB;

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

CREATE TABLE IF NOT EXISTS guardian_links (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 guardian_id BIGINT UNSIGNED NOT NULL,
 consent_status ENUM('pending','approved','rejected','revoked') DEFAULT 'pending',
 can_view_bookings BOOLEAN DEFAULT TRUE,
 can_receive_alerts BOOLEAN DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(guardian_id) REFERENCES users(id) ON DELETE CASCADE,
 UNIQUE KEY uq_guardian_link(student_id,guardian_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS properties (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 owner_id BIGINT UNSIGNED NOT NULL,
 institution_id BIGINT UNSIGNED NULL,
 title VARCHAR(200) NOT NULL,
 slug VARCHAR(230) NOT NULL UNIQUE,
 property_type ENUM('hostel','private_hostel','school_hostel','self_contained','single_room','chamber_hall','shared_apartment','apartment') NOT NULL,
 description TEXT,
 address VARCHAR(255) NOT NULL,
 town VARCHAR(120) NOT NULL,
 region VARCHAR(100) NOT NULL,
 landmark VARCHAR(180),
 latitude DECIMAL(10,7), longitude DECIMAL(10,7),
 distance_km DECIMAL(7,2),
 verification_status ENUM('pending','identity_checked','documents_reviewed','video_verified','physically_inspected','verified','rejected') DEFAULT 'pending',
 listing_status ENUM('draft','pending_review','published','suspended','rejected') DEFAULT 'pending_review',
 gender_policy ENUM('any','male_only','female_only') DEFAULT 'any',
 rental_duration ENUM('monthly','semester','academic_year','flexible') DEFAULT 'semester',
 available_from DATE,
 rules_text TEXT,
 view_count INT UNSIGNED DEFAULT 0,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(owner_id) REFERENCES users(id),
 FOREIGN KEY(institution_id) REFERENCES institutions(id) ON DELETE SET NULL,
 INDEX idx_property_search(listing_status,town,property_type),
 FULLTEXT KEY ft_property(title,description,address,landmark)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rooms (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 property_id BIGINT UNSIGNED NOT NULL,
 room_code VARCHAR(60) NOT NULL,
 room_type ENUM('single','double','triple','shared','entire_apartment','private_bedroom') DEFAULT 'single',
 capacity TINYINT UNSIGNED DEFAULT 1,
 bathrooms TINYINT UNSIGNED DEFAULT 1,
 available_beds TINYINT UNSIGNED DEFAULT 1,
 rent_amount DECIMAL(12,2) NOT NULL,
 deposit_amount DECIMAL(12,2) DEFAULT 0,
 utilities_amount DECIMAL(12,2) DEFAULT 0,
 maintenance_amount DECIMAL(12,2) DEFAULT 0,
 currency CHAR(3) NOT NULL DEFAULT 'GHS',
 availability ENUM('available','limited','reserved','occupied','unavailable') DEFAULT 'available',
 is_furnished BOOLEAN DEFAULT FALSE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE CASCADE,
 UNIQUE KEY uq_room_code(property_id,room_code),
 INDEX idx_room_price(rent_amount), INDEX idx_room_availability(availability)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS amenities (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL UNIQUE,
 category VARCHAR(80)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS property_amenities (
 property_id BIGINT UNSIGNED NOT NULL,
 amenity_id INT UNSIGNED NOT NULL,
 PRIMARY KEY(property_id,amenity_id),
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE CASCADE,
 FOREIGN KEY(amenity_id) REFERENCES amenities(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS property_images (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 property_id BIGINT UNSIGNED NOT NULL,
 image_path VARCHAR(255) NOT NULL,
 caption VARCHAR(180),
 is_cover BOOLEAN DEFAULT FALSE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS verification_documents (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 property_id BIGINT UNSIGNED NOT NULL,
 submitted_by BIGINT UNSIGNED NOT NULL,
 document_type ENUM('ownership','authorisation','identity','inspection','other') NOT NULL,
 file_path VARCHAR(255) NOT NULL,
 review_status ENUM('pending','approved','rejected') DEFAULT 'pending',
 reviewed_by BIGINT UNSIGNED NULL,
 review_note TEXT,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE CASCADE,
 FOREIGN KEY(submitted_by) REFERENCES users(id),
 FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 reference_code VARCHAR(32) NOT NULL UNIQUE,
 student_id BIGINT UNSIGNED NOT NULL,
 room_id BIGINT UNSIGNED NOT NULL,
 move_in_date DATE NOT NULL,
 duration ENUM('monthly','semester','academic_year','flexible') DEFAULT 'semester',
 request_type ENUM('viewing','reservation','roommate') DEFAULT 'reservation',
 status ENUM('pending','approved','rejected','inspection_scheduled','awaiting_student_acceptance','confirmed','cancelled','completed','expired') DEFAULT 'pending',
 student_message TEXT,
 landlord_note TEXT,
 inspection_mode ENUM('physical','virtual') NULL,
 inspection_at DATETIME NULL,
 agreed_total DECIMAL(12,2) NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(student_id) REFERENCES users(id),
 FOREIGN KEY(room_id) REFERENCES rooms(id),
 INDEX idx_booking_status(status), INDEX idx_booking_student(student_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS favourites (
 user_id BIGINT UNSIGNED NOT NULL,
 property_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,property_id),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS roommate_profiles (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 gender_preference ENUM('any','male','female') DEFAULT 'any',
 study_habits ENUM('quiet','moderate','social','any') DEFAULT 'any',
 lifestyle VARCHAR(180),
 smoking ENUM('no','yes','prefer_not_to_say') DEFAULT 'no',
 budget_min DECIMAL(12,2), budget_max DECIMAL(12,2),
 preferred_town VARCHAR(120), move_in_date DATE,
 bio TEXT, visibility ENUM('visible','hidden') DEFAULT 'visible',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS roommate_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 sender_id BIGINT UNSIGNED NOT NULL,
 recipient_id BIGINT UNSIGNED NOT NULL,
 message TEXT,
 status ENUM('pending','accepted','declined','withdrawn') DEFAULT 'pending',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(recipient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS conversations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 property_id BIGINT UNSIGNED NULL,
 booking_id BIGINT UNSIGNED NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE SET NULL,
 FOREIGN KEY(booking_id) REFERENCES bookings(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS conversation_members (
 conversation_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(conversation_id,user_id),
 FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 conversation_id BIGINT UNSIGNED NOT NULL,
 sender_id BIGINT UNSIGNED NOT NULL,
 body TEXT NOT NULL,
 read_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
 FOREIGN KEY(sender_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(180) NOT NULL,
 body TEXT NOT NULL,
 category VARCHAR(60) DEFAULT 'general',
 link_url VARCHAR(255),
 is_read BOOLEAN DEFAULT FALSE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX idx_notification_user(user_id,is_read)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 property_id BIGINT UNSIGNED NOT NULL,
 student_id BIGINT UNSIGNED NOT NULL,
 rating TINYINT UNSIGNED NOT NULL,
 cleanliness TINYINT UNSIGNED, security TINYINT UNSIGNED,
 comment TEXT,
 status ENUM('pending','published','hidden') DEFAULT 'pending',
 landlord_response TEXT,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE CASCADE,
 FOREIGN KEY(student_id) REFERENCES users(id),
 UNIQUE KEY uq_review_once(property_id,student_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reports (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 reporter_id BIGINT UNSIGNED NOT NULL,
 property_id BIGINT UNSIGNED NULL,
 reported_user_id BIGINT UNSIGNED NULL,
 reason ENUM('fake_property','wrong_price','unavailable','misconduct','unsafe','payment_fraud','misleading_photos','wrong_location','harassment','other') NOT NULL,
 details TEXT,
 status ENUM('open','investigating','resolved','dismissed') DEFAULT 'open',
 resolution_note TEXT,
 resolved_by BIGINT UNSIGNED NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(reporter_id) REFERENCES users(id),
 FOREIGN KEY(property_id) REFERENCES properties(id) ON DELETE SET NULL,
 FOREIGN KEY(reported_user_id) REFERENCES users(id) ON DELETE SET NULL,
 FOREIGN KEY(resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payment_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 booking_id BIGINT UNSIGNED NOT NULL,
 student_id BIGINT UNSIGNED NOT NULL,
 amount DECIMAL(12,2) NOT NULL,
 payment_method VARCHAR(80),
 reference_note VARCHAR(160),
 proof_path VARCHAR(255),
 student_reported_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 landlord_acknowledged BOOLEAN DEFAULT FALSE,
 disputed BOOLEAN DEFAULT FALSE,
 FOREIGN KEY(booking_id) REFERENCES bookings(id),
 FOREIGN KEY(student_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS commission_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 booking_id BIGINT UNSIGNED NOT NULL,
 landlord_id BIGINT UNSIGNED NOT NULL,
 commission_type ENUM('percentage','fixed') NOT NULL,
 rate DECIMAL(8,2) NOT NULL,
 amount DECIMAL(12,2) NOT NULL,
 status ENUM('pending','invoiced','paid','waived','disputed') DEFAULT 'pending',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(booking_id) REFERENCES bookings(id),
 FOREIGN KEY(landlord_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT UNSIGNED NULL,
 action VARCHAR(120) NOT NULL,
 entity_type VARCHAR(80),
 entity_id BIGINT UNSIGNED,
 details JSON,
 ip_address VARCHAR(48),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO amenities(name,category) VALUES
('Electricity','Utilities'),('Water','Utilities'),('Air conditioning','Comfort'),('Fan','Comfort'),
('Wi-Fi','Utilities'),('Kitchen','Facilities'),('Private bathroom','Facilities'),('Toilet','Facilities'),
('Wardrobe','Furniture'),('Bed','Furniture'),('Study desk','Furniture'),('Laundry','Facilities'),
('Security','Safety'),('CCTV','Safety'),('Generator','Utilities'),('Water storage','Utilities'),
('Waste disposal','Facilities'),('Fire safety','Safety');
