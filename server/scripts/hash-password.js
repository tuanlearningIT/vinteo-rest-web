// Usage: node scripts/hash-password.js <password>   -> value for config.auth.users[].password
import { randomBytes, scryptSync } from 'node:crypto';

const plain = process.argv[2];
if (!plain) { console.error('Usage: node scripts/hash-password.js <password>'); process.exit(1); }
const salt = randomBytes(12).toString('base64url');
console.log(`scrypt$${salt}$${scryptSync(plain, salt, 32).toString('hex')}`);
