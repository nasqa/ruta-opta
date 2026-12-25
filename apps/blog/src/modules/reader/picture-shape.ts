// The shape of a photo decides how wide the post's page draws it (picture-shape.module.css). It is known before the photo arrives

// The text's column in pixels (app/[locale]/reading-grid.css), the page's own width without its margins, a margin, and the tallest a cover is: 40 lines
// of the body's size, which a laptop shows whole
export const textColumn = 648;
const [pageWidth, inset, coverHeight] = [1152, 24, 720];

// A camera's 4:3 comes out of the resizer as 1.332 as often as 1.334
const atLeast = (ratio: number, wanted: number) => ratio >= wanted - 0.01;

export const shapeOf = (width: number, height: number) => {
  const ratio = width / height;
  if (atLeast(ratio, 4 / 3)) return 'landscape';
  if (atLeast(ratio, 0.9)) return 'square';

  return atLeast(ratio, 2 / 3) ? 'portrait' : 'tall';
};

// A photo of the text. One almost as wide as the column fills it: two edges a few pixels apart look like a mistake. A clearly smaller one keeps its size,
// and one that does not say its size takes the column
export const photoShapeOf = (width: unknown, height: unknown) => {
  const [w, h] = [Number(width), Number(height)];
  if (!w || !h) return 'landscape';

  return w < textColumn * 0.75 ? 'small' : shapeOf(w, h);
};

// The cover on the post's own page (article-opening.module.css). A landscape one lies under the title, as wide as the page; any other stands beside the
// title on a desktop, where it would be tall and narrow under it. Its box is the largest of its own shape that fits there, is no taller than a laptop's
// screen and no larger than the photo itself: never cropped, never enlarged. A phone shows it from edge to edge, unless it is taller than a phone's own
// photo held upright. `sizes` says how wide the box is on each screen, so the browser takes the right file
export const coverPlace = (width: number, height: number) => {
  const shape = shapeOf(width, height);
  const [wide, tall] = [shape === 'landscape', shape === 'tall'];
  const scale = Math.min(1, coverHeight / height, wide ? pageWidth / width : 1);
  const box = { width: Math.round(width * scale), height: Math.round(height * scale) };
  // A tall one takes four fifths of the phone's column
  const phone = `(max-width: 35.99em) ${tall ? `calc(80vw - ${Math.round(inset * 1.6)}px)` : '100vw'}`;
  const [column, half, margins] = [Math.min(box.width, textColumn), Math.min(box.width, pageWidth / 2), inset * 2];
  const sizes = wide
    ? `${phone}, (min-width: ${box.width + margins}px) ${box.width}px, calc(100vw - ${margins}px)`
    : `${phone}, (max-width: ${column + margins - 1}px) calc(100vw - ${margins}px), (max-width: 61.99em) ${column}px, (min-width: ${half * 2 + margins}px) ${half}px, calc(50vw - ${inset}px)`;

  return { place: wide ? ('wide' as const) : ('beside' as const), tall, ...box, sizes };
};
