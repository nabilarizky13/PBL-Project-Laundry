-- ===================================================================
-- DATABASE: SISTEM INFORMASI MANAJEMEN LAUNDRY MULTI-TENANT
-- Skema Database Berdasarkan ERD (12 Tabel Lengkap)
-- Node.js + Express.js + MySQL Compatible
-- Siap diimpor langsung melalui MySQL CLI atau MySQL GUI Client
-- ===================================================================

CREATE DATABASE IF NOT EXISTS `laundry_multitenant` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `laundry_multitenant`;

SET FOREIGN_KEY_CHECKS = 0;

-- Drop table jika sudah ada sebelumnya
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

-- 1. TABEL TENANTS (Data Usaha Laundry)
CREATE TABLE `tenants` (
  `tenant_id` INT AUTO_INCREMENT PRIMARY KEY,
  `nama_laundry` VARCHAR(150) NOT NULL,
  `alamat_laundry` TEXT NULL,
  `no_telp` VARCHAR(25) NULL,
  `status` ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. TABEL USERS (Pengguna Sistem: Super Admin, Pemilik Laundry, Pegawai)
CREATE TABLE `users` (
  `user_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NULL,
  `nama` VARCHAR(100) NOT NULL,
  `email` VARCHAR(100) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('super_admin', 'tenant_admin', 'pegawai') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_users_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. TABEL CUSTOMERS (Data Pelanggan Per Tenant)
CREATE TABLE `customers` (
  `customer_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `nama` VARCHAR(100) NOT NULL,
  `no_telp` VARCHAR(25) NOT NULL,
  `alamat` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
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

-- 5. TABEL SERVICES (Layanan & Harga Laundry Per Kategori & Tenant)
CREATE TABLE `services` (
  `service_id` INT AUTO_INCREMENT PRIMARY KEY,
  `category_id` INT NOT NULL,
  `tenant_id` INT NOT NULL,
  `nama_layanan` VARCHAR(150) NOT NULL,
  `satuan` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `harga_per_satuan` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `estimasi_waktu_jam` INT NOT NULL DEFAULT 24,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_services_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`category_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_services_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. TABEL ORDERS (Pesanan / Transaksi Laundry)
CREATE TABLE `orders` (
  `order_id` INT AUTO_INCREMENT PRIMARY KEY,
  `tenant_id` INT NOT NULL,
  `customer_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `kode_order` VARCHAR(50) NOT NULL UNIQUE,
  `tanggal_masuk` DATETIME NOT NULL,
  `tanggal_selesai` DATETIME NULL,
  `status_pesanan` ENUM('Menunggu', 'Diproses', 'Dicuci', 'Dikeringkan', 'Disetrika', 'Siap Diambil', 'Selesai', 'Dibatalkan') NOT NULL DEFAULT 'Menunggu',
  `status_pembayaran` ENUM('Belum Lunas', 'Lunas') NOT NULL DEFAULT 'Belum Lunas',
  `total_biaya` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `catatan` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
  CONSTRAINT `fk_logs_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;

-- ===================================================================
-- SEED DATA AWAL (DEMO & TESTING LENGKAP)
-- Semua akun memiliki password standar: admin123
-- Password hash: $2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi
-- ===================================================================

-- 1. Insert Data Tenants
INSERT INTO `tenants` (`tenant_id`, `nama_laundry`, `alamat_laundry`, `no_telp`, `status`, `created_at`) VALUES
(1, 'Berkah Clean Laundry', 'Jl. Merdeka No. 45, Jakarta Pusat', '081234567890', 'aktif', '2026-01-10 08:00:00'),
(2, 'Kilat Express Laundry', 'Jl. Sudirman No. 12, Bandung', '089876543210', 'aktif', '2026-01-15 09:30:00'),
(3, 'Fresh & Wangi Laundry', 'Jl. Diponegoro No. 88, Surabaya', '085512345678', 'nonaktif', '2026-02-01 10:15:00');

-- 2. Insert Data Users (Super Admin, Pemilik Laundry, Pegawai)
INSERT INTO `users` (`user_id`, `tenant_id`, `nama`, `email`, `password_hash`, `role`, `created_at`) VALUES
(1, NULL, 'Super Administrator', 'admin@multitenant.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'super_admin', '2026-01-01 07:00:00'),
(2, 1, 'H. Ahmad (Owner Berkah)', 'berkah@laundry.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'tenant_admin', '2026-01-10 08:15:00'),
(3, 1, 'Siti Rahma (Kasir Berkah)', 'siti@berkah.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'pegawai', '2026-01-11 08:30:00'),
(4, 1, 'Budi Santoso (Operator)', 'budi@berkah.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'pegawai', '2026-01-12 09:00:00'),
(5, 2, 'Ibu Diana (Owner Kilat)', 'kilat@laundry.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'tenant_admin', '2026-01-15 10:00:00'),
(6, 2, 'Rina Wijaya (Kasir Kilat)', 'rina@kilat.com', '$2y$10$DdpLrQ0dLrXnMvqHXLpAQuoc4MaD0stwxNZFK7tv87ArBpQfkRbCi', 'pegawai', '2026-01-16 10:30:00');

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
(1, 1, 'Andi Pratama', '081299887766', 'Perumahan Indah Blok C3 No. 10', '2026-01-12 10:00:00'),
(2, 1, 'Dewi Lestari', '081388776655', 'Apartemen Sudirman Tower A 1204', '2026-01-13 11:30:00'),
(3, 1, 'Fajar Nugraha', '087766554433', 'Jl. Kebon Jeruk No. 22', '2026-01-14 14:15:00'),
(4, 1, 'Maya Anggraini', '085711223344', 'Kost Melati Kamar 05, Menteng', '2026-01-15 08:45:00'),
(5, 2, 'Bambang Kusumo', '081822334455', 'Jl. Riau No. 14, Bandung', '2026-01-16 12:00:00');

-- 6. Insert Orders
INSERT INTO `orders` (`order_id`, `tenant_id`, `customer_id`, `user_id`, `kode_order`, `tanggal_masuk`, `tanggal_selesai`, `status_pesanan`, `status_pembayaran`, `total_biaya`, `catatan`, `created_at`) VALUES
(1, 1, 1, 3, 'ORD-202602-0001', '2026-02-01 09:00:00', '2026-02-03 14:00:00', 'Selesai', 'Lunas', 35000.00, 'Harap pisahkan baju putih', '2026-02-01 09:00:00'),
(2, 1, 2, 3, 'ORD-202602-0002', '2026-02-02 10:15:00', '2026-02-04 16:00:00', 'Siap Diambil', 'Lunas', 60000.00, 'Pewangi aroma lavender', '2026-02-02 10:15:00'),
(3, 1, 3, 3, 'ORD-202602-0003', '2026-02-03 13:30:00', '2026-02-05 13:30:00', 'Disetrika', 'Belum Lunas', 42000.00, 'Baju kerja mohon dilipat rapi', '2026-02-03 13:30:00'),
(4, 1, 4, 3, 'ORD-202602-0004', '2026-02-04 08:30:00', '2026-02-06 08:30:00', 'Dicuci', 'Belum Lunas', 25000.00, 'Jangan dicampur dengan kain luntur', '2026-02-04 08:30:00'),
(5, 1, 1, 3, 'ORD-202602-0005', '2026-02-05 11:00:00', '2026-02-07 11:00:00', 'Menunggu', 'Belum Lunas', 35000.00, 'Jas hitam kantor', '2026-02-05 11:00:00'),
(6, 2, 5, 6, 'KLT-202602-0001', '2026-02-02 08:00:00', '2026-02-02 15:00:00', 'Selesai', 'Lunas', 45000.00, 'Paket kilat seragam', '2026-02-02 08:00:00');

-- 7. Insert Order Details
INSERT INTO `order_details` (`order_detail_id`, `order_id`, `service_id`, `jumlah`, `harga_satuan`, `subtotal`, `catatan_khusus`) VALUES
(1, 1, 1, 5.00, 7000.00, 35000.00, '5 kg pakaian sehari-hari'),
(2, 2, 6, 1.00, 25000.00, 25000.00, '1 Bed cover king size'),
(3, 2, 1, 5.00, 7000.00, 35000.00, '5 kg pakaian rumah'),
(4, 3, 1, 6.00, 7000.00, 42000.00, '6 kg kemeja dan celana'),
(5, 4, 6, 1.00, 25000.00, 25000.00, '1 Bed cover single'),
(6, 5, 5, 1.00, 35000.00, 35000.00, '1 Jas formal'),
(7, 6, 8, 3.00, 15000.00, 45000.00, '3 kg kemeja kilat');

-- 8. Insert Payments
INSERT INTO `payments` (`payment_id`, `order_id`, `tenant_id`, `user_id`, `metode_bayar`, `jumlah_bayar`, `kembalian`, `tanggal_bayar`, `bukti_bayar`, `created_at`) VALUES
(1, 1, 1, 3, 'Tunai', 50000.00, 15000.00, '2026-02-01 09:05:00', NULL, '2026-02-01 09:05:00'),
(2, 2, 1, 3, 'QRIS', 60000.00, 0.00, '2026-02-02 10:20:00', 'bukti_qris_0002.jpg', '2026-02-02 10:20:00'),
(3, 6, 2, 6, 'Transfer', 45000.00, 0.00, '2026-02-02 08:05:00', 'transfer_klt_001.jpg', '2026-02-02 08:05:00');

-- 9. Insert Inventories
INSERT INTO `inventories` (`inventory_id`, `tenant_id`, `nama_barang`, `stok`, `satuan`, `stok_minimal`, `created_at`) VALUES
(1, 1, 'Detergen Cair Konsentrat 5L', 8.00, 'jerigen', 3.00, '2026-01-10 11:00:00'),
(2, 1, 'Pewangi & Pelembut Downy 5L', 6.00, 'jerigen', 2.00, '2026-01-10 11:05:00'),
(3, 1, 'Plastik Laundry Jinjing (35x50)', 150.00, 'lembar', 50.00, '2026-01-10 11:10:00'),
(4, 1, 'Tag / Label Penanda Laundry', 300.00, 'pcs', 100.00, '2026-01-10 11:15:00'),
(5, 1, 'Pemutih Pakaian Oxy 1L', 2.00, 'botol', 3.00, '2026-01-10 11:20:00'),
(6, 2, 'Detergen Bubuk Super Clean 10kg', 12.00, 'karung', 4.00, '2026-01-15 12:00:00');

-- 10. Insert Expenses
INSERT INTO `expenses` (`expense_id`, `tenant_id`, `user_id`, `kategori`, `keterangan`, `jumlah_biaya`, `tanggal_pengeluaran`, `created_at`) VALUES
(1, 1, 2, 'Detergen & Kimia', 'Pembelian 3 jerigen detergen cair konsentrat', 270000.00, '2026-02-01', '2026-02-01 13:00:00'),
(2, 1, 2, 'Listrik & Air', 'Tagihan token listrik PLN toko laundry', 350000.00, '2026-02-02', '2026-02-02 10:00:00'),
(3, 1, 2, 'Plastik & Kemasan', 'Restock plastik laundry 5 pack', 125000.00, '2026-02-03', '2026-02-03 15:30:00'),
(4, 2, 5, 'Detergen & Kimia', 'Beli detergen bubuk kiloan', 180000.00, '2026-02-02', '2026-02-02 14:00:00');

-- 11. Insert Notifications
INSERT INTO `notifications` (`notification_id`, `tenant_id`, `customer_id`, `order_id`, `pesan`, `tipe_notifikasi`, `status_baca`, `created_at`) VALUES
(1, 1, 1, 1, 'Pesanan ORD-202602-0001 atas nama Andi Pratama telah selesai dan siap diserahkan.', 'Siap Diambil', 1, '2026-02-03 14:00:00'),
(2, 1, 2, 2, 'Pesanan ORD-202602-0002 atas nama Dewi Lestari telah selesai dikerjakan.', 'Siap Diambil', 0, '2026-02-04 16:00:00'),
(3, 1, 3, 3, 'Pesanan ORD-202602-0003 masuk tahap pengerjaan disetrika.', 'Proses', 0, '2026-02-04 09:00:00'),
(4, 1, 4, 4, 'Pesanan baru ORD-202602-0004 berhasil didaftarkan.', 'Pesanan Baru', 0, '2026-02-04 08:30:00'),
(5, 1, 1, 5, 'Pesanan baru ORD-202602-0005 menunggu untuk diproses cuci.', 'Pesanan Baru', 0, '2026-02-05 11:00:00');

-- 12. Insert Log Entries
INSERT INTO `log_entries` (`log_id`, `tenant_id`, `user_id`, `aktivitas`, `deskripsi`, `created_at`) VALUES
(1, NULL, 1, 'Sistem Diinisialisasi', 'Super Admin menyiapkan konfigurasi awal sistem laundry multi-tenant.', '2026-01-01 07:00:00'),
(2, 1, 2, 'Pendaftaran Tenant', 'Tenant Berkah Clean Laundry terdaftar aktif di sistem.', '2026-01-10 08:15:00'),
(3, 1, 3, 'Pembuatan Transaksi', 'Kasir Siti Rahma membuat order baru ORD-202602-0001 untuk pelanggan Andi Pratama.', '2026-02-01 09:00:00'),
(4, 1, 3, 'Pencatatan Pembayaran', 'Kasir Siti Rahma mencatat pembayaran tunai Rp 50.000 untuk order ORD-202602-0001.', '2026-02-01 09:05:00'),
(5, 1, 3, 'Perubahan Status Pesanan', 'Status order ORD-202602-0001 diubah menjadi Selesai.', '2026-02-03 14:00:00'),
(6, 2, 5, 'Pendaftaran Tenant', 'Tenant Kilat Express Laundry didaftarkan ke sistem.', '2026-01-15 10:00:00');

