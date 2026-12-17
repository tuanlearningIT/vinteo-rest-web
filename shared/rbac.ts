// Single Source of Truth: RBAC Roles & Permissions (dùng chung Frontend & Backend)

export type UserRole = 'admin' | 'operator' | 'auditor' | 'user';

export type Permission =
  | 'console'
  | 'recordings.view'
  | 'recordings.edit'
  | 'recordings.delete'
  | 'audit.view'
  | 'admin';

export interface RoleDefinition {
  label: string;
  perms: readonly Permission[];
}

export const ROLES: Record<UserRole, RoleDefinition> = {
  admin: {
    label: 'Quản trị hệ thống',
    perms: ['console', 'recordings.view', 'recordings.edit', 'recordings.delete', 'audit.view', 'admin'],
  },
  operator: {
    label: 'Vận hành hội nghị',
    perms: ['console', 'recordings.view', 'recordings.edit', 'audit.view'],
  },
  auditor: {
    label: 'Kiểm toán viên',
    perms: ['recordings.view', 'audit.view'],
  },
  user: {
    label: 'Người xem bản ghi',
    perms: ['recordings.view'],
  },
};

export function can(role: UserRole | null | undefined, perm: Permission): boolean {
  if (!role || !ROLES[role]) return false;
  return ROLES[role].perms.includes(perm);
}

export function getRoleLabel(role: UserRole | string | null | undefined): string {
  if (!role) return '';
  return (ROLES as Record<string, RoleDefinition>)[role]?.label ?? role;
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  roleLabel: string;
  perms: Permission[];
  disabled: boolean;
  createdAt: number | null;
  lastLoginAt: number | null;
  mustChangePassword?: boolean;
}
