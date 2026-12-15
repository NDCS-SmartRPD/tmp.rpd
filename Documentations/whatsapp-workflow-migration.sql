-- Apply AFTER whatsapp-migration.sql in a backed-up MySQL 8 TEST schema.
-- Run this versioned migration once. ALTER statements are deliberately not silently repeatable.
-- All participating case, membership, status, alert and WhatsApp tables MUST use InnoDB.
ALTER TABLE whatsapp_outbox MODIFY notice_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 ADD event_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 ADD UNIQUE KEY uq_wa_event_recipient (event_id,recipient_uuid);
ALTER TABLE whatsapp_inbox ADD actor_uuid VARCHAR(255) NULL,
 ADD command_text VARCHAR(500) NULL, ADD processed_at DATETIME NULL;

CREATE TABLE whatsapp_events (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 case_int_id BIGINT UNSIGNED NOT NULL,
 kind VARCHAR(80) NOT NULL,
 reply_text VARCHAR(1000) NULL,
 reply_until DATETIME NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE whatsapp_commands (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 actor_uuid VARCHAR(255) NOT NULL,
 payload JSON NOT NULL,
 expires_at DATETIME NOT NULL,
 used_at DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE whatsapp_handovers (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 case_int_id BIGINT UNSIGNED NOT NULL,
 sender_uuid VARCHAR(255) NOT NULL,
 recipient_uuid VARCHAR(255) NOT NULL,
 task VARCHAR(32) NOT NULL,
 state ENUM('requested','accepted','declined','cancelled') NOT NULL DEFAULT 'requested',
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_at DATETIME NULL,
 KEY ix_wa_handover_case(case_int_id,state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE whatsapp_operations (
 id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 actor_uuid VARCHAR(255) NOT NULL,
 request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 result JSON NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE whatsapp_changes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 case_int_id BIGINT UNSIGNED NOT NULL,
 user_uuid VARCHAR(255) NULL,
 new_status VARCHAR(100) NULL,
 kind ENUM('member','status') NOT NULL,
 processed_at DATETIME NULL,
 KEY ix_wa_changes(processed_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE whatsapp_status_snapshot (
 case_int_id BIGINT UNSIGNED PRIMARY KEY,
 new_status VARCHAR(100) NULL
) ENGINE=InnoDB;
-- Seed current status to avoid treating the first unchanged save as a new status.
INSERT INTO whatsapp_status_snapshot SELECT d.case_int_id,d.new_status
 FROM additional_case_details d WHERE d.id=(SELECT MAX(d2.id) FROM additional_case_details d2 WHERE d2.case_int_id=d.case_int_id);

DELIMITER $$
CREATE TRIGGER whatsapp_member_added AFTER INSERT ON case_members FOR EACH ROW
BEGIN
 IF NEW.role IN ('coowner','user') THEN
  INSERT INTO whatsapp_changes(case_int_id,user_uuid,kind) VALUES(NEW.case_int_id,NEW.uuid,'member');
 END IF;
END$$
CREATE TRIGGER whatsapp_member_changed AFTER UPDATE ON case_members FOR EACH ROW
BEGIN
 IF NEW.role IN ('coowner','user') AND (NEW.uuid<>OLD.uuid OR NEW.case_int_id<>OLD.case_int_id OR OLD.role NOT IN ('coowner','user')) THEN
  INSERT INTO whatsapp_changes(case_int_id,user_uuid,kind) VALUES(NEW.case_int_id,NEW.uuid,'member');
 END IF;
END$$
CREATE TRIGGER whatsapp_status_inserted AFTER INSERT ON additional_case_details FOR EACH ROW
BEGIN
 INSERT INTO whatsapp_changes(case_int_id,new_status,kind) VALUES(NEW.case_int_id,NEW.new_status,'status');
END$$
CREATE TRIGGER whatsapp_status_updated AFTER UPDATE ON additional_case_details FOR EACH ROW
BEGIN
 IF NOT (OLD.new_status <=> NEW.new_status) THEN
  INSERT INTO whatsapp_changes(case_int_id,new_status,kind) VALUES(NEW.case_int_id,NEW.new_status,'status');
 END IF;
END$$
-- A rejected association cannot be silently re-granted by an old web/desktop client.
CREATE TRIGGER whatsapp_member_guard BEFORE INSERT ON case_members FOR EACH ROW
BEGIN
 DECLARE rejection_state VARCHAR(16) DEFAULT NULL;
 DECLARE CONTINUE HANDLER FOR NOT FOUND SET rejection_state=NULL;
 -- A locking read sees concurrent committed rejections, not an older transaction snapshot.
 SELECT state INTO rejection_state FROM whatsapp_notices
 WHERE case_int_id=NEW.case_int_id AND recipient_uuid=NEW.uuid FOR SHARE;
 IF rejection_state='rejected' THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Case association was rejected; access cannot be re-granted';
 END IF;
END$$
CREATE TRIGGER whatsapp_member_update_guard BEFORE UPDATE ON case_members FOR EACH ROW
BEGIN
 DECLARE rejection_state VARCHAR(16) DEFAULT NULL;
 DECLARE CONTINUE HANDLER FOR NOT FOUND SET rejection_state=NULL;
 SELECT state INTO rejection_state FROM whatsapp_notices
 WHERE case_int_id=NEW.case_int_id AND recipient_uuid=NEW.uuid FOR SHARE;
 IF rejection_state='rejected' THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Case association was rejected; access cannot be re-granted';
 END IF;
END$$
DELIMITER ;
