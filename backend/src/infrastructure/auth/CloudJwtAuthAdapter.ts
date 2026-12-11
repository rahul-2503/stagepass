import { Container } from '@azure/cosmos';
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { AuthenticatedUser, UserRole } from '../../domain/entities/User';
import { ConflictError, UnauthorizedError } from '../../domain/errors/DomainError';
import { AuthProviderResult, IAuthGateway, ITokenVerifier } from '../../domain/ports/IAuthGateway';

interface CredentialRecord {
  id: string;
  docType: 'CREDENTIAL';
  uid: string;
  credEmail: string;
  name: string;
  role: UserRole;
  salt: string;
  passwordHash: string;
}

function credentialIdFor(email: string): string {
  return `cred_${email.trim().toLowerCase()}`;
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, storedHex: string): boolean {
  const candidate = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(storedHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

function base64UrlEncode(value: Buffer | string): string {
  return Buffer.from(value)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const pad = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(pad), 'base64').toString('utf8');
}

/**
 * Self-contained JWT & scrypt authentication adapter persisted in Cosmos DB for cloud deployments without Firebase Emulator.
 */
export class CloudJwtAuthAdapter implements IAuthGateway, ITokenVerifier {
  constructor(
    private readonly usersContainer: Container,
    private readonly jwtSecret: string,
    private readonly tokenTtlSeconds: number = 60 * 60 * 12
  ) {
    if (!jwtSecret || jwtSecret.length < 16) {
      throw new Error('JWT_SECRET must be at least 16 characters in cloud-jwt mode');
    }
  }

  async registerUser(params: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<AuthProviderResult> {
    const email = params.email.trim().toLowerCase();
    const credId = credentialIdFor(email);

    // Preserve existing user UUID if profile already exists from an earlier seed
    let uid: string = randomUUID();
    const { resources: existingProfiles } = await this.usersContainer.items
      .query({
        query: 'SELECT c.id FROM c WHERE c.email = @email',
        parameters: [{ name: '@email', value: email }],
      })
      .fetchAll();
    if (existingProfiles.length > 0 && existingProfiles[0]?.id) {
      uid = String(existingProfiles[0].id);
    }

    const salt = randomBytes(16).toString('hex');
    const record: CredentialRecord = {
      id: credId,
      docType: 'CREDENTIAL',
      uid,
      credEmail: email,
      name: params.name,
      role: params.role,
      salt,
      passwordHash: hashPassword(params.password, salt),
    };

    try {
      await this.usersContainer.items.create(record);
    } catch (error) {
      const code = (error as { code?: number; statusCode?: number })?.code ??
        (error as { statusCode?: number })?.statusCode;
      if (code === 409) {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }

    const token = this.signToken({ id: uid, email, name: params.name, role: params.role });
    return { uid, email, name: params.name, role: params.role, token };
  }

  async loginUser(email: string, password: string): Promise<AuthProviderResult> {
    const normalized = email.trim().toLowerCase();
    const credId = credentialIdFor(normalized);

    let cred: CredentialRecord | null = null;
    try {
      const { resource } = await this.usersContainer.item(credId, credId).read();
      if (resource && resource.docType === 'CREDENTIAL') {
        cred = resource as CredentialRecord;
      }
    } catch (error) {
      const code = (error as { code?: number; statusCode?: number })?.code ??
        (error as { statusCode?: number })?.statusCode;
      if (code !== 404) throw error;
    }

    if (!cred || !verifyPassword(password, cred.salt, cred.passwordHash)) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = this.signToken({
      id: cred.uid,
      email: cred.credEmail,
      name: cred.name,
      role: cred.role,
    });
    return {
      uid: cred.uid,
      email: cred.credEmail,
      name: cred.name,
      role: cred.role,
      token,
    };
  }

  async ensureCredentialForExistingUser(params: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<void> {
    try {
      await this.registerUser(params);
    } catch (error) {
      if (!(error instanceof ConflictError)) {
        throw error;
      }
    }
  }

  async deleteUser(uid: string): Promise<void> {
    const { resources } = await this.usersContainer.items
      .query({
        query: "SELECT c.id FROM c WHERE c.docType = 'CREDENTIAL' AND c.uid = @uid",
        parameters: [{ name: '@uid', value: uid }],
      })
      .fetchAll();
    for (const row of resources) {
      if (row?.id) {
        await this.usersContainer.item(String(row.id), String(row.id)).delete().catch(() => undefined);
      }
    }
  }

  async verifyToken(token: string): Promise<AuthenticatedUser> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedError('Invalid or malformed authentication token');
    }
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    const expectedSig = base64UrlEncode(
      createHmac('sha256', this.jwtSecret)
        .update(`${encodedHeader}.${encodedPayload}`)
        .digest()
    );
    const sigBuf = Buffer.from(encodedSig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      throw new UnauthorizedError('Invalid token signature');
    }

    let payload: { sub?: string; email?: string; name?: string; role?: string; exp?: number };
    try {
      payload = JSON.parse(base64UrlDecode(encodedPayload));
    } catch {
      throw new UnauthorizedError('Invalid token payload');
    }

    if (!payload.sub || !payload.email || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      throw new UnauthorizedError('Authentication token has expired');
    }

    return {
      id: payload.sub,
      email: payload.email,
      ...(payload.name ? { name: payload.name } : {}),
      role: payload.role === 'admin' ? 'admin' : 'user',
    };
  }

  private signToken(user: AuthenticatedUser): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        iat: nowSec,
        exp: nowSec + this.tokenTtlSeconds,
      })
    );
    const sig = base64UrlEncode(
      createHmac('sha256', this.jwtSecret).update(`${header}.${payload}`).digest()
    );
    return `${header}.${payload}.${sig}`;
  }
}
