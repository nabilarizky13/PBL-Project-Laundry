/**
 * API Service Wrapper untuk Komunikasi Frontend ke Backend Node.js
 */
const API_BASE_URL = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? '/api'
    : (window.APP_API_URL || localStorage.getItem('laundry_api_url') || 'https://values-set-keyboards-dosage.trycloudflare.com/api');

const api = {
    getToken() {
        return localStorage.getItem('laundry_token');
    },

    setToken(token) {
        localStorage.setItem('laundry_token', token);
    },

    removeToken() {
        localStorage.removeItem('laundry_token');
        localStorage.removeItem('laundry_user');
    },

    getUser() {
        const u = localStorage.getItem('laundry_user');
        return u ? JSON.parse(u) : null;
    },

    setUser(user) {
        localStorage.setItem('laundry_user', JSON.stringify(user));
    },

    async request(endpoint, options = {}) {
        const url = `${API_BASE_URL}${endpoint}`;
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };

        const token = this.getToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        try {
            const res = await fetch(url, { ...options, headers });
            
            // Handle unauthenticated (kecuali saat sedang proses login)
            if (res.status === 401 && endpoint !== '/auth/login') {
                this.removeToken();
                if (!window.location.pathname.endsWith('login.html')) {
                    window.location.href = '/login.html?expired=1';
                }
                throw new Error('Sesi Anda telah kedaluwarsa. Silakan login kembali.');
            }

            const rawText = await res.text();
            let data = {};
            try {
                data = rawText ? JSON.parse(rawText) : {};
            } catch (parseErr) {
                throw new Error('Server API tidak merespons JSON. Pastikan backend Node.js berjalan dan URL API sudah benar.');
            }
            if (!res.ok) {
                throw new Error(data.message || 'Terjadi kesalahan pada server.');
            }
            return data;
        } catch (err) {
            console.error('API Request Error:', err);
            throw err;
        }
    },

    get(endpoint) {
        return this.request(endpoint, { method: 'GET' });
    },

    post(endpoint, body) {
        return this.request(endpoint, {
            method: 'POST',
            body: JSON.stringify(body)
        });
    },

    put(endpoint, body) {
        return this.request(endpoint, {
            method: 'PUT',
            body: JSON.stringify(body)
        });
    },

    patch(endpoint, body = {}) {
        return this.request(endpoint, {
            method: 'PATCH',
            body: JSON.stringify(body)
        });
    },

    delete(endpoint) {
        return this.request(endpoint, { method: 'DELETE' });
    }
};

/**
 * Tampilkan Alert Notifikasi Cantik di UI
 */
function showAlert(message, type = 'success', containerId = 'alert-container') {
    const container = document.getElementById(containerId);
    if (!container) return;

    const icon = (type === 'success') ? 'fa-circle-check' : (type === 'danger' ? 'fa-triangle-exclamation' : 'fa-circle-info');
    const alertHtml = `
        <div class="alert alert-${type} alert-dismissible fade show shadow-sm" role="alert">
            <i class="fa-solid ${icon} me-2"></i> ${message}
            <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
        </div>
    `;
    container.innerHTML = alertHtml;

    setTimeout(() => {
        const el = container.querySelector('.alert');
        if (el) {
            const bsAlert = new bootstrap.Alert(el);
            bsAlert.close();
        }
    }, 5000);
}

/**
 * Helper Format Angka ke Rupiah
 */
function formatRupiah(number) {
    if (number === null || number === undefined) return 'Rp 0';
    return 'Rp ' + Number(number).toLocaleString('id-ID');
}

/**
 * Helper Format Tanggal Indonesia
 */
function formatDate(dateStr, withTime = true) {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;

    const options = {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    };
    if (withTime) {
        options.hour = '2-digit';
        options.minute = '2-digit';
    }
    return date.toLocaleDateString('id-ID', options);
}

/**
 * Helper Badge Status Pesanan
 */
function getOrderStatusBadge(status) {
    const colors = {
        'Menunggu': 'bg-secondary',
        'Diproses': 'bg-primary',
        'Dicuci': 'bg-info text-dark',
        'Dikeringkan': 'bg-warning text-dark',
        'Disetrika': 'bg-purple text-white',
        'Siap Diambil': 'bg-success',
        'Selesai': 'bg-dark',
        'Dibatalkan': 'bg-danger'
    };
    const c = colors[status] || 'bg-secondary';
    return `<span class="badge ${c}">${status}</span>`;
}

/**
 * Helper Badge Status Pembayaran
 */
function getPaymentStatusBadge(status) {
    if (status === 'Lunas') {
        return '<span class="badge bg-success"><i class="fa-solid fa-circle-check me-1"></i>Lunas</span>';
    }
    return '<span class="badge bg-danger"><i class="fa-solid fa-clock me-1"></i>Belum Lunas</span>';
}

