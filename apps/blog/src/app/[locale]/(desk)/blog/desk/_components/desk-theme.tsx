import { LanguageSwitch, ThemeSwitch } from '@/modules/site-shell';

// Light and dark for the writing bars, which are of another module (modules/editor/editor-bar.tsx). Its language is behind the "…", where a press saves the text first
export const deskTheme = { button: <ThemeSwitch />, row: <ThemeSwitch row /> };

// The bar over a text to review has nothing to save and has the room: the switch is in sight, and a phone has it in its sheet
export const reviewTheme = {
  ...deskTheme,
  button: (
    <>
      <LanguageSwitch />
      <ThemeSwitch />
    </>
  ),
};
