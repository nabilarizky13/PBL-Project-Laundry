# Kamus Data (Data Dictionary)
## Sistem Informasi Manajemen Laundry Multi-Tenant

Database: `laundry_multitenant` (MySQL / MariaDB, InnoDB, `utf8mb4`)
Total Tabel: **22 Tabel** (12 Tabel Inti ERD + 10 Tabel Pendukung Keamanan, RBAC, Mutasi, Audit, API & AI)

### 1. Tabel Inti ERD (12 Tabel)
| No | Tabel | Primary Key | Foreign Key | Keterangan & Aturan Data |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `tenants` | `tenant_id` | - | Data profil usaha laundry (`status`: ENUM `aktif`/`nonaktif`). |
| 2 | `users` | `user_id` | `tenant_id` -> `tenants` | Pengguna (`email` UNIQUE, `password_hash` bcrypt, `failed_attempts`, `locked_until`, `status_akun`). |
| 3 | `customers` | `customer_id` | `tenant_id` -> `tenants` | Pelanggan per tenant. Mendukung Soft Delete (`deleted_at`) dan `FULLTEXT` index `(nama, alamat)`. |
| 4 | `categories` | `category_id` | `tenant_id` -> `tenants` | Kategori layanan per tenant (Reguler, Express, Satuan, dll). |
| 5 | `services` | `service_id` | `category_id`, `tenant_id` | Layanan & tarif (`CHECK harga_per_satuan >= 0`, `CHECK estimasi_waktu_jam > 0`). |
| 6 | `orders` | `order_id` | `tenant_id`, `customer_id`, `user_id` | Header transaksi pesanan (`kode_order` UNIQUE, `idempotency_key` UNIQUE, `CHECK total_biaya >= 0`). |
| 7 | `order_details` | `order_detail_id` | `order_id`, `service_id` | Rincian item pesanan (`CHECK jumlah > 0`). |
| 8 | `payments` | `payment_id` | `order_id`, `tenant_id`, `user_id` | Pembayaran (`Tunai`, `Transfer`, `QRIS`, `CHECK jumlah_bayar >= 0`). |
| 9 | `inventories` | `inventory_id` | `tenant_id` | Stok perlengkapan (`CHECK stok >= 0` + Trigger penjaga anti-minus). |
| 10 | `expenses` | `expense_id` | `tenant_id`, `user_id` | Pengeluaran operasional (`CHECK jumlah_biaya >= 0`). |
| 11 | `notifications` | `notification_id` | `tenant_id`, `customer_id`, `order_id` | Notifikasi pesanan, status selesai, dan pembayaran (`status_baca`: 0/1). |
| 12 | `log_entries` | `log_id` | `tenant_id`, `user_id` | Log aktivitas operasional sistem. |

### 2. Tabel Pendukung Keamanan, RBAC, Mutasi, Audit, API & AI (10 Tabel)
| No | Tabel | Primary Key | Keterangan |
| :--- | :--- | :--- | :--- |
| 13 | `roles` | `role_id` | Daftar peran hierarkis (`parent_role_id` self-FK). |
| 14 | `permissions` | `permission_id` | Daftar izin granular (`kode_izin` UNIQUE). |
| 15 | `role_permissions` | `(role_id, permission_id)` | Relasi M:N antara peran dan izin. |
| 16 | `user_sessions` | `session_id` | Sesi JWT aktif (`expires_at`, `revoked_at`, mendukung keluar dari semua perangkat). |
| 17 | `login_histories` | `history_id` | Riwayat percobaan login (`berhasil`, `gagal`, `terkunci`) beserta IP & perangkat. |
| 18 | `password_resets` | `reset_id` | Token lupa kata sandi sekali pakai (disimpan sebagai hash SHA-256). |
| 19 | `inventory_mutations` | `mutation_id` | Mutasi stok (`masuk`, `keluar`, `koreksi`) dengan saldo sebelum & sesudah. |
| 20 | `order_status_histories` | `history_id` | Linimasa perubahan status pesanan oleh pegawai/pemilik. |
| 21 | `audit_logs` | `audit_id` | Jejak perubahan (`nilai_lama`, `nilai_baru`) terikat rantai hash (`prev_hash`, `row_hash` SHA-256). |
| 22 | `error_logs` | `error_id` | Catatan kesalahan aplikasi terstruktur (`INFO`, `WARN`, `ERROR`). |
| 23 | `api_keys` | `api_key_id` | Kunci API per pengguna tersimpan dalam bentuk hash SHA-256 (`revoked_at`). |
| 24 | `ai_logs` | `ai_log_id` | Log pemanggilan asisten kecerdasan buatan (prompt tersamarkan, token, status). |

### 3. Views, Functions, Procedures & Triggers
- **Views**: `v_dashboard_tenant_summary`, `v_order_rekap_lengkap`
- **Functions**: `fn_hitung_subtotal(harga, qty)`, `fn_cek_format_kode(kode)`
- **Procedure**: `sp_ubah_status_order(...)` (memakai `OUT` parameter & `SIGNAL SQLSTATE '45000'`)
- **Triggers**: `trg_inventories_before_update`, `trg_orders_after_update_audit`, `trg_order_details_after_delete`
