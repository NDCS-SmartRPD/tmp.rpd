-- MySQL 8; apply to TEST first using the migration account.
-- Additive only. No changes to users, cases, or case_members.
CREATE TABLE IF NOT EXISTS whatsapp_accounts (
  user_uuid VARCHAR(255) NOT NULL PRIMARY KEY,
  recipient VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
  pending_recipient VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
  link_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  link_expires DATETIME NULL,
  consent_at DATETIME NULL,
  consent_version VARCHAR(32) NULL,
  revoked_at DATETIME NULL,
  UNIQUE KEY uq_wa_recipient (recipient),
  UNIQUE KEY uq_wa_link (link_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS whatsapp_notices (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  case_int_id BIGINT UNSIGNED NOT NULL,
  actor_uuid VARCHAR(255) NOT NULL,
  recipient_uuid VARCHAR(255) NOT NULL,
  state ENUM('notified','rejected') NOT NULL DEFAULT 'notified',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  rejected_at DATETIME NULL,
  UNIQUE KEY uq_wa_case_recipient (case_int_id,recipient_uuid),
  KEY ix_wa_recipient (recipient_uuid,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS whatsapp_outbox (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  notice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recipient_uuid VARCHAR(255) NOT NULL,
  state ENUM('queued','sending','sent','failed','unknown','cancelled') NOT NULL DEFAULT 'queued',
  delivery_state VARCHAR(16) NULL,
  provider_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
  error_code VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attempted_at DATETIME NULL,
  UNIQUE KEY uq_wa_notice (notice_id),
  UNIQUE KEY uq_wa_provider (provider_id),
  KEY ix_wa_queue (state,id),
  KEY ix_wa_user (recipient_uuid,state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS whatsapp_inbox (
  event_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
