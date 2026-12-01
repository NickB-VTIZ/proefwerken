// Wordt als eerste geïmporteerd door elke test: zet een geldige testconfiguratie.
process.env.AUTH_SECRET ||= 'test-secret-0123456789abcdefghijklmnopqrstuvwxyz';
process.env.LOCAL_LOGIN ||= '1';
process.env.SUPERADMIN_SSO_IDS ||= 'ss-super-1';
process.env.DATA_DIR ||= `/tmp/pwa-test-${process.pid}`;
process.env.MAX_UPLOAD_MB ||= '1';
