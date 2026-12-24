// The shape of a photo decides how wide the post's page draws it (picture-shape.module.css). It is known before the photo arrives

// The text's column in pixels (app/[locale]/reading-grid.css)
export const textColumn = 648;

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
