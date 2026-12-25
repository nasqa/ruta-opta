import { VisuallyHidden } from '@mantine/core';
import { IconArrowBackUp, IconCircleCheckFilled, IconCircleDashed, IconCircleOff, IconCloudUpload, IconHourglass } from '@tabler/icons-react';
import type { ComponentProps, ReactNode } from 'react';
import type { PostStatus } from './dto';
import styles from './post-state.module.css';

// The state of a post is one badge: it informs, and nothing happens when it is pressed. All are made alike (an icon, a word, a soft surface, one height) and told
// apart by the icon and the tone: a draft is still an outline, one in review waits for somebody, it is a whole circle when it is out, a post taken down is a circle
// crossed out, never a draft's, and one the editors gave back is an arrow that comes back. One that is out and has something its readers do not see is a state of its own, never a second badge: two of them broke the rhythm of
// the list. No icon of these is on another control of the desk or of the editor: a half-filled disc is the theme's (site-shell)
const icons = { draft: IconCircleDashed, in_review: IconHourglass, published: IconCircleCheckFilled, unpublished: IconCircleOff, changed: IconCloudUpload, returned: IconArrowBackUp } as const;

// What a post is, or, while it is that, the name of its own that a published one with changes and a returned draft have
type Props = Omit<ComponentProps<'span'>, 'children'> & {
  state: PostStatus | 'changed' | 'returned';
  // The name of the state, in words: the icon and the colour only repeat it
  children: ReactNode;
  // What the state is, whole, for who hears it, where its name is short
  whole?: string;
};

export const PostState = ({ state, children, whole, className = '', ...others }: Props) => {
  const Icon = icons[state];

  return (
    <span className={`${styles.state} ${className} t-body-sm`} {...others}>
      <span className={styles.badge} data-status={state}>
        <Icon size={16} aria-hidden="true" />
        {whole ? (
          <>
            <span aria-hidden="true">{children}</span>
            <VisuallyHidden>{whole}</VisuallyHidden>
          </>
        ) : (
          children
        )}
      </span>
    </span>
  );
};
