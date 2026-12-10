import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  port: number;
  corsOrigin: string;
  cosmosEndpoint: string;
  cosmosKey: string;
  cosmosDatabase: string;
  cosmosAllowSelfSigned: boolean;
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
  return {
    port: Number(process.env.PORT ?? 5000),
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    cosmosEndpoint: requireEnv('COSMOS_ENDPOINT'),
    cosmosKey: requireEnv('COSMOS_KEY'),
    cosmosDatabase: process.env.COSMOS_DATABASE?.trim() || 'stagepass_db',
    cosmosAllowSelfSigned: process.env.COSMOS_ALLOW_SELF_SIGNED === 'true',
    firebaseProjectId: requireEnv('FIREBASE_PROJECT_ID'),
    firebaseWebApiKey: requireEnv('FIREBASE_WEB_API_KEY'),
    firebaseAuthEmulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || undefined,
    firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL?.trim() || undefined,
    firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY || undefined,
    adminRegistrationSecret: process.env.ADMIN_REGISTRATION_SECRET?.trim() || undefined,
  };
}
