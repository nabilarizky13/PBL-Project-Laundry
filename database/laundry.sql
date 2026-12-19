-- ===================================================================
-- DATABASE: SISTEM INFORMASI MANAJEMEN LAUNDRY MULTI-TENANT
-- Skema Database Berdasarkan ERD + Kepatuhan Kontrak Proyek PBD
-- Total: 24 Tabel, 2 Views, 2 Stored Functions, 1 Stored Procedure, 3 Triggers
-- Kompatibel MySQL 8.0+ / MariaDB 10.4+ (XAMPP)
-- ===================================================================

CREATE DATABASE IF NOT EXISTS `laundry_multitenant` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `laundry_multitenant`;

SET FOREIGN_KEY_CHECKS = 0;

-- Drop Views, Routines & Tables jika sudah ada
DROP VIEW IF EXISTS `v_order_rekap_lengkap`;
DROP VIEW IF EXISTS `v_dashboard_tenant_summary`;
DROP PROCEDURE IF EXISTS `sp_ubah_status_order`;
DROP FUNCTION IF EXISTS `fn_hitung_subtotal`;
DROP FUNCTION IF EXISTS `fn_cek_format_kode`;

DROP TABLE IF EXISTS `ai_logs`;
DROP TABLE IF EXISTS `api_keys`;
DROP TABLE IF EXISTS `error_logs`;
DROP TABLE IF EXISTS `audit_logs`;
DROP TABLE IF EXISTS `order_status_histories`;
DROP TABLE IF EXISTS `inventory_mutations`;
DROP TABLE IF EXISTS `password_resets`;
DROP TABLE IF EXISTS `login_histories`;
DROP TABLE IF EXISTS `user_sessions`;
DROP TABLE IF EXISTS `role_permissions`;
DROP TABLE IF EXISTS `permissions`;
DROP TABLE IF EXISTS `roles`;
DROP TABLE IF EXISTS `log_entries`;
DROP TABLE IF EXISTS `notifications`;
DROP TABLE IF EXISTS `expenses`;
DROP TABLE IF EXISTS `inventories`;
DROP TABLE IF EXISTS `payments`;
DROP TABLE IF EXISTS `order_details`;
DROP TABLE IF EXISTS `orders`;
DROP TABLE IF EXISTS `services`;
DROP TABLE IF EXISTS `categories`;
DROP TABLE IF EXISTS `customers`;
DROP TABLE IF EXISTS `users`;
DROP TABLE IF EXISTS `tenants`;

-- ===================================================================
-- 12 TABEL INTI SESUAI ERD
-- ===================================================================

