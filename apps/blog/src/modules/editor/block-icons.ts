import { IconBlockquote, IconH2, IconH3, IconLetterT, IconList, IconListNumbers, IconPhoto, IconSeparatorHorizontal } from '@tabler/icons-react';
import type { Insertable } from './blocks';

export const blockIcons: Record<Insertable, typeof IconList> = {
  text: IconLetterT,
  h2: IconH2,
  h3: IconH3,
  bullets: IconList,
  numbers: IconListNumbers,
  quote: IconBlockquote,
  photo: IconPhoto,
  divider: IconSeparatorHorizontal,
};
