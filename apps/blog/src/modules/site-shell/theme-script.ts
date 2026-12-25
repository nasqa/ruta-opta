// Light or dark, decided while the HTML parses and before first paint: what this browser chose here, or the system's preference. Trama's tokens switch on
// data-theme and Mantine's own styles on data-mantine-color-scheme; data-theme-choice says which of the three it is, for the switch (theme-choices.tsx),
// which only asks. The choice is one localStorage key that holds "light" or "dark", never sent, and gone when it is automatic again. It is the blog's
// only storage: a browser that refuses it keeps the choice for the page. Without JavaScript the server's light stays, which is a readable page.
// `canvas` is the colour the browser's own chrome takes: the viewport's two metas follow the system, so a choice puts its own before them
export const themeScript = (canvas: Record<'light' | 'dark', string>) => `(() => {
const root = document.documentElement, key = 'ruta-opta.theme', dark = matchMedia('(prefers-color-scheme: dark)');
const chrome = Object.assign(document.createElement('meta'), { name: 'theme-color' }), canvas = ${JSON.stringify(canvas)};
const kept = () => { try { return localStorage.getItem(key); } catch { return root.dataset.themeChoice; } };
const keep = (choice) => { try { if (choice === 'auto') localStorage.removeItem(key); else localStorage.setItem(key, choice); } catch {} };
const show = (asked) => {
const choice = asked === 'light' || asked === 'dark' ? asked : 'auto';
const scheme = choice === 'auto' ? (dark.matches ? 'dark' : 'light') : choice;
Object.assign(root.dataset, { theme: scheme, mantineColorScheme: scheme, themeChoice: choice });
if (choice === 'auto') return chrome.remove();
chrome.content = canvas[scheme];
document.head.prepend(chrome);
};
show(kept());
dark.addEventListener('change', () => show(root.dataset.themeChoice));
addEventListener('themechoice', ({ detail }) => { keep(detail); show(detail); });
addEventListener('storage', (event) => { if (event.key === key || event.key === null) show(kept()); });
addEventListener('pageshow', ({ persisted }) => { if (persisted) show(kept()); });
})()`;

export const themeScriptId = 'theme-script';
