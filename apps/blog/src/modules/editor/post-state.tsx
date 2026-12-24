import { IconCircleCheckFilled, IconCircleDashed, IconCircleOff, IconCloudUpload, IconHourglass } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { PostStatus } from './dto';
import styles from './post-state.module.css';

// The state of a post is a badge: it informs, and nothing happens when it is pressed. All four are made alike (an icon, a word, a soft surface, one height) and told
// apart by the icon and the tone: a draft is still an outline, one in review waits for somebody, it is a whole circle when it is out, and a post taken down is a circle
// crossed out, never a draft's. No icon of these is on another control of the desk or of the editor: a half-filled disc is the theme's (site-shell)
const icons = { draft: IconCircleDashed, in_review: IconHourglass, published: IconCircleCheckFilled, unpublished: IconCircleOff } as const;

type Props = {
  status: PostStatus;
  // The name of the state, in words: the icon and the colour only repeat it
  children: ReactNode;
  // What is still to be done about it ("Cambios sin publicar")
  pending?: ReactNode;
};

export const PostState = ({ status, children, pending }: Props) => {
  const Icon = icons[status];

  return (
    <span className={`${styles.state} t-body-sm`}>
      <span className={styles.badge} data-status={status}>
        <Icon size={16} aria-hidden="true" />
        {children}
      </span>
      {pending && (
        <span className={styles.badge} data-pending="">
          <IconCloudUpload size={16} aria-hidden="true" />
          {pending}
        </span>
      )}
    </span>
  );
};
