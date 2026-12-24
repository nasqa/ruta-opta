import { IconCircleCheckFilled, IconCircleDashed, IconCircleHalf2, IconCircleOff, IconCloudUpload } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { PostStatus } from './dto';
import styles from './post-state.module.css';

// The state of a post is a badge: it informs, and nothing happens when it is pressed. All four are made alike (an icon, a word, a soft surface, one height) and told
// apart by the icon and the tone. The icon is how full a circle is: a draft is still an outline, half of it is in someone else's hands while it is reviewed, and it
// is whole when it is out. A post taken down is a circle crossed out, never a draft's
const icons = { draft: IconCircleDashed, in_review: IconCircleHalf2, published: IconCircleCheckFilled, unpublished: IconCircleOff } as const;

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
