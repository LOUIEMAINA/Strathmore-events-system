-- ════════════════════════════════════════════════════════════════════════
-- Strathmore University Event Management System — Database Schema
-- Engine: MySQL 8.0+ (InnoDB for foreign key + transaction support)
-- Mirrors the Entity Relationship Diagram in Chapter 4 of the project proposal.
-- ════════════════════════════════════════════════════════════════════════

CREATE DATABASE IF NOT EXISTS strathmore_events
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE strathmore_events;

-- ── Roles ──────────────────────────────────────────────────────────────────
-- Lookup table for the three permission levels (kept normalized rather than
-- a bare ENUM, so new roles can be added later without an ALTER TABLE).
CREATE TABLE IF NOT EXISTS roles (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  role_name     VARCHAR(30) NOT NULL UNIQUE
) ENGINE=InnoDB;

INSERT INTO roles (role_name) VALUES ('Student'), ('Staff/Organizer'), ('Admin')
  ON DUPLICATE KEY UPDATE role_name = role_name;

-- ── Users ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                     INT AUTO_INCREMENT PRIMARY KEY,
  full_name              VARCHAR(150) NOT NULL,
  -- Institutional email enforced again at the application layer (regex),
  -- but the CHECK constraint gives defense-in-depth at the DB level too.
  email                  VARCHAR(150) NOT NULL UNIQUE,
  password_hash          VARCHAR(255) NOT NULL,
  admission_or_staff_id  VARCHAR(50)  DEFAULT NULL,
  role_id                INT NOT NULL,
  department             VARCHAR(150) DEFAULT NULL,
  reset_token            VARCHAR(255) DEFAULT NULL,
  reset_token_expires    DATETIME DEFAULT NULL,
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id),
  CONSTRAINT chk_users_email_domain CHECK (
    email LIKE '%@strathmore.edu' OR
    email LIKE '%@students.uonbi.ac.ke' OR
    email LIKE '%@students.ku.ac.ke' OR
    email LIKE '%@students.jkuat.ac.ke' OR
    email LIKE '%@jkuat.ac.ke' OR
    email LIKE '%@usiu.ac.ke'
  )
) ENGINE=InnoDB;

CREATE INDEX idx_users_role ON users(role_id);

-- ── Venues ─────────────────────────────────────────────────────────────────
-- Pre-validated inventory of approved campus rooms (or "Online" as a venue type).
-- max_capacity is the authoritative ceiling an event's capacity cannot exceed.
CREATE TABLE IF NOT EXISTS venues (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  room_name     VARCHAR(150) DEFAULT NULL,     -- NULL when venue_type = 'online'
  building      VARCHAR(150) DEFAULT NULL,
  venue_type    ENUM('on-campus', 'online') NOT NULL DEFAULT 'on-campus',
  online_link   VARCHAR(255) DEFAULT NULL,      -- NULL when venue_type = 'on-campus'
  max_capacity  INT NOT NULL,

  CONSTRAINT chk_venue_capacity CHECK (max_capacity > 0),
  CONSTRAINT chk_venue_fields CHECK (
    (venue_type = 'on-campus' AND room_name IS NOT NULL) OR
    (venue_type = 'online' AND online_link IS NOT NULL)
  )
) ENGINE=InnoDB;

-- ── Events ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS events (
  id                       INT AUTO_INCREMENT PRIMARY KEY,
  title                    VARCHAR(150) NOT NULL,
  description              TEXT NOT NULL,
  event_datetime           DATETIME NOT NULL,
  venue_id                 INT NOT NULL,
  organizing_department    VARCHAR(150) NOT NULL,
  category                 ENUM('Academic','Tech','Sports','Cultural','Career','Social','Other')
                              NOT NULL DEFAULT 'Other',
  -- Capacity is duplicated from venues.max_capacity at creation time (rather than
  -- joined live) so an event's seat limit is locked in even if the venue's
  -- approved capacity is changed later. Application layer enforces capacity <= venue.max_capacity.
  capacity                 INT NOT NULL,
  cover_image              VARCHAR(255) DEFAULT NULL,
  image_url                VARCHAR(255) DEFAULT NULL,
  max_capacity             INT NOT NULL DEFAULT 100,
  club_category            VARCHAR(100) NOT NULL DEFAULT 'General',
  organizer_id             INT NOT NULL,
  status                   ENUM('draft','pending_approval','active','full','cancelled','completed','archived')
                              NOT NULL DEFAULT 'draft',
  created_at               TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at               TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT fk_events_venue FOREIGN KEY (venue_id) REFERENCES venues(id),
  CONSTRAINT fk_events_organizer FOREIGN KEY (organizer_id) REFERENCES users(id),
  CONSTRAINT chk_events_capacity CHECK (capacity > 0)
) ENGINE=InnoDB;

