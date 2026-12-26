import 'server-only';
import type { JSONContent } from '@tiptap/core';
import { renderToReactElement } from '@tiptap/static-renderer/pm/react';
import { getTranslations } from 'next-intl/server';
import { richTextExtensions } from '@/shared/rich-text/extensions';
import { bodyPicture } from './cover';
import type { Cover } from './dto';
import { isAllowedImageSrc, isAllowedLinkHref } from '@/shared/rich-text/uri';
import { photoShapeOf, textColumn } from './picture-shape';
import shapes from './picture-shape.module.css';
import styles from './post-body.module.css';

const refuse = (what: string): never => {
  throw new Error(`post body: ${what} reached the renderer, which only draws what the validator let through`);
};

const spans = ({ colspan, rowspan }: Record<string, unknown>) => ({ colSpan: Number(colspan) > 1 ? Number(colspan) : undefined, rowSpan: Number(rowspan) > 1 ? Number(rowspan) : undefined });

// A stored body, drawn on the server from validated JSON: no editor, no ProseMirror view and no client JavaScript. The extension list is the
// editor's own (shared/rich-text), so what is drawn is exactly what can be written. Links, images, checklists and tables are drawn by hand, to decide every
// attribute that reaches the page; the rest uses the extensions' own output. Anything the schema does not know throws: the validator has
// refused it long before, and this is the second lock
// `lang` is for a page in another language than the text: the desk's preview
export const PostBody = async ({ doc, images = {}, lang }: { doc: JSONContent; images?: Record<string, Cover>; lang?: string }) => {
  const t = await getTranslations('Post');

  return (
  <div lang={lang} className={`${styles.body} t-body-lg`}>
    {renderToReactElement({
      extensions: richTextExtensions,
      content: doc,
      options: {
        nodeMapping: {
          heading: ({ node, children }) => (node.attrs.level === 2 ? <h2 className="t-heading-md">{children}</h2> : <h3 className="t-heading-sm">{children}</h3>),
          // role: Safari does not call a list without its bullets a list
          taskList: ({ children }) => (
            <ul role="list" className={styles.tasks}>
              {children}
            </ul>
          ),
          // Nothing to press: a drawing that says whether it is done, before the words
          taskItem: ({ node, children }) => (
            <li>
              <svg className={styles.box} viewBox="0 0 24 24" role="img" aria-label={t(node.attrs.checked ? 'task.done' : 'task.pending')} data-done={node.attrs.checked || undefined}>
                <rect x="3" y="3" width="18" height="18" rx="3" />
                {node.attrs.checked && <path d="M7.5 12.5l3 3l6 -6.5" />}
              </svg>
              <div className={styles.task}>{children}</div>
            </li>
          ),
          // Wider than a phone, it scrolls by itself and the page does not; the arrows scroll it for whoever has no mouse
          table: ({ children }) => (
            <div role="group" aria-label={t('table')} tabIndex={0} className={styles.scroll}>
              <table className={`${styles.table} t-body-md`}>
                <tbody>{children}</tbody>
              </table>
            </div>
          ),
          tableHeader: ({ node, parent, children }) => (
            // A row of nothing but titles names the columns; a title among data names its row
            <th scope={parent && !Array.from(parent.children).every((cell) => cell.type.name === 'tableHeader') ? 'row' : 'col'} {...spans(node.attrs)}>
              {children}
            </th>
          ),
          tableCell: ({ node, children }) => <td {...spans(node.attrs)}>{children}</td>,
          image: ({ node }) => {
            const { src, alt, width, height, mediaId, caption } = node.attrs;
            // A picture from the media module: its own variants in <picture> and the alt text the body holds (the revision's, not the record's). Missing or unfinished: nothing
            if (typeof mediaId === 'string') {
              if (!Object.hasOwn(images, mediaId)) return <></>;
              const cover = bodyPicture(images[mediaId], alt);
              const sizes = `(min-width: 45em) ${textColumn}px, 100vw`;
              const frame = `${styles.picture} ${shapes[photoShapeOf(cover.width, cover.height)]}`;
              const picture = (
                <picture className={caption ? undefined : frame}>
                  {cover.sources.map(({ type, srcSet }) => (
                    <source key={type} type={type} srcSet={srcSet} sizes={sizes} />
                  ))}
                  <img src={cover.fallback.src} srcSet={cover.fallback.srcSet} sizes={sizes} width={cover.width} height={cover.height} alt={cover.alt} loading="lazy" decoding="async" className={styles.image} />
                </picture>
              );
              // Only a picture with a caption is a figure: the others keep the markup they were published with
              return caption ? (
                <figure className={frame}>
                  {picture}
                  <figcaption className="t-body-sm">{caption}</figcaption>
                </figure>
              ) : (
                picture
              );
            }
            if (!isAllowedImageSrc(src)) return refuse('an image address');
            // Dimensions reserve the space; a picture without them would shift the text under it as it loads
            return (
              <picture className={`${styles.picture} ${shapes[photoShapeOf(width, height)]}`}>
                <img src={src} alt={alt ?? ''} width={width ?? undefined} height={height ?? undefined} loading="lazy" decoding="async" className={styles.image} />
              </picture>
            );
          },
        },
        markMapping: {
          link: ({ mark, children }) => {
            if (!isAllowedLinkHref(mark.attrs.href)) return refuse('a link address');
            return <a href={mark.attrs.href} rel="noopener noreferrer">{children}</a>;
          },
        },
        unhandledNode: ({ node }) => refuse(`node "${node.type.name}"`),
        unhandledMark: ({ mark }) => refuse(`mark "${mark.type.name}"`),
      },
    })}
  </div>
  );
};
