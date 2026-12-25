import { IconBlockquote, IconH2, IconH3, IconInfoSquare, IconLetterT, IconList, IconListCheck, IconListNumbers, IconPhoto, IconSeparatorHorizontal, IconTable } from '@tabler/icons-react';
import type { Insertable } from './blocks';

export const blockIcons: Record<Insertable, typeof IconList> = {
  text: IconLetterT,
  h2: IconH2,
  h3: IconH3,
  bullets: IconList,
  numbers: IconListNumbers,
  tasks: IconListCheck,
  quote: IconBlockquote,
  callout: IconInfoSquare,
  photo: IconPhoto,
  table: IconTable,
  divider: IconSeparatorHorizontal,
};