CREATE INDEX idx_events_datetime ON events(event_datetime);
CREATE INDEX idx_events_category ON events(category);
CREATE INDEX idx_events_department ON events(organizing_department);
CREATE INDEX idx_events_status ON events(status);
CREATE INDEX idx_events_organizer ON events(organizer_id);

-- ── Registrations (confirmed attendees) ──────────────────────────────────────
-- One row per (event, user) pair. UNIQUE constraint is the database-level
-- guarantee that a student cannot register twice for the same event —
-- this is the relational analogue of the "already-attending" check in the
-- application layer, enforced even under concurrent requests.
CREATE TABLE IF NOT EXISTS registrations (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  event_id        INT NOT NULL,
  user_id         INT NOT NULL,
  qr_code_token   VARCHAR(255) NOT NULL UNIQUE,
  status          ENUM('confirmed','cancelled') NOT NULL DEFAULT 'confirmed',
  checked_in      BOOLEAN NOT NULL DEFAULT FALSE,
  payment_status  ENUM('Pending', 'Paid') NOT NULL DEFAULT 'Pending',
  attendance_status ENUM('Absent', 'Attended') NOT NULL DEFAULT 'Absent',
  phone_number    VARCHAR(15) DEFAULT NULL,
  registered_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_registrations_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_registrations_user  FOREIGN KEY (user_id)  REFERENCES users(id),
  CONSTRAINT uq_event_user UNIQUE (event_id, user_id)
) ENGINE=InnoDB;

CREATE INDEX idx_registrations_event_status ON registrations(event_id, status);

-- ── Waitlist ───────────────────────────────────────────────────────────────
-- Ordered queue per event. `position` is maintained by the application layer
-- (re-sequenced on every dequeue) rather than relying on row insertion order,
-- since insertion order is not a guaranteed SQL semantic without ORDER BY.
CREATE TABLE IF NOT EXISTS waitlist (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  event_id    INT NOT NULL,
  user_id     INT NOT NULL,
  position    INT NOT NULL,
  queued_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_waitlist_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_waitlist_user  FOREIGN KEY (user_id)  REFERENCES users(id),
  CONSTRAINT uq_waitlist_event_user UNIQUE (event_id, user_id)
) ENGINE=InnoDB;

CREATE INDEX idx_waitlist_event_position ON waitlist(event_id, position);

-- ── Check-ins ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS check_ins (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  registration_id   INT NOT NULL UNIQUE,
  scanned_by        INT NOT NULL,
  checked_in_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_checkins_registration FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  CONSTRAINT fk_checkins_scanner FOREIGN KEY (scanned_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- ── Feedback (post-event student reviews) ────────────────────────────────
CREATE TABLE IF NOT EXISTS feedback (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  event_id          INT NOT NULL,
  user_id           INT NOT NULL,
  rating            TINYINT NOT NULL,
  comment           TEXT DEFAULT NULL,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  CONSTRAINT fk_feedback_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT uq_feedback_event_user UNIQUE (event_id, user_id)
) ENGINE=InnoDB;

CREATE INDEX idx_feedback_event ON feedback(event_id);
CREATE INDEX idx_feedback_user ON feedback(user_id);

-- ── Audit Log ──────────────────────────────────────────────────────────────
-- Immutable institutional ledger of state-changing actions, as required by
-- the proposal's "auditable institutional record" justification.
CREATE TABLE IF NOT EXISTS audit_log (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_id      INT NOT NULL,
  action        VARCHAR(100) NOT NULL,     -- e.g. 'REGISTER', 'CANCEL', 'CHECK_IN', 'APPROVE_EVENT'
  entity_type   VARCHAR(50)  NOT NULL,     -- e.g. 'event', 'registration'
  entity_id     INT NOT NULL,
  metadata      JSON DEFAULT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_actor ON audit_log(actor_id);
