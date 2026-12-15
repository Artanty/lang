-- lang — MySQL 5.7 schema (spec/04-database.md is the contract)
CREATE TABLE IF NOT EXISTS languages (
  code       VARCHAR(16)  NOT NULL,
  name       VARCHAR(64)  NOT NULL,
  targets    TEXT         NOT NULL,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                            ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS translations (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source_lang     VARCHAR(16)  NOT NULL,
  target_lang     VARCHAR(16)  NOT NULL,
  source_text     TEXT         NOT NULL,
  translated_text TEXT         NOT NULL,
  alternatives    TEXT         NULL,
  detected_lang   VARCHAR(16)  NULL,
  engine          VARCHAR(32)  NOT NULL DEFAULT 'libretranslate',
  from_cache      TINYINT(1)   NOT NULL DEFAULT 0,
  cache_key       CHAR(64)     NOT NULL,
  duration_ms     INT UNSIGNED NOT NULL DEFAULT 0,
  favorite        TINYINT(1)   NOT NULL DEFAULT 0,
  origin_url      VARCHAR(512) NULL,
  PRIMARY KEY (id),
  KEY idx_cache (cache_key),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- NOTE: app.py --init-db splits this file on every semicolon, so a comment
-- must never contain one.
-- topics: user-named groups of words, a word may sit in several topics
CREATE TABLE IF NOT EXISTS topics (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  name       VARCHAR(128) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS topic_words (
  topic_id       BIGINT UNSIGNED NOT NULL,
  translation_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (topic_id, translation_id),
  KEY idx_translation (translation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- images: pasted screenshots attached to a word (translation_id) or to a
-- topic (topic_id). The blobs live here because the deploy has no disk.
CREATE TABLE IF NOT EXISTS images (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  translation_id BIGINT UNSIGNED NULL,
  topic_id       BIGINT UNSIGNED NULL,
  mime           VARCHAR(32)  NOT NULL,
  size           INT UNSIGNED NOT NULL,
  data           MEDIUMBLOB  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_translation (translation_id),
  KEY idx_topic (topic_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
