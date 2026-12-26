import { defineConfig, devices, type Project } from '@playwright/test';
import { allowlist, lightProjects, standInDir } from './e2e/support';

// Its own ports, so the run never lands on the dev server (3200), the landing's e2e (3100) or anyone's demo (3300): a fresh in-memory database
// that nobody else can reach, and a server this run starts. BLOG_E2E_PORT and BLOG_E2E_DB_PORT move them for a second checkout (the two are
// independent: scripts/test-server.mjs and e2e/support.ts read the same pair). scripts/test-server.mjs starts the database with the sample data,
// builds against it and runs next start, with every adapter a stand-in and every live key blank. It never reuses a server
const port = Number(process.env.BLOG_E2E_PORT ?? 3400);
const dbPort = Number(process.env.BLOG_E2E_DB_PORT ?? 5540);
const baseURL = `http://localhost:${port}`;
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } };
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } };

// Light and dark, on a desktop and a phone: the page follows prefers-color-scheme. The accounts and smoke specs say nothing about colour, and
// reactions.spec.ts, illustrations.spec.ts and theme-everywhere.spec.ts check both schemes themselves, so the dark pair does not run them. editor.spec.ts and writer.spec.ts
// publish posts, which every list and feed the other specs read would then show: they run on their own two projects, with text-tools.spec.ts (the desk again), once the four above have finished
// header-scroll.spec.ts is how the bars move, and an iPhone's screen in WebKit runs it too
const scrollSpec = '**/header-scroll.spec.ts';
const colourBlind = ['**/accounts.spec.ts', '**/smoke.spec.ts', '**/reactions.spec.ts', '**/illustrations.spec.ts', '**/theme-everywhere.spec.ts', '**/english.spec.ts', scrollSpec];
const editorSpecs = ['**/editor.spec.ts', '**/writer.spec.ts', '**/text-tools.spec.ts', '**/formats.spec.ts', '**/desk-pictures.spec.ts', '**/desk-title.spec.ts', '**/desk-table.spec.ts', '**/english-desk.spec.ts', '**/desk-labels.spec.ts'];
// touch.spec.ts holds the sizes a finger and iOS need, on WebKit with an iPhone's screen, and leaves drafts behind: a project of its own, after the four too
const touchSpec = '**/touch.spec.ts';
// What a document leaves in the clipboard is read by the browser's own parser: checked in Chromium and in WebKit
const pasteSpec = '**/paste.spec.ts';
const iphone = { ...devices['iPhone 15'], colorScheme: 'light' as const };
const projects: Project[] = [
  { name: 'desktop-light', use: { ...desktop, colorScheme: 'light' } },
  { name: 'desktop-dark', use: { ...desktop, colorScheme: 'dark' } },
  { name: 'phone-light', use: { ...phone, colorScheme: 'light' } },
  { name: 'phone-dark', use: { ...phone, colorScheme: 'dark' } },
].map((entry) => ({ ...entry, testIgnore: [...editorSpecs, touchSpec, pasteSpec, ...(lightProjects.some((name) => name === entry.name) ? [] : colourBlind)] }));
const afterThose = projects.map((project) => project.name).filter((name): name is string => Boolean(name));
const editorProjects: Project[] = [
  { name: 'editor-desktop', use: { ...desktop, colorScheme: 'light' } },
  { name: 'editor-phone', use: { ...phone, colorScheme: 'light' } },
].map((entry) => ({ ...entry, testMatch: entry.name === 'editor-desktop' ? [...editorSpecs, pasteSpec] : editorSpecs, dependencies: afterThose }));

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // CI uploads the report and the failure traces (test-results/) when a run fails; open: 'never' keeps a local failure from blocking
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [...projects, ...editorProjects, { name: 'iphone', use: iphone, testMatch: [touchSpec, pasteSpec, scrollSpec, '**/formats.spec.ts', '**/theme-everywhere.spec.ts', '**/desk-pictures.spec.ts'], dependencies: afterThose }],
  webServer: {
    command: 'node scripts/test-server.mjs',
    url: `${baseURL}/es/blog`,
    reuseExistingServer: false,
    // A build comes first
    timeout: 300_000,
    // The server's environment is scripts/test-server.mjs's (.env.example, every live key blank, AUTH_RATE_LIMIT off); the specs add the addresses
    // the accounts specs sign in with (one set per project that runs them) and where the stand-in mailer writes the codes and invitations they read
    env: { BLOG_E2E_PORT: String(port), BLOG_E2E_DB_PORT: String(dbPort), AUTH_ALLOWLIST: allowlist.join(','), STANDIN_DIR: standInDir },
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
