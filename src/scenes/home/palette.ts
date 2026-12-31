/**
 * Colours of the home diorama, taken from the cover art's mood: cream plaster, honey oak,
 * dusty blue, sage and a sunny painted park. Kept in one place so gate G2 can retune the room.
 */
export const HOME_PALETTE = {
  clear: '#EFE6D6',
  plaster: '#F2E5CE',
  plasterShade: '#E6D6BB',
  baseboard: '#E9DCC4',
  oak: '#B98E66',
  oakDark: '#9C7250',
  oakSeam: '#86613F',
  frame: '#B88A5E',
  rug: '#8FA6B2',
  rugBorder: '#B5C5CC',
  rugWeave: '#7A929F',
  linen: '#F3E8D2',
  chambray: '#8EA7B1',
  sage: '#9CB28F',
  sageDark: '#7F9874',
  cushion: '#EDE2CC',
  foodBowl: '#C8977A',
  waterBowl: '#A9BEC6',
  bowlInside: '#F2E9DA',
  water: '#9CC4D4',
  wicker: '#B98D5C',
  wickerDark: '#8F6A43',
  ball: '#D8B24A',
  ballSeam: '#F4ECD8',
  ropeCream: '#EADDC4',
  ropeBlue: '#7F9DB0',
  sunbeam: '#FFF3D9',
  blob: '#3B3128',
  /** Marks on the floor while arranging: the ink and paper of the controls on the room. */
  markInk: '#222233',
  markPaper: '#FFFDF8',
} as const;

/** Food shown in the bowl, by food id. Muted so the dogs stay the brightest thing in the room. */
export const FOOD_COLOURS = {
  kibble: '#9C6C47',
  salmon: '#D59A82',
  chicken: '#E2C99B',
  biscuit: '#C89552',
} as const;

/** The painted view through the window. */
export const PARK_PALETTE = {
  skyTop: '#BCD3DA',
  skyHaze: '#F3E9CC',
  horizon: '#F7EDD4',
  building: ['#C9A08A', '#BF927C', '#D2AE95'],
  buildingWindow: '#EBDCCB',
  trunk: '#7E6652',
  leaf: ['#8DB57A', '#6F9C63', '#A8C98D', '#5C8556', '#B7D39A'],
  lawn: '#A6C67F',
  lawnShade: '#8FB46D',
  path: '#C9917A',
  pathEdge: '#AA7660',
  hydrangea: ['#A9B8E0', '#C3B2DC', '#E3B7C9', '#B8D0E8', '#EEE6D2'],
} as const;
