import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const readSource = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('Admin user storefront manager & user nav integration', () => {
  it('removes the view-covering sticky top admin bar from UserProfilePublicPage and moves Manage Storefront into the nav menu', () => {
    const publicPage = readSource('src/pages/UserProfilePublicPage.tsx');

    expect(publicPage).not.toContain('AdminDirectVerificationBar');
    expect(publicPage).not.toContain('Admin Website Template:');
    expect(publicPage).toContain('Manage Storefront');
    expect(publicPage).toContain('AdminUserStorefrontModal');
    expect(publicPage).toContain('setStorefrontManagerOpen(true)');
  });

  it('adds Manage Storefront menu controls to AdminUserManager user nav and renders AdminUserStorefrontModal on User Management', () => {
    const userManager = readSource('src/components/AdminUserManager.tsx');

    expect(userManager).toContain('AdminUserStorefrontModal');
    expect(userManager).toContain('Manage Storefront');
    expect(userManager).toContain('DropdownMenu');
    expect(userManager).toContain('setStorefrontManagerUser');
    expect(userManager).toContain("openStorefront");
  });

  it('implements AdminUserStorefrontModal cleanly without blocking native browser dialogs', () => {
    const modal = readSource('src/components/admin/AdminUserStorefrontModal.tsx');

    expect(modal).toContain('DialogTitle');
    expect(modal).toContain('DialogDescription');
    expect(modal).toContain('Business Details');
    expect(modal).toContain('Catalog');
    expect(modal).toContain('Template');
    expect(modal).toContain('Verification');
    expect(modal).not.toContain('window.confirm');
    expect(modal).not.toContain('window.alert');
  });
});
