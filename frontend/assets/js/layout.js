/**
 * Layout Renderer Dinamis (Navbar & Sidebar)
 */

function initLayout(activeMenu = 'dashboard') {
    const user = api.getUser();
    if (!user) return;

    const isSuperAdmin = (user.role === 'super_admin');
    const isTenantAdmin = (user.role === 'tenant_admin');

    // 1. Render Sidebar
    const sidebarContainer = document.getElementById('sidebar-container');
    if (sidebarContainer) {
        let roleLabel = 'Pegawai';
        if (isSuperAdmin) roleLabel = 'Super Admin';
        if (isTenantAdmin) roleLabel = 'Pemilik Laundry';

        let navLinks = '';

        if (isSuperAdmin) {
            navLinks = `
                <div class="nav-section">Menu Super Admin</div>
                <a class="nav-link ${activeMenu === 'super_dashboard' ? 'active' : ''}" href="/pages/superadmin/index.html">
                    <i class="fa-solid fa-house"></i> Dashboard
                </a>
                <a class="nav-link ${activeMenu === 'super_tenants' ? 'active' : ''}" href="/pages/superadmin/tenants.html">
                    <i class="fa-solid fa-store"></i> Data Laundry
                </a>
                <a class="nav-link ${activeMenu === 'super_users' ? 'active' : ''}" href="/pages/superadmin/users.html">
                    <i class="fa-solid fa-users"></i> Data Pengguna
                </a>
                <a class="nav-link ${activeMenu === 'super_logs' ? 'active' : ''}" href="/pages/superadmin/logs.html">
                    <i class="fa-solid fa-clock-rotate-left"></i> Aktivitas Sistem
                </a>
                <a class="nav-link ${activeMenu === 'security' ? 'active' : ''}" href="/pages/security.html">
                    <i class="fa-solid fa-shield-halved"></i> Keamanan, AI &amp; API
                </a>
            `;
        } else {
            navLinks = `
                <div class="nav-section">Menu Utama</div>
                <a class="nav-link ${activeMenu === 'dashboard' ? 'active' : ''}" href="/pages/dashboard.html">
                    <i class="fa-solid fa-house"></i> Dashboard
                </a>
                <a class="nav-link ${activeMenu === 'orders' ? 'active' : ''}" href="/pages/orders/index.html">
                    <i class="fa-solid fa-basket-shopping"></i> Pesanan Laundry
                </a>
                <a class="nav-link ${activeMenu === 'payments' ? 'active' : ''}" href="/pages/payments.html">
                    <i class="fa-solid fa-credit-card"></i> Pembayaran
                </a>
                <a class="nav-link ${activeMenu === 'customers' ? 'active' : ''}" href="/pages/customers.html">
                    <i class="fa-solid fa-address-book"></i> Data Pelanggan
                </a>
            `;

            if (isTenantAdmin) {
                navLinks += `
                    <div class="nav-section">Master & Operasional</div>
                    <a class="nav-link ${activeMenu === 'categories' ? 'active' : ''}" href="/pages/categories.html">
                        <i class="fa-solid fa-tags"></i> Kategori Laundry
                    </a>
                    <a class="nav-link ${activeMenu === 'services' ? 'active' : ''}" href="/pages/services.html">
                        <i class="fa-solid fa-list-check"></i> Layanan & Harga
                    </a>
                    <a class="nav-link ${activeMenu === 'inventory' ? 'active' : ''}" href="/pages/inventory.html">
                        <i class="fa-solid fa-boxes-stacked"></i> Inventaris
                    </a>
                    <a class="nav-link ${activeMenu === 'expenses' ? 'active' : ''}" href="/pages/expenses.html">
                        <i class="fa-solid fa-money-bill-wave"></i> Pengeluaran
                    </a>
                `;
            }

            navLinks += `
                <div class="nav-section">Informasi</div>
                <a class="nav-link ${activeMenu === 'notifications' ? 'active' : ''}" href="/pages/notifications.html">
                    <i class="fa-solid fa-bell"></i> Notifikasi
                    <span class="badge bg-danger ms-auto rounded-pill d-none" id="sidebar-notif-badge">0</span>
                </a>
                <a class="nav-link ${activeMenu === 'security' ? 'active' : ''}" href="/pages/security.html">
                    <i class="fa-solid fa-robot"></i> Asisten AI &amp; Keamanan
                </a>
            `;

            if (isTenantAdmin) {
                navLinks += `
                    <a class="nav-link ${activeMenu === 'reports' ? 'active' : ''}" href="/pages/reports.html">
                        <i class="fa-solid fa-chart-column"></i> Laporan
                    </a>
                    <div class="nav-section">Pengaturan</div>
                    <a class="nav-link ${activeMenu === 'employees' ? 'active' : ''}" href="/pages/tenant/employees.html">
                        <i class="fa-solid fa-id-badge"></i> Data Pegawai
                    </a>
                    <a class="nav-link ${activeMenu === 'profile' ? 'active' : ''}" href="/pages/tenant/profile.html">
                        <i class="fa-solid fa-gear"></i> Profil Laundry
                    </a>
                `;
            }
        }

        sidebarContainer.innerHTML = `
            <aside class="sidebar">
                <a href="/index.html" class="brand">
                    <i class="fa-solid fa-soap"></i>
                    <div class="lh-1">
                        <span class="d-block fw-bold" style="font-size: 1rem; letter-spacing: 0.03em;">EXPRESS</span>
                        <small class="fw-bold text-muted" style="font-size: 0.62rem; letter-spacing: 0.14em;">SIM LAUNDRY</small>
                    </div>
                </a>

                <div class="sidebar-user-box">
                    <div class="user-title text-truncate">${user.nama}</div>
                    <div class="user-role">${roleLabel}</div>
                    ${!isSuperAdmin ? `
                        <div class="tenant-tag text-truncate">
                            <i class="fa-solid fa-shop me-1 text-primary"></i>${user.tenantNama || 'Laundry'}
                        </div>
                    ` : ''}
                </div>

                <nav class="nav flex-column py-1">
                    ${navLinks}
                </nav>

                <div class="sidebar-footer">
                    <button onclick="handleLogout()" class="btn-sidebar-logout">
                        <i class="fa-solid fa-right-from-bracket"></i> Keluar
                    </button>
                </div>
            </aside>
        `;
    }

    // 2. Render Top Navbar
    const navbarContainer = document.getElementById('navbar-container');
    if (navbarContainer) {
        const todayStr = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

        navbarContainer.innerHTML = `
            <header class="top-navbar">
                <div class="d-flex align-items-center gap-3">
                    <button class="toggle-sidebar-btn" id="toggleSidebar" aria-label="Toggle Navigation">
                        <i class="fa-solid fa-bars"></i>
                    </button>
                    <span class="d-none d-md-inline text-muted small">
                        ${todayStr}
                    </span>
                </div>

                <div class="d-flex align-items-center gap-3">
                    ${!isSuperAdmin ? `
                        <a href="/pages/notifications.html" class="btn btn-light position-relative border d-flex align-items-center justify-content-center" style="width: 36px; height: 36px;" title="Notifikasi">
                            <i class="fa-regular fa-bell"></i>
                            <span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none" id="navbar-notif-badge" style="font-size: 0.65rem;">
                                0
                            </span>
                        </a>
                    ` : ''}

                    <div class="dropdown">
                        <button class="btn btn-light d-flex align-items-center gap-2 border px-2 py-1" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                            <i class="fa-solid fa-circle-user text-secondary fs-5"></i>
                            <div class="text-start d-none d-sm-block">
                                <div class="fw-semibold text-truncate" style="max-width: 140px; font-size: 0.84rem;">${user.nama}</div>
                            </div>
                            <i class="fa-solid fa-chevron-down text-muted" style="font-size: 0.7rem;"></i>
                        </button>
                        <ul class="dropdown-menu dropdown-menu-end shadow-sm border">
                            <li class="px-3 py-2 border-bottom">
                                <span class="d-block fw-semibold text-dark small">${user.nama}</span>
                                <small class="text-muted">${user.email}</small>
                            </li>
                            ${isTenantAdmin ? `
                                <li><a class="dropdown-item small" href="/pages/tenant/profile.html"><i class="fa-solid fa-shop me-2 text-secondary"></i>Profil Usaha</a></li>
                            ` : ''}
                            <li><hr class="dropdown-divider my-1"></li>
                            <li><button class="dropdown-item small text-danger" onclick="handleLogout()"><i class="fa-solid fa-right-from-bracket me-2"></i>Keluar</button></li>
                        </ul>
                    </div>
                </div>
            </header>
        `;
    }

    // 3. Bind Sidebar Toggle Event
    const toggleBtn = document.getElementById('toggleSidebar');
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.querySelector('.sidebar-overlay');

    if (toggleBtn && sidebar) {
        toggleBtn.addEventListener('click', function () {
            sidebar.classList.toggle('show');
            if (overlay) overlay.classList.toggle('show');
        });
    }

    if (overlay) {
        overlay.addEventListener('click', function () {
            sidebar.classList.remove('show');
            overlay.classList.remove('show');
        });
    }

    // 4. Update Notifikasi Badge jika bukan Super Admin
    if (!isSuperAdmin) {
        loadUnreadNotifBadge();
    }
}

async function loadUnreadNotifBadge() {
    try {
        const res = await api.get('/notifications?status=unread');
        const count = res.data.unreadCount || 0;

        const navbarBadge = document.getElementById('navbar-notif-badge');
        const sidebarBadge = document.getElementById('sidebar-notif-badge');

        if (count > 0) {
            if (navbarBadge) {
                navbarBadge.textContent = count;
                navbarBadge.classList.remove('d-none');
            }
            if (sidebarBadge) {
                sidebarBadge.textContent = count;
                sidebarBadge.classList.remove('d-none');
            }
        } else {
            if (navbarBadge) navbarBadge.classList.add('d-none');
            if (sidebarBadge) sidebarBadge.classList.add('d-none');
        }
    } catch (e) {
        // Abaikan jika gagal memuat badge notif
    }
}
