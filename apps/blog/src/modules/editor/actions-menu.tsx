'use client';

import { ActionIcon, Menu } from '@mantine/core';
import { IconCheck, IconDots } from '@tabler/icons-react';
import { type ReactNode, useId, useRef, useState } from 'react';
import { type Icon, Sheet, SheetItem, iconSize, smallIcon } from './sheet';
import sheet from './sheet.module.css';
import { ShortcutKeys } from './shortcut-keys';
import type { ShortcutId } from './shortcuts';
import { useCompact } from './use-compact';

// `current` is the choice in force among the ones beside it (how a list is sorted). One that `stays` is pressed many times in a row (a column, wider and wider)
export type Action = { id: string; icon: Icon; label: string; lang?: string; shortcut?: ShortcutId; off?: boolean; danger?: boolean; current?: boolean; stays?: boolean; run: () => void };
type Props = { name: string; groups: Action[][]; about?: ReactNode; foot?: ReactNode; onOpen?: () => void; variant?: 'subtle' | 'default'; icon?: Icon; small?: boolean; className?: string; under?: { selector: string; end?: boolean }; tool?: boolean };

// Everything else that can be done, behind one "…": a menu on a desktop, a sheet with the same words on a phone. `groups` are told apart by space, never a line; `about` is
// something to read under them, and `foot` a last row for a phone's sheet, which a desktop has in sight.
// Another `icon` opens it where the dots would say too little (a column's header). `under` is the box around the button that the menu belongs to, and opens under: from the
// edge its words start at, or from the other one with `end`. `tool` is for a button in a row with one stop of the Tab key (toolbar-keys.ts)
export const ActionsMenu = ({ name, groups, about, foot, onOpen, variant = 'subtle', icon: Opener = IconDots, small, className, under, tool }: Props) => {
  const compact = useCompact();
  const [opened, setOpened] = useState(false);
  const [shift, setShift] = useState(0);
  const aboutId = useId();
  const open = () => {
    const [box, own] = [under && opener.current?.closest(under.selector)?.getBoundingClientRect(), opener.current?.getBoundingClientRect()];
    if (box && own) setShift(under?.end ? box.right - own.right : box.left - own.left);
    setOpened(true);
    onOpen?.();
  };
  const opener = useRef<HTMLButtonElement>(null);
  // The focus goes back to the button before the action runs: a dialog it opens returns it here, and a field it opens keeps it (Mantine's own return comes 10 ms later
  // and would take it away)
  const close = () => {
    setOpened(false);
    opener.current?.focus();
  };
  const choose = (run: () => void, stays = false) => () => {
    if (!stays) close();
    run();
  };
  const shown = groups.filter((group) => group.length > 0);
  const button = (
    <ActionIcon ref={opener} className={className} type="button" variant={variant} color="gray" aria-label={name} title={name} aria-haspopup={compact ? 'dialog' : undefined} data-tool={tool ? '' : undefined} tabIndex={tool ? -1 : undefined} onClick={compact ? open : undefined}>
      <Opener size={small ? smallIcon : iconSize} aria-hidden="true" />
    </ActionIcon>
  );

  return compact ? (
    <>
      {button}
      <Sheet opened={opened} onClose={close} title={name} returnFocus={false}>
        {shown.map((group, index) => (
          <div key={group[0]?.id} className={index > 0 ? `${sheet.list} ${sheet.divided}` : sheet.list}>
            {group.map(({ id, icon, label, lang, off, danger, current, stays, run }) => (
              <SheetItem
                key={id}
                icon={icon}
                label={label}
                lang={lang}
                off={off}
                danger={danger}
                pressed={current}
                onClick={choose(run, stays)}
              />
            ))}
          </div>
        ))}
        {about && <p className={`${sheet.about} ${sheet.divided}`}>{about}</p>}
        {foot && <div className={sheet.divided}>{foot}</div>}
      </Sheet>
    </>
  ) : (
    <Menu position={under && !under.end ? 'bottom-start' : 'bottom-end'} offset={under ? { mainAxis: 4, crossAxis: shift } : undefined} opened={opened} onChange={(next) => (next ? open() : close())} returnFocus={false}>
      <Menu.Target>{button}</Menu.Target>
      <Menu.Dropdown aria-describedby={about ? aboutId : undefined}>
        {shown.map((group, index) => (
          <div key={group[0]?.id} role="group" className={index > 0 ? sheet.apart : undefined}>
            {group.map(({ id, icon: Icon, label, lang, shortcut, off, danger, current, stays, run }) => (
              <Menu.Item
                key={id}
                lang={lang}
                leftSection={<Icon size={iconSize} aria-hidden="true" />}
                rightSection={current ? <IconCheck size={smallIcon} aria-hidden="true" /> : shortcut && <ShortcutKeys id={shortcut} />}
                aria-current={current || undefined}
                // One pressed many times in a row goes off under the focus, and a disabled button would drop it
                disabled={off && !stays}
                data-disabled={(off && stays) || undefined}
                color={danger ? 'red' : undefined}
                closeMenuOnClick={false}
                onClick={off ? undefined : choose(run, stays)}
              >
                {label}
              </Menu.Item>
            ))}
          </div>
        ))}
        {about && <Menu.Label id={aboutId} className={shown.length > 0 ? sheet.apart : undefined}>{about}</Menu.Label>}
      </Menu.Dropdown>
    </Menu>
  );
};