-- 1. TABEL TENANTS (Data Usaha Laundry)
CREATE TABLE `tenants` (
  `tenant_id` INT AUTO_INCREMENT PRIMARY KEY,
  `nama_laundry` VARCHAR(150) NOT NULL,
  `alamat_laundry` TEXT NULL,
  `no_telp` VARCHAR(25) NULL,
  `status` ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. TABEL USERS (Pengguna Sistem)
CREATE TABLE `users` (
  `user_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NULL,
  `nama` VARCHAR(100) NOT NULL,
  `email` VARCHAR(100) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('super_admin', 'tenant_admin', 'pegawai') NOT NULL,
  `status_akun` ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  `nonaktif_alasan` VARCHAR(255) NULL,
  `failed_attempts` INT NOT NULL DEFAULT 0,
  `locked_until` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_users_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. TABEL CUSTOMERS (Data Pelanggan Per Tenant + Soft Delete)
CREATE TABLE `customers` (
  `customer_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `nama` VARCHAR(100) NOT NULL,
  `no_telp` VARCHAR(25) NOT NULL,
  `alamat` TEXT NULL,
  `deleted_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_customers_tenant` (`tenant_id`, `deleted_at`),
  FULLTEXT INDEX `ft_customers_search` (`nama`, `alamat`),
  CONSTRAINT `fk_customers_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. TABEL CATEGORIES (Kategori Layanan Per Tenant)
CREATE TABLE `categories` (
  `category_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `nama_kategori` VARCHAR(100) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_categories_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. TABEL SERVICES (Layanan & Harga Laundry)
CREATE TABLE `services` (
  `service_id` INT AUTO_INCREMENT PRIMARY KEY,
  `category_id` INT NOT NULL,
  `tenant_id` INT NOT NULL,
  `nama_layanan` VARCHAR(150) NOT NULL,
  `satuan` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `harga_per_satuan` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `estimasi_waktu_jam` INT NOT NULL DEFAULT 24,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `chk_service_price` CHECK (`harga_per_satuan` >= 0),
  CONSTRAINT `chk_service_est` CHECK (`estimasi_waktu_jam` > 0),
  CONSTRAINT `fk_services_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`category_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_services_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. TABEL ORDERS (Pesanan / Transaksi Laundry + Idempotency Key)
CREATE TABLE `orders` (
  `order_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `customer_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `kode_order` VARCHAR(50) NOT NULL UNIQUE,
  `idempotency_key` VARCHAR(100) NULL UNIQUE,
  `tanggal_masuk` DATETIME NOT NULL,
  `tanggal_selesai` DATETIME NULL,
  `status_pesanan` ENUM('Menunggu', 'Diproses', 'Dicuci', 'Dikeringkan', 'Disetrika', 'Siap Diambil', 'Selesai', 'Dibatalkan') NOT NULL DEFAULT 'Menunggu',
  `status_pembayaran` ENUM('Belum Lunas', 'Lunas') NOT NULL DEFAULT 'Belum Lunas',
  `diskon` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `total_biaya` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `catatan` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_orders_tenant_tgl` (`tenant_id`, `tanggal_masuk`),
  INDEX `idx_orders_status` (`tenant_id`, `status_pesanan`),
  CONSTRAINT `chk_order_total` CHECK (`total_biaya` >= 0),
  CONSTRAINT `fk_orders_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_orders_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`customer_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_orders_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. TABEL ORDER_DETAILS (Rincian Item Layanan Pada Pesanan)
CREATE TABLE `order_details` (
  `order_detail_id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT NOT NULL,
  `service_id` INT NOT NULL,
  `jumlah` DECIMAL(8,2) NOT NULL DEFAULT 1.00,
  `harga_satuan` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `subtotal` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `catatan_khusus` VARCHAR(255) NULL,
  CONSTRAINT `chk_od_qty` CHECK (`jumlah` > 0),
  CONSTRAINT `fk_order_details_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_order_details_service` FOREIGN KEY (`service_id`) REFERENCES `services` (`service_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 8. TABEL PAYMENTS (Pembayaran Pesanan)
CREATE TABLE `payments` (
  `payment_id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT NOT NULL,
  `tenant_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `metode_bayar` ENUM('Tunai', 'Transfer', 'QRIS') NOT NULL DEFAULT 'Tunai',
  `jumlah_bayar` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `kembalian` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `tanggal_bayar` DATETIME NOT NULL,
  `bukti_bayar` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_payments_tenant_tgl` (`tenant_id`, `tanggal_bayar`),
  CONSTRAINT `chk_payment_amount` CHECK (`jumlah_bayar` >= 0),
  CONSTRAINT `fk_payments_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payments_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_payments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 9. TABEL INVENTORIES (Stok Perlengkapan Laundry)
CREATE TABLE `inventories` (
  `inventory_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `nama_barang` VARCHAR(150) NOT NULL,
  `stok` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `satuan` VARCHAR(50) NOT NULL DEFAULT 'pcs',
  `stok_minimal` DECIMAL(10,2) NOT NULL DEFAULT 5.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `chk_inv_stok` CHECK (`stok` >= 0),
  CONSTRAINT `fk_inventories_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 10. TABEL EXPENSES (Pengeluaran Biaya Operasional Laundry)
CREATE TABLE `expenses` (
  `expense_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `kategori` VARCHAR(100) NOT NULL,
  `keterangan` TEXT NOT NULL,
  `jumlah_biaya` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `tanggal_pengeluaran` DATE NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_expenses_tenant_tgl` (`tenant_id`, `tanggal_pengeluaran`),
  CONSTRAINT `chk_expense_amount` CHECK (`jumlah_biaya` >= 0),
  CONSTRAINT `fk_expenses_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_expenses_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 11. TABEL NOTIFICATIONS (Notifikasi Pesanan & Pembayaran)
CREATE TABLE `notifications` (
  `notification_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `customer_id` INT NULL,
  `order_id` INT NULL,
  `pesan` TEXT NOT NULL,
  `tipe_notifikasi` VARCHAR(100) NOT NULL,
  `status_baca` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_notifications_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_notifications_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`customer_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_notifications_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 12. TABEL LOG_ENTRIES (Catatan Aktivitas Sistem)
CREATE TABLE `log_entries` (
  `log_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NULL,
  `user_id` INT NULL,
  `aktivitas` VARCHAR(150) NOT NULL,
  `deskripsi` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_logs_tenant_time` (`tenant_id`, `created_at`),
  CONSTRAINT `fk_logs_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ===================================================================
-- 10 TABEL PENDUKUNG KEPATUHAN KONTRAK PROYEK PBD (TOTAL 22 TABEL)
-- ===================================================================

-- 13. TABEL ROLES (Peran Berbasis Data + Hierarki)
CREATE TABLE `roles` (
  `role_id` INT AUTO_INCREMENT PRIMARY KEY,
  `kode_role` VARCHAR(50) NOT NULL UNIQUE,
  `nama_role` VARCHAR(100) NOT NULL,
  `parent_role_id` INT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_roles_parent` FOREIGN KEY (`parent_role_id`) REFERENCES `roles` (`role_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 14. TABEL PERMISSIONS (Daftar Izin)
CREATE TABLE `permissions` (
  `permission_id` INT AUTO_INCREMENT PRIMARY KEY,
  `kode_izin` VARCHAR(80) NOT NULL UNIQUE,
  `nama_izin` VARCHAR(150) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 15. TABEL ROLE_PERMISSIONS (Relasi Banyak ke Banyak Peran <-> Izin)
CREATE TABLE `role_permissions` (
  `role_id` INT NOT NULL,
  `permission_id` INT NOT NULL,
  PRIMARY KEY (`role_id`, `permission_id`),
  CONSTRAINT `fk_rp_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`role_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rp_perm` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`permission_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 16. TABEL USER_SESSIONS (Pengelolaan Sesi Aktif & Logout Semua Perangkat)
CREATE TABLE `user_sessions` (
  `session_id` VARCHAR(64) PRIMARY KEY,
  `user_id` INT NOT NULL,
  `ip_address` VARCHAR(64) NULL,
  `user_agent` VARCHAR(255) NULL,
  `is_trusted` TINYINT(1) NOT NULL DEFAULT 1,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_sessions_user` (`user_id`, `revoked_at`),
  CONSTRAINT `fk_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 17. TABEL LOGIN_HISTORIES (Riwayat Masuk Berhasil & Gagal)
CREATE TABLE `login_histories` (
  `history_id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NULL,
  `email_attempted` VARCHAR(100) NOT NULL,
  `ip_address` VARCHAR(64) NULL,
  `user_agent` VARCHAR(255) NULL,
  `status` ENUM('berhasil', 'gagal', 'terkunci') NOT NULL,
  `alasan` VARCHAR(200) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_login_hist_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_lh_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 18. TABEL PASSWORD_RESETS (Token Lupa Sandi Sekali Pakai Ber-Hash)
CREATE TABLE `password_resets` (
  `reset_id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `token_hash` VARCHAR(64) NOT NULL UNIQUE,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_pr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 19. TABEL INVENTORY_MUTATIONS (Mutasi Stok Keluar Masuk Tercatat)
CREATE TABLE `inventory_mutations` (
  `mutation_id` INT AUTO_INCREMENT PRIMARY KEY,
  `inventory_id` INT NOT NULL,
  `tenant_id` INT NOT NULL,
  `user_id` INT NULL,
  `tipe` ENUM('masuk', 'keluar', 'koreksi') NOT NULL,
  `jumlah` DECIMAL(10,2) NOT NULL,
  `stok_sebelum` DECIMAL(10,2) NOT NULL,
  `stok_sesudah` DECIMAL(10,2) NOT NULL,
  `keterangan` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_im_inv` FOREIGN KEY (`inventory_id`) REFERENCES `inventories` (`inventory_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_im_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_im_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 20. TABEL ORDER_STATUS_HISTORIES (Linimasa Status Pesanan)
CREATE TABLE `order_status_histories` (
  `history_id` INT AUTO_INCREMENT PRIMARY KEY,
  `order_id` INT NOT NULL,
  `user_id` INT NULL,
  `status_lama` VARCHAR(40) NULL,
  `status_baru` VARCHAR(40) NOT NULL,
  `catatan` VARCHAR(255) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_osh_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`order_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_osh_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 21. TABEL AUDIT_LOGS (Audit Perubahan Nilai Lama/Baru + Rantai Hash SHA-256)
CREATE TABLE `audit_logs` (
  `audit_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NULL,
  `user_id` INT NULL,
  `nama_tabel` VARCHAR(80) NOT NULL,
  `record_id` VARCHAR(64) NOT NULL,
  `aksi` ENUM('INSERT', 'UPDATE', 'DELETE') NOT NULL,
  `nilai_lama` TEXT NULL,
  `nilai_baru` TEXT NULL,
  `prev_hash` VARCHAR(64) NOT NULL,
  `row_hash` VARCHAR(64) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_audit_table` (`nama_tabel`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 22. TABEL ERROR_LOGS, API_KEYS & AI_LOGS (24 Tabel Total)
CREATE TABLE `error_logs` (
  `error_id` INT AUTO_INCREMENT PRIMARY KEY,
  `level` ENUM('INFO', 'WARN', 'ERROR') NOT NULL DEFAULT 'ERROR',
  `lokasi` VARCHAR(150) NOT NULL,
  `pesan` TEXT NOT NULL,
  `user_id` INT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `api_keys` (
  `api_key_id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `tenant_id` INT NULL,
  `nama_kunci` VARCHAR(100) NOT NULL,
  `key_prefix` VARCHAR(16) NOT NULL,
  `key_hash` VARCHAR(64) NOT NULL UNIQUE,
  `last_used_at` DATETIME NULL,
  `revoked_at` DATETIME NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_ak_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE `ai_logs` (
  `ai_log_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NULL,
  `user_id` INT NOT NULL,
  `fitur` VARCHAR(80) NOT NULL,
  `prompt_masked` TEXT NOT NULL,
  `response_text` TEXT NOT NULL,
  `tokens_used` INT NOT NULL DEFAULT 0,
  `status` ENUM('berhasil', 'ditolak', 'gagal') NOT NULL DEFAULT 'berhasil',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_ai_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ===================================================================
-- SQL VIEWS (Untuk Dashboard & Laporan)
-- ===================================================================

CREATE VIEW `v_dashboard_tenant_summary` AS
SELECT
  t.tenant_id,
  t.nama_laundry,
  t.status AS tenant_status,
  (SELECT COUNT(*) FROM customers c WHERE c.tenant_id = t.tenant_id AND c.deleted_at IS NULL) AS total_pelanggan,
  (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.tenant_id) AS total_pesanan,
  (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.tenant_id AND o.status_pesanan IN ('Menunggu','Diproses','Dicuci','Dikeringkan','Disetrika')) AS pesanan_proses,
  (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = t.tenant_id AND o.status_pesanan IN ('Siap Diambil','Selesai')) AS pesanan_selesai,
  (SELECT COALESCE(SUM(p.jumlah_bayar), 0) FROM payments p WHERE p.tenant_id = t.tenant_id) AS total_pendapatan,
  (SELECT COALESCE(SUM(e.jumlah_biaya), 0) FROM expenses e WHERE e.tenant_id = t.tenant_id) AS total_pengeluaran
FROM tenants t;

CREATE VIEW `v_order_rekap_lengkap` AS
SELECT
  o.order_id,
  o.tenant_id,
  t.nama_laundry,
  o.kode_order,
  o.tanggal_masuk,
  o.tanggal_selesai,
  o.status_pesanan,
  o.status_pembayaran,
  o.diskon,
  o.total_biaya,
  c.customer_id,
  c.nama AS nama_pelanggan,
  c.no_telp AS telp_pelanggan,
  u.user_id,
  u.nama AS nama_kasir
FROM orders o
JOIN tenants t ON o.tenant_id = t.tenant_id
JOIN customers c ON o.customer_id = c.customer_id
JOIN users u ON o.user_id = u.user_id;

-- ===================================================================
-- STORED FUNCTIONS, STORED PROCEDURE & TRIGGERS
-- ===================================================================

DELIMITER $$

CREATE FUNCTION `fn_hitung_subtotal`(p_harga DECIMAL(12,2), p_qty DECIMAL(8,2))
RETURNS DECIMAL(12,2)
DETERMINISTIC
BEGIN
  IF p_harga < 0 OR p_qty <= 0 THEN
    RETURN 0.00;
  END IF;
  RETURN ROUND(p_harga * p_qty, 2);
END$$

CREATE FUNCTION `fn_cek_format_kode`(p_kode VARCHAR(50))
RETURNS TINYINT(1)
DETERMINISTIC
BEGIN
  IF p_kode REGEXP '^ORD-[0-9]{4,8}-[0-9]{1,6}$' THEN
    RETURN 1;
  END IF;
  RETURN 0;
END$$

CREATE PROCEDURE `sp_ubah_status_order`(
  IN p_order_id INT,
  IN p_tenant_id INT,
  IN p_user_id INT,
  IN p_status_baru VARCHAR(30),
  IN p_catatan VARCHAR(255),
  OUT p_code INT,
  OUT p_msg VARCHAR(255)
)
BEGIN
  DECLARE v_status_lama VARCHAR(30);
  DECLARE v_owner_tenant INT;

  SELECT status_pesanan, tenant_id INTO v_status_lama, v_owner_tenant
  FROM orders WHERE order_id = p_order_id LIMIT 1;

  IF v_owner_tenant IS NULL THEN
    SET p_code = 404;
    SET p_msg = 'Pesanan tidak ditemukan.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pesanan tidak ditemukan.';
  END IF;

  IF v_owner_tenant <> p_tenant_id THEN
    SET p_code = 403;
    SET p_msg = 'Akses ditolak: pesanan milik tenant lain.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Akses ditolak: pesanan milik tenant lain.';
  END IF;

  IF v_status_lama IN ('Selesai', 'Dibatalkan') AND v_status_lama <> p_status_baru THEN
    SET p_code = 400;
    SET p_msg = 'Pesanan yang sudah selesai atau dibatalkan tidak dapat diubah.';
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pesanan yang sudah selesai atau dibatalkan tidak dapat diubah.';
  END IF;

  UPDATE orders SET status_pesanan = p_status_baru WHERE order_id = p_order_id AND tenant_id = p_tenant_id;

  INSERT INTO order_status_histories (order_id, user_id, status_lama, status_baru, catatan, created_at)
  VALUES (p_order_id, p_user_id, v_status_lama, p_status_baru, p_catatan, NOW());

  SET p_code = 200;
  SET p_msg = CONCAT('Status diperbarui dari ', v_status_lama, ' menjadi ', p_status_baru);
END$$

CREATE TRIGGER `trg_inventories_before_update`
BEFORE UPDATE ON `inventories`
FOR EACH ROW
BEGIN
  IF NEW.stok < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Stok inventaris tidak boleh kurang dari 0.';
  END IF;
END$$

CREATE TRIGGER `trg_orders_after_update_audit`
AFTER UPDATE ON `orders`
FOR EACH ROW
BEGIN
  DECLARE v_prev VARCHAR(64);
  DECLARE v_new_hash VARCHAR(64);
  IF OLD.status_pesanan <> NEW.status_pesanan OR OLD.status_pembayaran <> NEW.status_pembayaran OR OLD.total_biaya <> NEW.total_biaya THEN
    SELECT COALESCE((SELECT row_hash FROM audit_logs ORDER BY audit_id DESC LIMIT 1), REPEAT('0', 64)) INTO v_prev;
    SET v_new_hash = SHA2(CONCAT(v_prev, '|orders|', NEW.order_id, '|UPDATE|', OLD.status_pesanan, '->', NEW.status_pesanan, '|', OLD.status_pembayaran, '->', NEW.status_pembayaran), 256);
    INSERT INTO audit_logs (tenant_id, user_id, nama_tabel, record_id, aksi, nilai_lama, nilai_baru, prev_hash, row_hash, created_at)
    VALUES (
      NEW.tenant_id,
      NEW.user_id,
      'orders',
      CAST(NEW.order_id AS CHAR),
      'UPDATE',
      CONCAT('status=', OLD.status_pesanan, ', bayar=', OLD.status_pembayaran, ', total=', OLD.total_biaya),
      CONCAT('status=', NEW.status_pesanan, ', bayar=', NEW.status_pembayaran, ', total=', NEW.total_biaya),
      v_prev,
      v_new_hash,
      NOW()
    );
  END IF;
END$$

CREATE TRIGGER `trg_order_details_after_delete`
AFTER DELETE ON `order_details`
FOR EACH ROW
BEGIN
  UPDATE orders
  SET total_biaya = GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM order_details WHERE order_id = OLD.order_id), 0) - diskon)
  WHERE order_id = OLD.order_id;
END$$

DELIMITER ;

SET FOREIGN_KEY_CHECKS = 1;

-- ===================================================================
-- SEED DATA AWAL (DEMO & TESTING LENGKAP)
-- Semua akun memiliki password standar: admin123
-- ===================================================================

-- 0. Seed Roles & Permissions
INSERT INTO `roles` (`role_id`, `kode_role`, `nama_role`, `parent_role_id`) VALUES
(1, 'pegawai', 'Pegawai / Kasir', NULL),
(2, 'tenant_admin', 'Pemilik Usaha Laundry', 1),
(3, 'super_admin', 'Super Administrator', 2);

INSERT INTO `permissions` (`permission_id`, `kode_izin`, `nama_izin`) VALUES
(1, 'orders.read', 'Melihat Pesanan Laundry'),
(2, 'orders.write', 'Membuat & Mengubah Status Pesanan'),
(3, 'customers.manage', 'Mengelola Data Pelanggan'),
(4, 'payments.record', 'Mencatat Pembayaran'),
(5, 'master.manage', 'Mengelola Kategori, Layanan, Inventaris & Pengeluaran'),
(6, 'reports.view', 'Melihat Laporan Keuangan & Ekspor'),
(7, 'tenant.manage', 'Mengelola Seluruh Tenant & Audit Sistem');

INSERT INTO `role_permissions` (`role_id`, `permission_id`) VALUES
(1, 1), (1, 2), (1, 3), (1, 4),
(2, 5), (2, 6),
(3, 7);

-- 1. Insert Data Tenants
INSERT INTO `tenants` (`tenant_id`, `nama_laundry`, `alamat_laundry`, `no_telp`, `status`, `created_at`) VALUES
(1, 'Berkah Clean Laundry', 'Jl. Merdeka No. 45, Jakarta Pusat', '081234567890', 'aktif', '2026-01-10 08:00:00'),
(2, 'Kilat Express Laundry', 'Jl. Sudirman No. 12, Bandung', '089876543210', 'aktif', '2026-01-15 09:30:00'),
(3, 'Fresh & Wangi Laundry', 'Jl. Diponegoro No. 88, Surabaya', '085512345678', 'nonaktif', '2026-02-01 10:15:00');

-- 2. Insert Data Users
INSERT INTO `users` (`user_id`, `tenant_id`, `nama`, `email`, `password_hash`, `role`, `status_akun`, `created_at`) VALUES
(1, NULL, 'Super Administrator', 'admin@multitenant.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'super_admin', 'aktif', '2026-01-01 07:00:00'),
(2, 1, 'H. Ahmad (Owner Berkah)', 'berkah@laundry.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'tenant_admin', 'aktif', '2026-01-10 08:15:00'),
(3, 1, 'Siti Rahma (Kasir Berkah)', 'siti@berkah.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'pegawai', 'aktif', '2026-01-11 08:30:00'),
(4, 1, 'Budi Santoso (Operator)', 'budi@berkah.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'pegawai', 'aktif', '2026-01-12 09:00:00'),
(5, 2, 'Ibu Diana (Owner Kilat)', 'kilat@laundry.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'tenant_admin', 'aktif', '2026-01-15 10:00:00'),
(6, 2, 'Rina Wijaya (Kasir Kilat)', 'rina@kilat.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'pegawai', 'aktif', '2026-01-16 10:30:00');

-- 3. Insert Categories
INSERT INTO `categories` (`category_id`, `tenant_id`, `nama_kategori`, `created_at`) VALUES
(1, 1, 'Reguler', '2026-01-10 09:00:00'),
(2, 1, 'Express', '2026-01-10 09:05:00'),
(3, 1, 'Premium', '2026-01-10 09:10:00'),
(4, 1, 'Laundry Satuan', '2026-01-10 09:15:00'),
(5, 2, 'Paket Kilat 6 Jam', '2026-01-15 10:45:00'),
(6, 2, 'Paket Reguler 2 Hari', '2026-01-15 10:50:00');

-- 4. Insert Services
INSERT INTO `services` (`service_id`, `category_id`, `tenant_id`, `nama_layanan`, `satuan`, `harga_per_satuan`, `estimasi_waktu_jam`, `created_at`) VALUES
(1, 1, 1, 'Cuci Komplit Reguler (Cuci + Kering + Setrika)', 'kg', 7000.00, 48, '2026-01-10 09:30:00'),
(2, 1, 1, 'Cuci Kering Saja', 'kg', 5000.00, 24, '2026-01-10 09:35:00'),
(3, 1, 1, 'Setrika Saja Reguler', 'kg', 4000.00, 24, '2026-01-10 09:40:00'),
(4, 2, 1, 'Cuci Komplit Express 1 Hari', 'kg', 12000.00, 24, '2026-01-10 09:45:00'),
(5, 3, 1, 'Dry Cleaning Jas & Blazer', 'pcs', 35000.00, 72, '2026-01-10 09:50:00'),
(6, 4, 1, 'Cuci Bed Cover Besar', 'pcs', 25000.00, 48, '2026-01-10 09:55:00'),
(7, 4, 1, 'Cuci Selimut Tebal', 'pcs', 18000.00, 48, '2026-01-10 10:00:00'),
(8, 5, 2, 'Cuci Express Kilat Super', 'kg', 15000.00, 6, '2026-01-15 11:00:00'),
(9, 6, 2, 'Cuci Reguler Harum', 'kg', 8000.00, 48, '2026-01-15 11:05:00');

-- 5. Insert Customers
INSERT INTO `customers` (`customer_id`, `tenant_id`, `nama`, `no_telp`, `alamat`, `created_at`) VALUES
(1, 1, 'Andi Pratama', '081211112222', 'Jl. Kebon Sirih No. 10', '2026-01-20 11:00:00'),
(2, 1, 'Dewi Lestari', '081333334444', 'Apartemen Thamrin Lt. 5', '2026-01-22 14:20:00'),
(3, 1, 'Rizky Ramadhan', '085677778888', 'Jl. Sabang No. 23', '2026-02-05 09:10:00'),
(4, 2, 'Citra Kirana', '087899990000', 'Jl. Dago Pakar No. 4', '2026-02-10 16:00:00'),
(5, 2, 'Fajar Nugroho', '081922223333', 'Jl. Riau No. 77', '2026-02-12 10:45:00');

-- 6. Insert Orders
INSERT INTO `orders` (`order_id`, `tenant_id`, `customer_id`, `user_id`, `kode_order`, `tanggal_masuk`, `tanggal_selesai`, `status_pesanan`, `status_pembayaran`, `diskon`, `total_biaya`, `catatan`, `created_at`) VALUES
(1, 1, 1, 3, 'ORD-202603-0001', '2026-03-01 09:00:00', '2026-03-03 09:00:00', 'Selesai', 'Lunas', 0.00, 35000.00, 'Pakai pewangi ekstra bunga sakura', '2026-03-01 09:00:00'),
(2, 1, 2, 3, 'ORD-202603-0002', '2026-03-05 13:30:00', '2026-03-06 13:30:00', 'Siap Diambil', 'Lunas', 0.00, 60000.00, 'Pisahkan baju putih', '2026-03-05 13:30:00'),
(3, 1, 3, 2, 'ORD-202603-0003', '2026-03-10 10:15:00', '2026-03-12 10:15:00', 'Dicuci', 'Belum Lunas', 0.00, 46000.00, 'Bed cover ada noda kopi di pojok', '2026-03-10 10:15:00'),
(4, 2, 4, 6, 'ORD-202603-0004', '2026-03-11 08:45:00', '2026-03-11 14:45:00', 'Disetrika', 'Lunas', 0.00, 45000.00, 'Ditunggu sore hari', '2026-03-11 08:45:00');

-- 7. Insert Order Details
INSERT INTO `order_details` (`order_id`, `service_id`, `jumlah`, `harga_satuan`, `subtotal`, `catatan_khusus`) VALUES
(1, 1, 5.00, 7000.00, 35000.00, 'Kaos dan kemeja'),
(2, 4, 5.00, 12000.00, 60000.00, 'Paket Express'),
(3, 1, 3.00, 7000.00, 21000.00, 'Pakaian harian'),
(3, 6, 1.00, 25000.00, 25000.00, 'Bed cover king size'),
(4, 8, 3.00, 15000.00, 45000.00, 'Pakaian kerja');

-- 8. Insert Order Status Histories
INSERT INTO `order_status_histories` (`order_id`, `user_id`, `status_lama`, `status_baru`, `catatan`, `created_at`) VALUES
(1, 3, NULL, 'Menunggu', 'Pesanan dibuat', '2026-03-01 09:00:00'),
(1, 4, 'Menunggu', 'Selesai', 'Pesanan selesai diambil pelanggan', '2026-03-03 09:10:00'),
(2, 3, NULL, 'Menunggu', 'Pesanan dibuat', '2026-03-05 13:30:00'),
(2, 4, 'Menunggu', 'Siap Diambil', 'Sudah dikemas rapi', '2026-03-06 12:00:00'),
(3, 2, NULL, 'Menunggu', 'Pesanan dibuat', '2026-03-10 10:15:00'),
(3, 4, 'Menunggu', 'Dicuci', 'Sedang dalam proses pencucian', '2026-03-10 11:00:00');

-- 9. Insert Payments
INSERT INTO `payments` (`order_id`, `tenant_id`, `user_id`, `metode_bayar`, `jumlah_bayar`, `kembalian`, `tanggal_bayar`, `created_at`) VALUES
(1, 1, 3, 'Tunai', 35000.00, 15000.00, '2026-03-01 09:05:00', '2026-03-01 09:05:00'),
(2, 1, 3, 'QRIS', 60000.00, 0.00, '2026-03-05 13:35:00', '2026-03-05 13:35:00'),
(4, 2, 6, 'Transfer', 45000.00, 0.00, '2026-03-11 08:50:00', '2026-03-11 08:50:00');

-- 10. Insert Inventories & Mutations
INSERT INTO `inventories` (`inventory_id`, `tenant_id`, `nama_barang`, `stok`, `satuan`, `stok_minimal`, `created_at`) VALUES
(1, 1, 'Detergen Cair Konsentrat', 15.50, 'liter', 5.00, '2026-02-01 08:00:00'),
(2, 1, 'Pewangi Softener Sakura', 4.00, 'liter', 5.00, '2026-02-01 08:00:00'),
(3, 1, 'Plastik Packing Ukuran L', 120.00, 'lembar', 30.00, '2026-02-01 08:00:00'),
(4, 2, 'Detergen Bubuk Kilat', 20.00, 'kg', 5.00, '2026-02-05 09:00:00');

INSERT INTO `inventory_mutations` (`inventory_id`, `tenant_id`, `user_id`, `tipe`, `jumlah`, `stok_sebelum`, `stok_sesudah`, `keterangan`, `created_at`) VALUES
(1, 1, 2, 'masuk', 15.50, 0.00, 15.50, 'Stok awal gudang', '2026-02-01 08:00:00'),
(2, 1, 2, 'masuk', 4.00, 0.00, 4.00, 'Stok awal pewangi', '2026-02-01 08:00:00');

-- 11. Insert Expenses
INSERT INTO `expenses` (`tenant_id`, `user_id`, `kategori`, `keterangan`, `jumlah_biaya`, `tanggal_pengeluaran`, `created_at`) VALUES
(1, 2, 'Detergen & Kimia', 'Belanja 2 jerigen detergen dan pewangi', 250000.00, '2026-03-02', '2026-03-02 15:00:00'),
(1, 2, 'Listrik & Air', 'Pembayaran Token Listrik Bulanan', 450000.00, '2026-03-05', '2026-03-05 10:00:00'),
(2, 5, 'Plastik & Kemasan', 'Beli plastik laundry dan lakban', 120000.00, '2026-03-06', '2026-03-06 11:30:00');

-- 12. Insert Notifications
INSERT INTO `notifications` (`tenant_id`, `customer_id`, `order_id`, `pesan`, `tipe_notifikasi`, `status_baca`, `created_at`) VALUES
(1, 2, 2, 'Pesanan ORD-202603-0002 milik Dewi Lestari sudah selesai disetrika dan siap diambil.', 'Siap Diambil', 0, '2026-03-06 14:00:00'),
(1, 3, 3, 'Pesanan baru ORD-202603-0003 telah diterima dan masuk antrean cuci.', 'Pesanan Baru', 0, '2026-03-10 10:15:00'),
(2, 4, 4, 'Pembayaran untuk pesanan ORD-202603-0004 sebesar Rp 45.000 via Transfer telah diterima.', 'Pembayaran', 1, '2026-03-11 08:50:00');

-- 13. Insert Log Entries & Initial Audit Log (Seeded Hash Chain)
INSERT INTO `log_entries` (`tenant_id`, `user_id`, `aktivitas`, `deskripsi`, `created_at`) VALUES
(NULL, 1, 'Inisialisasi Sistem', 'Platform Manajemen Laundry Multi-Tenant siap digunakan.', '2026-01-01 07:05:00'),
(1, 2, 'Aktivasi Tenant', 'Berkah Clean Laundry mulai beroperasi.', '2026-01-10 08:15:00'),
(1, 3, 'Transaksi Baru', 'Mencatat pesanan ORD-202603-0001 atas nama Andi Pratama.', '2026-03-01 09:00:00'),
(2, 6, 'Pembayaran Diterima', 'Mencatat pembayaran lunas order ORD-202603-0004.', '2026-03-11 08:50:00');

INSERT INTO `audit_logs` (`tenant_id`, `user_id`, `nama_tabel`, `record_id`, `aksi`, `nilai_lama`, `nilai_baru`, `prev_hash`, `row_hash`, `created_at`) VALUES
(NULL, 1, 'tenants', '1', 'INSERT', NULL, 'nama_laundry=Berkah Clean Laundry, status=aktif', REPEAT('0', 64), SHA2(CONCAT(REPEAT('0', 64), '|tenants|1|INSERT|init'), 256), '2026-01-10 08:00:00');
