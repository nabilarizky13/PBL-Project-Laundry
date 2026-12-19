const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
    validatePasswordPolicy,
    sha256,
    maskSensitiveData,
    computeAuditHash
} = require('../utils/helpers');
const { parseSqlWithDelimiter } = require('../scripts/setupDatabase');
const {
    requireSuperAdmin,
    requireTenantAdmin,
    requireTenantAccess
} = require('../middleware/authMiddleware');

test('Kebijakan kata sandi menolak sandi lemah dan menerima kombinasi kuat', () => {
    assert.equal(validatePasswordPolicy('123').valid, false);
    assert.equal(validatePasswordPolicy('password123').valid, false);
    assert.equal(validatePasswordPolicy('abcdefgh').valid, false);
    assert.equal(validatePasswordPolicy('Laundry2026').valid, true);
});

test('Penyamaran data sensitif (masking) menyembunyikan email dan nomor telepon', () => {
    const raw = 'Hubungi Budi 081234567890 atau budi.santoso@example.com';
    const masked = maskSensitiveData(raw);
    assert.equal(masked.includes('081234567890'), false);
    assert.equal(masked.includes('budi.santoso@example.com'), false);
    assert.ok(masked.includes('****'));
    assert.ok(masked.includes('***@'));
});

test('Rantai hash audit SHA-256 konsisten dan mendeteksi perubahan data', () => {
    const genesis = '0'.repeat(64);
    const h1 = computeAuditHash(genesis, {
        namaTabel: 'orders',
        recordId: '1',
        aksi: 'INSERT',
        nilaiLama: null,
        nilaiBaru: '{"total":35000}'
    });
    const h1Tampered = computeAuditHash(genesis, {
        namaTabel: 'orders',
        recordId: '1',
        aksi: 'INSERT',
        nilaiLama: null,
        nilaiBaru: '{"total":5000}'
    });
    assert.equal(h1.length, 64);
    assert.notEqual(h1, h1Tampered);
    assert.equal(sha256('test').length, 64);
});

test('Parser skema SQL laundry.sql memparsing seluruh tabel, view, prosedur, dan trigger', () => {
    const sqlPath = path.join(__dirname, '../../database/laundry.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const stmts = parseSqlWithDelimiter(sql);
    assert.ok(stmts.length >= 60);
    assert.ok(sql.includes('CREATE VIEW `v_dashboard_tenant_summary`'));
    assert.ok(sql.includes('CREATE PROCEDURE `sp_ubah_status_order`'));
    assert.ok(sql.includes('CREATE TRIGGER `trg_inventories_before_update`'));
});

test('Middleware hak akses menolak peran yang tidak berwenang (multi-tenant isolation)', () => {
    const mockRes = () => {
        const res = { statusCode: 200, body: null };
        res.status = (c) => { res.statusCode = c; return res; };
        res.json = (b) => { res.body = b; return res; };
        return res;
    };

    // Pegawai ditolak akses Super Admin & Tenant Admin
    let nextCalled = false;
    const res1 = mockRes();
    requireSuperAdmin({ user: { role: 'pegawai', tenantId: 1 } }, res1, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res1.statusCode, 403);

    const res2 = mockRes();
    requireTenantAdmin({ user: { role: 'pegawai', tenantId: 1 } }, res2, () => { nextCalled = true; });
    assert.equal(res2.statusCode, 403);

    // Pemilik usaha diizinkan akses tenant
    const res3 = mockRes();
    requireTenantAccess({ user: { role: 'tenant_admin', tenantId: 1 } }, res3, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
});
