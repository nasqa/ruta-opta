// Windows on the mark (mark-cover.tsx), as viewBoxes of its 420 by 420 drawing. Each is 3:2, a card's shape, and still reads in the square a phone cuts from its middle.
// The mark's inner end is whole in a window or out of it: a piece of it at an edge looks like a stain
const crops = ['190 150 270 180', '20 20 420 280', '-50 185 285 190', '-90 80 320 213', '130 36 315 210', '50 50 240 160', '185 215 210 140', '-30 -10 360 240'];

const cropOf = (id: string) => [...id].reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 0) % crops.length;

// One for each post of a list, from its id, so it is the same on every visit. Two alike beside each other would look like a mistake: the later one takes the next
// that none of the ones before it has
export const markCrops = (ids: string[]) =>
  ids.reduce<string[]>((taken, id) => {
    const start = cropOf(id);
    const inTurn = crops.map((_, step) => crops[(start + step) % crops.length]);
    return [...taken, inTurn.find((crop) => !taken.includes(crop)) ?? inTurn[0]];
  }, []);
