/**
 * Middleware Keamanan HTTP Headers, CSP, dan Rate Limiting (Fitur 137, 141, 145)
 */

function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; " +
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://fonts.googleapis.com; " +
        "font-src 'self' https://cdnjs.cloudflare.com https://fonts.gstatic.com data:; " +
        "img-src 'self' data: blob:; " +
        "connect-src 'self' https://cdn.jsdelivr.net;"
    );
    next();
}

/**
 * Rate Limiter Sederhana per IP (HTTP 429)
 */
function createRateLimiter({ windowMs = 60 * 1000, max = 120, message = 'Terlalu banyak permintaan. Coba lagi beberapa saat.' } = {}) {
    const hits = new Map();

    return (req, res, next) => {
        const key = (req.ip || req.socket?.remoteAddress || 'unknown') + ':' + req.baseUrl;
        const now = Date.now();
        const entry = hits.get(key);

        if (!entry || now > entry.resetAt) {
            hits.set(key, { count: 1, resetAt: now + windowMs });
            return next();
        }

        entry.count += 1;
        if (entry.count > max) {
            const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
            res.setHeader('Retry-After', String(retryAfter));
            return res.status(429).json({
                success: false,
                message: `${message} (Tunggu ${retryAfter} detik)`
            });
        }

        return next();
    };
}

module.exports = {
    securityHeaders,
    createRateLimiter
};
