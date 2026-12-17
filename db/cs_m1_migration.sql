-- AI 客服系统 M1 建表（2026-12-17 罗总拍板，随 V2.0 2027-01-10 上线）
-- 应用方式：隧道/服务器可用时执行；幂等（IF NOT EXISTS）

CREATE TABLE IF NOT EXISTS cs_threads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  anon_key VARCHAR(64) NULL,
  offer_id VARCHAR(32) NULL,
  member_id VARCHAR(64) NULL,
  source ENUM('product','support') NOT NULL,
  status ENUM('open','resolved','ticketed') NOT NULL DEFAULT 'open',
  agent_online TINYINT(1) NOT NULL DEFAULT 0,
  last_message_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_cs_threads_user (user_id, updated_at),
  INDEX ix_cs_threads_anon (anon_key),
  INDEX ix_cs_threads_offer (offer_id)
);

CREATE TABLE IF NOT EXISTS cs_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  thread_id BIGINT UNSIGNED NOT NULL,
  role ENUM('buyer','ai','agent','system') NOT NULL,
  intent VARCHAR(16) NULL,
  content TEXT NOT NULL,
  payload JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_cs_msg_thread (thread_id, created_at)
);

CREATE TABLE IF NOT EXISTS cs_tickets (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ticket_no VARCHAR(20) NOT NULL,
  thread_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  anon_key VARCHAR(64) NULL,
  type ENUM('verify','handoff','message') NOT NULL,
  offer_id VARCHAR(32) NULL,
  member_id VARCHAR(64) NULL,
  order_id VARCHAR(32) NULL,
  thread_ref_id BIGINT UNSIGNED NULL,
  question TEXT NOT NULL,
  summary VARCHAR(255) NOT NULL,
  ai_draft TEXT NULL,
  context JSON NULL,
  contact_whatsapp VARCHAR(32) NULL,
  contact_email VARCHAR(128) NULL,
  notify_channel ENUM('site','email','whatsapp') NOT NULL DEFAULT 'site',
  whatsapp_consent TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('pending_platform','pending_buyer','verifying','answered','resolved') NOT NULL DEFAULT 'pending_platform',
  internal_status VARCHAR(32) NULL,
  agent_note TEXT NULL,
  replied_by BIGINT UNSIGNED NULL,
  replied_at TIMESTAMP NULL,
  sla_due TIMESTAMP NOT NULL,
  resolved_by_buyer TINYINT(1) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE INDEX uq_cs_ticket_no (ticket_no),
  INDEX ix_cs_ticket_status (status, sla_due),
  INDEX ix_cs_ticket_thread (thread_id),
  INDEX ix_cs_ticket_user (user_id)
);

CREATE TABLE IF NOT EXISTS cs_faq (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  category VARCHAR(64) NOT NULL,
  offer_id VARCHAR(32) NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  source_ticket BIGINT UNSIGNED NULL,
  hit_count INT NOT NULL DEFAULT 0,
  status ENUM('review','active') NOT NULL DEFAULT 'review',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_cs_faq_cat (category, status)
);
