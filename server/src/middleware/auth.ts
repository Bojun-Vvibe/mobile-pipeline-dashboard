import { Request, Response, NextFunction } from 'express';

// Export a function to get admins so it's dynamic, or re-export the list if it's static at startup.
// Since process.env might be loaded AFTER this file is imported (if index.ts logic runs late), making this lazy is safer.
export const getAdminEmails = () => (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
// Keep the constant for backward compat if needed, but 'index.ts' loads env manually, so 'process.env' might be empty at module load time.
export let ADMIN_EMAILS: string[] = [];

export const reloadAdminEmails = () => {
    ADMIN_EMAILS = getAdminEmails();
    console.log('[Auth] Loaded Admin Emails:', ADMIN_EMAILS);
}

export interface AuthenticatedRequest extends Request {
  user?: {
    email: string;
    isAdmin: boolean;
  };
}

export const checkAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  // 1. Try to get user from Azure Easy Auth headers
  let email = req.headers['x-ms-client-principal-name'] as string;

  // 2. Dev/Local/Debug fallback (only if enabled)
  if (!email && process.env.NODE_ENV !== 'production' && process.env.DEV_USER_EMAIL) {
    email = process.env.DEV_USER_EMAIL;
  }

  // If no auth headers present, assume anonymous/read-only or handle as unauthorized depending on strategy
  // For this app: We might want ANY authenticated user to VIEW, but only ADMINS to EDIT.
  // If Easy Auth is enabled on App Service, unauthenticated requests won't even reach here.
  // If Easy Auth is NOT enabled, everyone is anonymous (which is fine for view-only public dashboards).

  // Refresh list just in case (optional optimization: do this only once)
  if (ADMIN_EMAILS.length === 0) reloadAdminEmails();

  const isAdmin = email && ADMIN_EMAILS.includes(email.toLowerCase());

  req.user = {
    email: email || 'anonymous',
    isAdmin: !!isAdmin
  };

  next();
};

export const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user?.isAdmin) {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }
  next();
};
