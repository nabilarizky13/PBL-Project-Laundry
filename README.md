# Sistem Informasi Manajemen Laundry Multi-Tenant (Node.js + Express + MySQL)

Aplikasi web **Sistem Informasi Manajemen Laundry Multi-Tenant** berbasis JavaScript (Node.js + Express.js backend, HTML/CSS/Vanilla JS + Bootstrap 5 + Font Awesome + Chart.js frontend, serta MySQL dengan `mysql2`).

---

## 1. Struktur Folder Project

```text
Project-Laundry/
├── backend/
│   ├── config/
│   │   └── database.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── categoryController.js
│   │   ├── customerController.js
│   │   ├── dashboardController.js
│   │   ├── expenseController.js
│   │   ├── inventoryController.js
│   │   ├── notificationController.js
│   │   ├── orderController.js
│   │   ├── paymentController.js
│   │   ├── reportController.js
│   │   ├── serviceController.js
│   │   ├── superAdminController.js
│   │   └── tenantController.js
│   ├── middleware/
│   │   └── authMiddleware.js
│   ├── routes/
│   │   └── (*Routes.js)
│   ├── utils/
│   │   └── helpers.js
│   ├── .env
│   ├── app.js
│   ├── package.json
│   └── server.js
├── database/
│   ├── laundry.sql
│   └── laundry_multitenant.sql
├── frontend/
│   ├── assets/
│   │   ├── css/style.css
│   │   └── js/
│   │       ├── api.js
│   │       ├── auth.js
│   │       └── layout.js
│   ├── pages/
│   │   ├── orders/ (index.html, create.html, detail.html, print.html)
│   │   ├── reports/ (print.html)
│   │   ├── superadmin/ (index.html, tenants.html, users.html, logs.html)
│   │   ├── tenant/ (employees.html, profile.html)
│   │   ├── categories.html
│   │   ├── customers.html
│   │   ├── dashboard.html
│   │   ├── expenses.html
│   │   ├── inventory.html
│   │   ├── notifications.html
│   │   ├── payments.html
│   │   ├── reports.html
│   │   └── services.html
│   ├── index.html
│   └── login.html
└── README.md
```

---

## 2. Cara Menjalankan Website & Melihat Hasilnya

### Langkah 1: Nyalakan MySQL & Impor Database (Murni MySQL + Node.js)
Anda cukup menjalankan layanan **MySQL** saja (misalnya melalui **MySQL Server**, **Laragon**, atau klik **Start** hanya pada **MySQL** di XAMPP Control Panel).

Impor file SQL melalui terminal (MySQL CLI) atau GUI database (MySQL Workbench / DBeaver):
```powershell
mysql -u root < d:\Project-Laundry\database\laundry.sql
```
*(Jika menggunakan XAMPP MySQL CLI, executable-nya biasanya berada di `C:\xampp\mysql\bin\mysql.exe`)*:
```powershell
C:\xampp\mysql\bin\mysql.exe -u root < d:\Project-Laundry\database\laundry.sql
```

### Langkah 2: Konfigurasi Environment (`.env`)
Cek file `backend/.env` dan sesuaikan jika password MySQL XAMPP Anda tidak kosong:
```env
PORT=5000
NODE_ENV=development

DB_HOST=localhost
DB_USER=root
DB_PASS=
DB_NAME=laundry_multitenant
DB_PORT=3306

JWT_SECRET=super_secret_jwt_key_laundry_multitenant_2026_xyz
JWT_EXPIRES_IN=24h
```

### Langkah 3: Jalankan Backend & Frontend Server
1. Buka terminal di folder `backend` (bisa langsung dari terminal VS Code):
   ```powershell
   cd d:\Project-Laundry\backend
   npm install
   npm start
   ```
2. Jika berhasil, terminal akan menampilkan pesan:
   - `[Database] Terhubung ke MySQL database 'laundry_multitenant'`
   - `[Server] Server Laundry Multi-Tenant berjalan di http://localhost:5000`

### Langkah 4: Buka di Browser
Buka browser (Chrome / Edge) dan akses:
**`http://localhost:5000`**

---

## 3. Akun Demo untuk Login

Password default untuk seluruh akun demo adalah **`admin123`** (atau klik tombol login cepat di halaman Login):

| Peran (Role) | Email | Password | Keterangan |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `admin@multitenant.com` | `admin123` | Kelola seluruh tenant, user, dan log sistem |
| **Pemilik Laundry 1** | `berkah@laundry.com` | `admin123` | Owner Berkah Clean Laundry (Tenant 1) |
| **Pegawai / Kasir 1** | `siti@berkah.com` | `admin123` | Kasir Berkah Clean Laundry (Tenant 1) |
| **Operator 1** | `budi@berkah.com` | `admin123` | Operator Berkah Clean Laundry (Tenant 1) |
| **Pemilik Laundry 2** | `kilat@laundry.com` | `admin123` | Owner Kilat Express Laundry (Tenant 2) |
| **Pegawai / Kasir 2** | `rina@kilat.com` | `admin123` | Kasir Kilat Express Laundry (Tenant 2) |
