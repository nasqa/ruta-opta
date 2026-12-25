import { Tooltip } from '@mantine/core';
import { IconPhoto } from '@tabler/icons-react';
import { useFormatter, useLocale } from 'next-intl';
import { type ReactElement, type ReactNode, useCallback, useState } from 'react';
import { Picture } from '@/modules/editor';
import { type Said, spans } from './dates';
import table from './table.module.css';

// What a cell says in short, in full
export const Tip = ({ label, off = false, children }: { label: string; off?: boolean; children: ReactElement }) => (
  <Tooltip className={table.tip} label={label} disabled={off} events={{ hover: true, focus: true, touch: true }} openDelay={300} interactive multiline>
    {children}
  </Tooltip>
);

// Whether what an element holds is cut by it, now that it has this width
const useCut = () => {
  const [cut, setCut] = useState(false);
  const watch = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const sizes = new ResizeObserver(() => setCut(element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1));
    sizes.observe(element);

    return () => sizes.disconnect();
  }, []);

  return { cut, watch };
};

// One line, cut to its column. Only when it is cut is it a stop of the Tab key, as there is nothing else to learn there
export const Cut = ({ text, children }: { text: string; children: ReactNode }) => {
  const { cut, watch } = useCut();

  return (
    <Tip label={text} off={!cut}>
      <span ref={watch} className={table.cut} tabIndex={cut ? 0 : undefined}>
        {children}
      </span>
    </Tip>
  );
};

// The cover leads the row, for the eye that looks for a post by its photo: the title beside it says what it is, and both are the link. The address is
// private and never optimised. A post without one keeps the place, so every title starts at the same edge
export const PostLink = ({ href, name, lang, thumbnail }: { href: string; name: string; lang?: string; thumbnail: string | null }) => {
  const { cut, watch } = useCut();

  return (
    <Tip label={name} off={!cut}>
      <a className={`${table.title} t-title`} href={href}>
        {thumbnail ? (
          <Picture className={table.cover} src={thumbnail} alt="" fit="crop" lazy />
        ) : (
          <span className={table.cover} data-none="">
            <IconPhoto size={20} aria-hidden="true" />
          </span>
        )}
        <span ref={watch} lang={lang} className={table.lines}>
          {name}
        </span>
      </a>
    </Tip>
  );
};

// A date in the words of dates.ts, and the whole of it, with the hour, by a pointer or a finger. It is no stop of the Tab key, as two in each row would be fifty in a page:
// the row's menu says the dates whole (post-table.tsx)
export const When = ({ at, said, now }: { at: string; said: Said; now: Date }) => {
  const format = useFormatter();
  // next-intl says the number of the days, and nobody says "1 day ago"
  const days = new Intl.RelativeTimeFormat(useLocale(), { numeric: 'auto' });
  const date = new Date(at);

  return (
    <Tip label={format.dateTime(date, { dateStyle: 'full', timeStyle: 'short' })}>
      <time dateTime={at} className={table.when}>
        {'unit' in said
          ? said.unit === 'day'
            ? days.format(-said.ago, 'day')
            : format.relativeTime(now.getTime() - said.ago * spans[said.unit], { now, unit: said.unit, style: 'short' })
          : format.dateTime(date, { day: 'numeric', month: 'short', year: said.year ? 'numeric' : undefined })}
      </time>
    </Tip>
  );
};
