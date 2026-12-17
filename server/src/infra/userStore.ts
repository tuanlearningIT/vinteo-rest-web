// Persistent RBAC User Store (data/users.json) with scrypt hashing
import { randomBytes, scrypt as scryptCb, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROLES, type AuthUser, type Permission, type UserRole } from '../../../shared/rbac.ts';
import type { StoredUser } from '../types/server.ts';
import { atomicWriteJson } from './jsonStore.ts';

export { ROLES };

const MIN_PASSWORD_LEN = 6;
const MAX_PASSWORD_LEN = 128;

function scryptAsync(plain: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(plain, salt, keylen, (err, derived) => (err ? reject(err) : resolve(derived)));
  });
}

export function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(plain), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export async function hashPasswordAsync(plain: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scryptAsync(String(plain), salt, 32)).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPasswordHash(plain: string, stored: string): boolean {
  if (typeof stored !== 'string') return false;
  const p = String(plain);
  if (p.length > MAX_PASSWORD_LEN) return false;
  const m = /^scrypt\$([^$]+)\$([0-9a-f]+)$/.exec(stored);
  if (!m) return false;
  const a = scryptSync(p, m[1], 32);
  const b = Buffer.from(m[2], 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function verifyPasswordHashAsync(plain: string, stored: string): Promise<boolean> {
  if (typeof stored !== 'string') return false;
  const p = String(plain);
  if (p.length > MAX_PASSWORD_LEN) return false;
  const m = /^scrypt\$([^$]+)\$([0-9a-f]+)$/.exec(stored);
  if (!m) return false;
  const a = await scryptAsync(p, m[1], 32);
  const b = Buffer.from(m[2], 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function validatePasswordPolicy(password: unknown): string {
  const p = String(password ?? '');
  if (p.length < MIN_PASSWORD_LEN) throw new Error(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LEN} ký tự`);
  if (p.length > MAX_PASSWORD_LEN) throw new Error(`Mật khẩu không được vượt quá ${MAX_PASSWORD_LEN} ký tự`);
  return p;
}

export function sanitizeUser(u: StoredUser): AuthUser {
  const roleInfo = ROLES[u.role] || ROLES.user;
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName || u.username,
    role: u.role,
    roleLabel: roleInfo.label,
    perms: [...roleInfo.perms] as Permission[],
    disabled: !!u.disabled,
    createdAt: u.createdAt || null,
    lastLoginAt: u.lastLoginAt || null,
    mustChangePassword: !!u.mustChangePassword,
  };
}

export async function createUserStore(
  dataDir: string,
  seedUsers: Array<{ user?: string; username?: string; password?: string; role?: UserRole; displayName?: string }> = []
) {
  const filePath = path.join(dataDir, 'users.json');
  let users: StoredUser[] = [];

  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('users.json must contain a JSON array');
    users = parsed.map((u: StoredUser) => {
      if (
        u.id === 'usr_admin' &&
        u.mustChangePassword === undefined &&
        (verifyPasswordHash('admin', u.passwordHash) || verifyPasswordHash('admin123', u.passwordHash))
      ) {
        return { ...u, mustChangePassword: true };
      }
      return u;
    });
  } catch (err: any) {
    if (err?.code !== 'ENOENT') throw err;
    if (seedUsers.length) {
      users = seedUsers.map((u, idx) => ({
        id: `usr_${idx + 1}`,
        username: u.user || u.username || `user${idx + 1}`,
        displayName: u.displayName || (u.role === 'admin' ? 'Quản trị hệ thống' : u.user || u.username || `User ${idx + 1}`),
        role: u.role && ROLES[u.role] ? u.role : 'admin',
        passwordHash: u.password?.startsWith('scrypt$') ? u.password : hashPassword(u.password || 'admin123'),
        disabled: false,
        createdAt: Date.now(),
        lastLoginAt: null,
        mustChangePassword: !u.password,
      }));
    } else {
      const envInitialPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
      if (!envInitialPass) {
        console.warn('[userStore] WARNING: No users configured; seeding default admin account. Set ADMIN_INITIAL_PASSWORD or change the password immediately!');
      }
      users = [
        {
          id: 'usr_admin',
          username: 'admin',
          displayName: 'Quản trị hệ thống',
          role: 'admin',
          passwordHash: hashPassword(envInitialPass || 'admin'),
          disabled: false,
          createdAt: Date.now(),
          lastLoginAt: null,
          mustChangePassword: !envInitialPass,
        },
      ];
    }
    await atomicWriteJson(filePath, users);
  }

  let writeChain = Promise.resolve();
  const persist = () => {
    const snap = structuredClone(users);
    const next = writeChain.then(() => atomicWriteJson(filePath, snap));
    writeChain = next.catch((e: any) => {
      console.error('[userStore] persist failed:', e?.message || e);
    });
    return next;
  };

  return {
    list: () => users.map(sanitizeUser),
    findByUsername: (username: string) =>
      users.find((u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase()) || null,
    findById: (id: string) => users.find((u) => u.id === id) || null,
    countActiveAdmins: () => users.filter((u) => u.role === 'admin' && !u.disabled).length,

    async create({ username, displayName, role, password }: { username: string; displayName?: string; role: UserRole; password: string }): Promise<AuthUser> {
      const uname = String(username || '').trim();
      if (!uname || uname.length < 2) throw new Error('Tên đăng nhập phải có ít nhất 2 ký tự');
      if (this.findByUsername(uname)) throw new Error(`Tài khoản "${uname}" đã tồn tại`);
      if (!ROLES[role]) throw new Error('Vai trò không hợp lệ');
      const validPass = validatePasswordPolicy(password);
      const u: StoredUser = {
        id: `usr_${Date.now()}_${randomBytes(3).toString('hex')}`,
        username: uname,
        displayName: String(displayName || uname).trim(),
        role,
        passwordHash: await hashPasswordAsync(validPass),
        disabled: false,
        createdAt: Date.now(),
        lastLoginAt: null,
      };
      users.push(u);
      await persist();
      return sanitizeUser(u);
    },

    async update(id: string, patch: { displayName?: string; role?: UserRole; disabled?: boolean; password?: string }): Promise<AuthUser | null> {
      const u = this.findById(id);
      if (!u) return null;
      if (patch.displayName !== undefined) u.displayName = String(patch.displayName).trim() || u.username;
      if (patch.role !== undefined) {
        if (!ROLES[patch.role]) throw new Error('Vai trò không hợp lệ');
        if (u.role === 'admin' && !u.disabled && patch.role !== 'admin' && this.countActiveAdmins() <= 1) {
          throw new Error('Không thể hạ quyền Quản trị viên cuối cùng');
        }
        u.role = patch.role;
      }
      if (patch.disabled !== undefined) {
        if (u.role === 'admin' && !u.disabled && patch.disabled && this.countActiveAdmins() <= 1) {
          throw new Error('Không thể khóa Quản trị viên cuối cùng');
        }
        u.disabled = !!patch.disabled;
      }
      if (patch.password) {
        const validPass = validatePasswordPolicy(patch.password);
        u.passwordHash = await hashPasswordAsync(validPass);
        u.mustChangePassword = false;
      }
      await persist();
      return sanitizeUser(u);
    },

    async touchLogin(id: string): Promise<void> {
      const u = this.findById(id);
      if (u) {
        u.lastLoginAt = Date.now();
        await persist();
      }
    },

    async remove(id: string): Promise<boolean> {
      const u = this.findById(id);
      if (!u) return false;
      if (u.role === 'admin' && !u.disabled && this.countActiveAdmins() <= 1) {
        throw new Error('Không thể xóa Quản trị viên cuối cùng');
      }
      users = users.filter((x) => x.id !== id);
      await persist();
      return true;
    },

    flush: () => writeChain,
  };
}

export type UserStore = Awaited<ReturnType<typeof createUserStore>>;
