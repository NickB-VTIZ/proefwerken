-- 002: klassen en periodes (v1.1.0)
-- Een leerkracht duidt bij uploaden de klas(sen) aan; leerjaar en richting worden daaruit afgeleid.

CREATE TABLE classes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  grade_id INT UNSIGNED NULL,
  stream_id INT UNSIGNED NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_classes_name (name),
  CONSTRAINT fk_class_grade FOREIGN KEY (grade_id) REFERENCES grades(id) ON DELETE SET NULL,
  CONSTRAINT fk_class_stream FOREIGN KEY (stream_id) REFERENCES streams(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE material_classes (
  material_id INT UNSIGNED NOT NULL,
  class_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (material_id, class_id),
  KEY idx_mc_class (class_id),
  CONSTRAINT fk_mcl_mat FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE,
  CONSTRAINT fk_mcl_class FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE periods (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_periods_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE materials ADD COLUMN period_id INT UNSIGNED NULL AFTER school_year_id;
ALTER TABLE materials ADD KEY idx_mat_period (period_id);
ALTER TABLE materials ADD CONSTRAINT fk_mat_period FOREIGN KEY (period_id) REFERENCES periods(id) ON DELETE SET NULL;

INSERT INTO periods (name, sort_order) VALUES
  ('Trimester 1', 1), ('Trimester 2', 2), ('Trimester 3', 3), ('Herexamen', 4), ('Doorlopend', 5);
