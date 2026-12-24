import styles from './mark-cover.module.css';

// The outline of the mark (opta-icon.svg, whose trace it follows within a third of a unit of 420), in one short path that stays smooth when it is enlarged
const mark =
  'M213.1 68.1C270.4 68.3 317.1 99.8 342.8 150.3C366 195.6 365.5 251.4 341.8 296.3C335.6 308.1 329 321.9 313.2 319.9C299.6 318.1 292.4 304.5 297 292C298.9 286.6 302.4 281.2 304.8 275.8C321.3 239 320.1 198.3 299.2 163.4C269.3 113.4 207.7 99.5 157.8 128C117.8 150.8 98.1 196.7 106.2 241.6C111.7 272.1 131.8 297.8 162.1 306.4C195.8 316 226.3 296.8 242.5 267.8C247.7 258.5 251.5 249.4 263.8 248.6C279 247.5 289 261.7 284.8 275.8C282.4 284.2 274.2 296.8 269 304C236.8 347.7 183.5 364.3 133.2 342C91 323.2 65.7 282.6 61 237.5C57.4 203.2 63.5 173.4 80.9 143.5C99.8 111 133.4 84.5 169.6 74.3C183.5 70.3 198.6 68 213.1 68.1Z';

// The cover of a post that has no photo: a large crop of Opta's own mark, in the theme's colours. Part of the HTML, so there is nothing to download and nothing that
// can fail to arrive. Decoration: the title beside it names the post. `crop` comes from mark-crops.ts
export const MarkCover = ({ crop, className = '' }: { crop: string; className?: string }) => (
  <svg viewBox={crop} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" className={`${styles.field} ${className}`}>
    <path d={mark} />
  </svg>
);
