'use client';

import { useTranslations } from 'next-intl';
import { Sheet } from './sheet';
import { ShortcutKeys } from './shortcut-keys';
import type { ShortcutId } from './shortcuts';
import styles from './shortcuts-sheet.module.css';

const groups: { id: 'text' | 'kinds' | 'blocks' | 'rest'; keys: ShortcutId[] }[] = [
  { id: 'text', keys: ['bold', 'italic', 'strike', 'link', 'clear', 'undo', 'redo'] },
  { id: 'kinds', keys: ['text', 'h2', 'h3', 'bullets', 'numbers', 'tasks', 'quote', 'indent', 'outdent'] },
  { id: 'blocks', keys: ['moveUp', 'moveDown', 'duplicate', 'block'] },
  { id: 'rest', keys: ['find', 'toolbar', 'help'] },
];

// Every key of the editor by what it does, in the words of the toolbar
export const ShortcutsSheet = ({ opened, onClose }: { opened: boolean; onClose: () => void }) => {
  const t = useTranslations('Editor.shortcuts');
  const tools = useTranslations('Editor.tools');
  const blocks = useTranslations('Editor.blocks');
  const block = useTranslations('Editor.block');
  const nameOf = (id: ShortcutId) => {
    if (id === 'text' || id === 'h2' || id === 'h3' || id === 'bullets' || id === 'numbers' || id === 'tasks' || id === 'quote') return blocks(id);
    if (id === 'moveUp' || id === 'moveDown' || id === 'duplicate') return block(id, { what: block('what.any') });
    if (id === 'block' || id === 'find' || id === 'toolbar' || id === 'help') return t(id);

    return tools(id);
  };

  return (
    <Sheet opened={opened} onClose={onClose} title={t('title')} returnFocus={false} size="lg">
      <div className={styles.groups}>
        {groups.map(({ id, keys }) => (
          <section key={id}>
            <h3 className="t-title">{t(`groups.${id}`)}</h3>
            <dl className={styles.list}>
              {keys.map((key) => (
                <div key={key} className={`${styles.row} t-body-md`}>
                  <dt>{nameOf(key)}</dt>
                  <dd>
                    <ShortcutKeys id={key} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className={`${styles.hint} t-body-sm`}>{t('slash')}</p>
      <p className={`${styles.hint} t-body-sm`}>{t('formats')}</p>
    </Sheet>
  );
};
