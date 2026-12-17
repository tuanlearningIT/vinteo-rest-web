import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AddressEntry,
  AddressGroup,
  AuditLogEntry,
  AuthUser,
  BrandingConfig,
  DeveloperLogEntry,
  OAuthApiKeyEntry,
  Permission,
  ScheduleItem,
  SecurityLogEntry,
  TemplateItem,
  UserRole,
  VinteoGateway,
  VinteoSystemSettings,
  VinteoWebhookConfig,
} from '../../../shared/index.ts';

export type {
  AddressEntry,
  AddressGroup,
  AuditLogEntry,
  AuthUser,
  BrandingConfig,
  DeveloperLogEntry,
  OAuthApiKeyEntry,
  Permission,
  ScheduleItem,
  SecurityLogEntry,
  TemplateItem,
  UserRole,
  VinteoGateway,
  VinteoSystemSettings,
  VinteoWebhookConfig,
};

export interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  disabled: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  mustChangePassword?: boolean;
}

export interface StoredOAuthApiKeyEntry extends OAuthApiKeyEntry {
  keyPrefix?: string;
  secretHash?: string;
}

export interface AuthedRequest extends IncomingMessage {
  authUser?: AuthUser | null;
  authMethod?: 'cookie' | 'basic' | 'apikey' | 'bypass' | null;
  user?: string | null;
  role?: UserRole | null;
  body?: any;
  rawBody?: string;
}

export interface RouteContext {
  req: AuthedRequest;
  res: ServerResponse;
  params: Record<string, string>;
  query: Record<string, string>;
  body: any;
}

export interface McuConfig {
  id: string;
  name?: string;
  vendor?: string;
  baseUrl: string;
  username?: string;
  password?: string;
  apiKey?: string;
  insecureTLS?: boolean;
  ca?: string;
  timeoutMs?: number;
  webhookToken?: string;
  monitor?: { displayName?: string; nocontrols?: string };
}

export interface ServerConfig {
  port?: number;
  host?: string;
  webRoot?: string;
  dataDir?: string;
  store?: Record<string, any>;
  trustProxy?: boolean;
  allowPrivateWebhooks?: boolean;
  polling?: { conferencesMs?: number; participantsMs?: number };
  auth?: {
    enabled?: boolean;
    users?: Array<{ user?: string; username?: string; password?: string; role?: UserRole; displayName?: string }>;
  };
  mcus?: McuConfig[];
}
