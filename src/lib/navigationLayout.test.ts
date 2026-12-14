import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

describe('Navigation & Top Wallet Responsive Layout Contracts', () => {
  it('prevents desktop sidebar spacer from shrinking or clipping collapsed icon items', () => {
    const sidebar = readSrc('src/components/ui/sidebar.tsx');
    expect(sidebar).toContain('SIDEBAR_WIDTH_ICON = "4.25rem"');
    expect(sidebar).toContain('className="group peer hidden shrink-0 text-sidebar-foreground md:block"');
    expect(sidebar).toContain('group-data-[collapsible=icon]:!size-11');
    expect(sidebar).toContain('group-data-[collapsible=icon]:!p-0');
    expect(sidebar).toContain('group-data-[collapsible=icon]:overflow-y-auto');

    const sideNav = readSrc('src/components/SideNavMenu.tsx');
    expect(sideNav).toContain("const collapsed = state === 'collapsed' && !isMobile;");
    expect(sideNav).toContain('bg-card text-card-foreground');
    expect(sideNav).not.toMatch(/\bbg-white(?![-/])/);
  });

  it('provides desktop collapse controls on AdminPage and SyndicateDashboard with sticky-safe overflow-x-clip', () => {
    const adminPage = readSrc('src/components/AdminPage.tsx');
    expect(adminPage).toContain('desktopNavCollapsed');
    expect(adminPage).toContain("desktopNavCollapsed ? 'w-[76px]' : 'w-64 lg:w-72'");
    expect(adminPage).toContain('overflow-x-clip');

    const syndicate = readSrc('src/components/SyndicateDashboard.tsx');
    expect(syndicate).toContain('desktopNavCollapsed');
    expect(syndicate).toContain("desktopNavCollapsed ? 'w-[76px]' : 'w-64 lg:w-72'");
    expect(syndicate).toContain('overflow-x-clip');
  });

  it('protects top wallet visibility and mobile shape across Dashboard, HeaderWallets, MobileFooterMenu, and CreateFab', () => {
    const dashboard = readSrc('src/components/Dashboard.tsx');
    expect(dashboard).toContain('overflow-x-clip');
    expect(dashboard).toContain('<HeaderWallets');

    const headerWallets = readSrc('src/components/wallet/HeaderWallets.tsx');
    expect(headerWallets).toContain('tabular-nums');
    expect(headerWallets).toContain('whitespace-nowrap');
    expect(headerWallets).toContain('max-w-[calc(100vw-1rem)]');

    const mobileDock = readSrc('src/components/MobileFooterMenu.tsx');
    expect(mobileDock).toContain('isScrollable');
    expect(mobileDock).toContain('snap-x snap-mandatory');

    const createFab = readSrc('src/components/CreateFab.tsx');
    expect(createFab).toContain('getTopSafe');
    expect(createFab).toContain('116');
  });
});
