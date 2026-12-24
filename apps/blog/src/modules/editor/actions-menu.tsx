'use client';

import { ActionIcon, Menu } from '@mantine/core';
import { IconDots } from '@tabler/icons-react';
import { Fragment, type ReactNode, useState } from 'react';
import { type Icon, Sheet, SheetItem, iconSize } from './sheet';
import sheet from './sheet.module.css';
import { ShortcutKeys } from './shortcut-keys';
import type { ShortcutId } from './shortcuts';
import { useCompact } from './use-compact';

export type Action = { id: string; icon: Icon; label: string; shortcut?: ShortcutId; off?: boolean; danger?: boolean; run: () => void };

// Everything else that can be done, behind one "…": a menu on a desktop, a sheet with the same words on a phone. `groups` are told apart by a line; `about` is
// something to read under them
export const ActionsMenu = ({ name, groups, about }: { name: string; groups: Action[][]; about?: ReactNode }) => {
  const compact = useCompact();
  const [opened, setOpened] = useState(false);
  const shown = groups.filter((group) => group.length > 0);
  const button = (
    <ActionIcon type="button" variant="subtle" color="gray" aria-label={name} title={name} aria-haspopup={compact ? 'dialog' : undefined} onClick={compact ? () => setOpened(true) : undefined}>
      <IconDots size={iconSize} aria-hidden="true" />
    </ActionIcon>
  );

  return compact ? (
    <>
      {button}
      <Sheet opened={opened} onClose={() => setOpened(false)} title={name}>
        {shown.map((group, index) => (
          <div key={group[0]?.id} className={index > 0 ? `${sheet.list} ${sheet.divided}` : sheet.list}>
            {group.map(({ id, icon, label, off, danger, run }) => (
              <SheetItem
                key={id}
                icon={icon}
                label={label}
                off={off}
                danger={danger}
                onClick={() => {
                  setOpened(false);
                  run();
                }}
              />
            ))}
          </div>
        ))}
        {about && <p className={`${sheet.about} ${sheet.divided}`}>{about}</p>}
      </Sheet>
    </>
  ) : (
    <Menu position="bottom-end">
      <Menu.Target>{button}</Menu.Target>
      <Menu.Dropdown>
        {shown.map((group, index) => (
          <Fragment key={group[0]?.id}>
            {index > 0 && <Menu.Divider />}
            {group.map(({ id, icon: Icon, label, shortcut, off, danger, run }) => (
              <Menu.Item key={id} leftSection={<Icon size={iconSize} aria-hidden="true" />} rightSection={shortcut && <ShortcutKeys id={shortcut} />} disabled={off} color={danger ? 'red' : undefined} onClick={run}>
                {label}
              </Menu.Item>
            ))}
          </Fragment>
        ))}
        {about && (
          <>
            <Menu.Divider />
            <Menu.Label>{about}</Menu.Label>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
};
