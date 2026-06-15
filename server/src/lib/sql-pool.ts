import * as sql from 'mssql';
import { DefaultAzureCredential, ManagedIdentityCredential } from '@azure/identity';
import type { TokenCredential } from '@azure/identity';

const PKG_SQL_SERVER = process.env.PKG_SQL_SERVER || 'copilot-pkgsize-db-srv.database.windows.net';
const PKG_SQL_DATABASE = process.env.PKG_SQL_DATABASE || 'cd-package-size-db';
// Optional: specify which managed identity to use for SQL auth.
const PKG_SQL_IDENTITY_CLIENT_ID = process.env.PKG_SQL_IDENTITY_CLIENT_ID || '';
// Detect App Service environment
const IS_APP_SERVICE = !!process.env.WEBSITE_SITE_NAME;

let poolPromise: Promise<sql.ConnectionPool> | null = null;
let credential: TokenCredential | null = null;

try {
  if (PKG_SQL_IDENTITY_CLIENT_ID) {
    // Explicit identity specified
    credential = new ManagedIdentityCredential(PKG_SQL_IDENTITY_CLIENT_ID);
  } else if (IS_APP_SERVICE) {
    // App Service: use System Assigned Managed Identity directly (fast, skips probing)
    credential = new ManagedIdentityCredential();
  } else {
    // Local dev: try all credential types
    credential = new DefaultAzureCredential();
  }
} catch (err: any) {
  console.warn('WARNING: Azure credential init failed:', err.message);
  console.warn('SQL queries will fail until credentials are available.');
}

async function getAadToken(): Promise<string> {
  if (!credential) {
    throw new Error('No Azure credential available');
  }
  const tokenResponse = await credential.getToken('https://database.windows.net/.default');
  if (!tokenResponse) {
    throw new Error('Failed to acquire Azure AD token');
  }
  return tokenResponse.token;
}

export function getPool(): Promise<sql.ConnectionPool> {
  if (!poolPromise) {
    poolPromise = (async () => {
      const token = await getAadToken();
      const config: sql.config = {
        server: PKG_SQL_SERVER,
        database: PKG_SQL_DATABASE,
        authentication: {
          type: 'azure-active-directory-access-token',
          options: { token },
        },
        options: {
          encrypt: true,
          trustServerCertificate: false,
          connectTimeout: 15000,
        },
        pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
      };
      return sql.connect(config);
    })();

    // Reset pool on error so next call retries
    poolPromise.catch((err) => {
      console.warn('SQL pool creation failed:', err.message);
      poolPromise = null;
    });
  }
  return poolPromise;
}

// Refresh token periodically (tokens expire after ~1 h)
setInterval(() => {
  if (poolPromise) {
    poolPromise
      .then((pool) => {
        poolPromise = null;
        return pool.close();
      })
      .catch(() => {
        poolPromise = null;
      });
  }
}, 45 * 60 * 1000);
