-- MCU operations console: MySQL schema (store.type = "mysql")
CREATE DATABASE IF NOT EXISTS mcu_console CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE mcu_console;

-- Conference groups: org-unit tree (auto = generated from LDAP OU) plus groups operators create
CREATE TABLE IF NOT EXISTS conf_groups (
  id         VARCHAR(255) NOT NULL PRIMARY KEY,
  parent_id  VARCHAR(255) NULL,
  name       VARCHAR(200) NOT NULL,
  auto       TINYINT(1)   NOT NULL DEFAULT 0,
  sort       INT          NOT NULL DEFAULT 0,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_parent (parent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Members are MCU accounts (directory entries), identified per MCU
CREATE TABLE IF NOT EXISTS group_members (
  group_id VARCHAR(255) NOT NULL,
  mcu_id   VARCHAR(64)  NOT NULL,
  number   VARCHAR(64)  NOT NULL,
  PRIMARY KEY (group_id, mcu_id, number),
  CONSTRAINT fk_member_group FOREIGN KEY (group_id) REFERENCES conf_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Every operator action sent to an MCU, with its outcome
CREATE TABLE IF NOT EXISTS audit_log (
  id      CHAR(36)     NOT NULL PRIMARY KEY,
  at      DATETIME(3)  NOT NULL,
  user    VARCHAR(100) NULL,
  mcu_id  VARCHAR(64)  NULL,
  conf_id VARCHAR(64)  NULL,
  action  VARCHAR(64)  NOT NULL,
  detail  JSON         NULL,
  ok      TINYINT(1)   NOT NULL,
  error   TEXT         NULL,
  KEY idx_at (at),
  KEY idx_conf (mcu_id, conf_id, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
