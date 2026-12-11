import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

dotenv.config();

export interface AppConfig {
  port: number;
  corsOrigin: string;
  staticDir?: string;
  cosmosEndpoint: string;
  cosmosKey: string;
  cosmosDatabase: string;
  cosmosAllowSelfSigned: boolean;
  authMode: 'firebase' | 'cloud-jwt';
  jwtSecret?: string;
  firebaseProjectId: string;
  firebaseWebApiKey: string;
  firebaseAuthEmulatorHost?: string;
  firebaseClientEmail?: string;
  firebasePrivateKey?: string;
  adminRegistrationSecret?: string;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadConfig(): AppConfig {
  const authModeRaw = process.env.AUTH_MODE?.trim().toLowerCase();
  const hasEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim());
  const hasFirebaseAdmin =
    Boolean(process.env.FIREBASE_CLIENT_EMAIL?.trim()) &&
    Boolean(process.env.FIREBASE_PRIVATE_KEY);
  const jwtSecret = process.env.JWT_SECRET?.trim() || undefined;

  const authMode: 'firebase' | 'cloud-jwt' =
    authModeRaw === 'cloud-jwt' || (!hasEmulator && !hasFirebaseAdmin && Boolean(jwtSecret))
      ? 'cloud-jwt'
      : 'firebase';

  return {
    port: Number(process.env.PORT ?? 5000),
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    staticDir:
      process.env.STATIC_DIR?.trim() ||
      (fs.existsSync(path.resolve(__dirname, '../../public/index.html'))
        ? path.resolve(__dirname, '../../public')
        : undefined),
    cosmosEndpoint: requireEnv('COSMOS_ENDPOINT'),
    cosmosKey: requireEnv('COSMOS_KEY'),
    cosmosDatabase: process.env.COSMOS_DATABASE?.trim() || 'stagepass_db',
    cosmosAllowSelfSigned: process.env.COSMOS_ALLOW_SELF_SIGNED === 'true',
    authMode,
    jwtSecret: jwtSecret ?? (authMode === 'cloud-jwt' ? requireEnv('JWT_SECRET') : undefined),
    firebaseProjectId:
      authMode === 'cloud-jwt'
        ? process.env.FIREBASE_PROJECT_ID?.trim() || 'stagepass-cloud'
        : requireEnv('FIREBASE_PROJECT_ID'),
    firebaseWebApiKey:
      authMode === 'cloud-jwt'
        ? process.env.FIREBASE_WEB_API_KEY?.trim() || 'cloud-jwt'
        : requireEnv('FIREBASE_WEB_API_KEY'),
    firebaseAuthEmulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || undefined,
    firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL?.trim() || undefined,
    firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY || undefined,
    adminRegistrationSecret: process.env.ADMIN_REGISTRATION_SECRET?.trim() || undefined,
  };
}
