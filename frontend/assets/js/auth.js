/**
 * Helper Autentikasi Frontend
 */

function checkAuth(allowedRoles = []) {
    const token = api.getToken();
    const user = api.getUser();

    if (!token || !user) {
        window.location.href = '/login.html';
        return null;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        if (user.role === 'super_admin') {
            window.location.href = '/pages/superadmin/index.html';
        } else {
            window.location.href = '/pages/dashboard.html';
        }
        return null;
    }

    return user;
}

async function handleLogout() {
    try {
        await api.post('/auth/logout');
    } catch (e) {
        // Abaikan error saat logout
    }
    api.removeToken();
    window.location.href = '/login.html?logout=1';
}

