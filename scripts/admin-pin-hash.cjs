// Печатает значение для ADMIN_PIN_HASH в src/config.ts. Использование: node scripts/admin-pin-hash.cjs 123456
const crypto = require('crypto'); const pin = process.argv[2];
if (!pin || pin.length < 4) { console.error('Укажите PIN-код не короче 4 символов.'); process.exit(1); }
console.log(crypto.createHash('sha256').update('katoba:' + pin).digest('hex'));
