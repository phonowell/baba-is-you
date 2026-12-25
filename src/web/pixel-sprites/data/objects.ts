import { recolorSprite } from '../recolor.js'
import { OFFICIAL_OBJECT_SPRITES } from './objects-official.js'
import { PLANTS, NATURAL_OBJECTS } from './objects-nature.js'
import { ITEMS, OBSTACLES_AND_PICKUPS, PROPS } from './objects-props.js'

import type { PixelSprite } from '../types.js'

// Standalone object nouns — props, plants, interactables.
const official = (name: string): PixelSprite => {
  const sprite = OFFICIAL_OBJECT_SPRITES[name]
  if (!sprite) throw new Error(`no official sprite named '${name}'`)
  return sprite
}

export const OBJECT_SPRITES: Record<string, PixelSprite> = {
  ...ITEMS,
  ...PLANTS,
  ...OBSTACLES_AND_PICKUPS,
  // --- Promoted official silhouettes: same shape, hand-drawn palette ---
  // Facet linework becomes light edges over a filled saturated body.
  gem: recolorSprite(official('gem'), {
    palette: {
      e: '#ffc4de',
      m: '#ff5fa8',
      l: '#ff87c0',
      d: '#c93377',
      w: '#ffffff',
    },
    map: { a: 'e' },
    fill: 'm',
    shade: { m: { light: 'l', dark: 'd' } },
    set: [
      [0, 8, 5, 'w'],
      [0, 9, 6, 'w'],
      [1, 8, 5, 'w'],
      [1, 9, 6, 'w'],
      [2, 8, 5, 'w'],
      [2, 9, 6, 'w'],
    ],
  }),
  fish: NATURAL_OBJECTS.fish,
  // Official layers are real parts: a = buns, b = lettuce, c = patty; the
  // bun holes are sesame gaps, filled cream.
  burger: recolorSprite(official('burger'), {
    palette: {
      u: '#f0a44e',
      l: '#ffd08a',
      d: '#c67b2e',
      s: '#fff0c0',
      g: '#7ed321',
      p: '#7a4526',
      P: '#5a2f18',
    },
    map: { a: 'u', b: 'g', c: 'p' },
    fill: 's',
    shade: { u: { light: 'l', dark: 'd' }, p: { dark: 'P' } },
  }),
  // Blue bucket: handle light metal, b rim band, c dark hollow interior.
  bucket: recolorSprite(official('bucket'), {
    palette: {
      u: '#4aa3e0',
      l: '#7cc3f2',
      d: '#2e78b5',
      h: '#c9d6e0',
      i: '#173a5c',
    },
    map: { a: 'u', b: 'd', c: 'i' },
    bands: [['u', 0, 6, 'h']],
    shade: { u: { light: 'l', dark: 'd' } },
  }),
  // Red car: a body+greenhouse, b roof glass/door trim/wheels, c pillars.
  car: recolorSprite(official('car'), {
    palette: {
      m: '#f05555',
      l: '#ff8a7a',
      d: '#c23a3a',
      w: '#bfe8ff',
      t: '#2e2e38',
      h: '#ffe066',
    },
    map: { a: 'm', b: 'd', c: 'd' },
    bands: [
      ['d', 6, 7, 'w'], // roof glass front/rear
      ['m', 8, 11, 'w', 5, 19], // greenhouse panes between pillars
      ['d', 12, 19, 'm'], // door-panel speckle merges into the body
      ['d', 20, 24, 't'], // wheels
    ],
    shade: { m: { light: 'l', dark: 'd' }, w: { dark: 't', darkAbove: 0.9 } },
    set: [
      [0, 21, 12, 'h'],
      [1, 21, 12, 'h'],
      [2, 21, 12, 'h'],
    ],
  }),
  // Shopping cart: a top rail, b basket, c wheels, d legs — red cart.
  cart: recolorSprite(official('cart'), {
    palette: {
      r: '#c23b36',
      m: '#f0564f',
      l: '#ff8a7d',
      t: '#33333d',
      g: '#8a95a0',
    },
    map: { a: 'r', b: 'm', c: 't', d: 'g' },
    shade: { m: { light: 'l' } },
  }),
  // Sitting cat: a body, b face features, c leg shadows — orange tabby.
  cat: recolorSprite(official('cat'), {
    palette: {
      m: '#ff9e3d',
      l: '#ffcf7d',
      d: '#d9751e',
      e: '#26262f',
    },
    map: { a: 'm', b: 'e', c: 'd' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Donut: a frosting, b dough underside, c dark edge — pink frosting.
  donut: recolorSprite(official('donut'), {
    palette: {
      m: '#ff7ab8',
      l: '#ffadd4',
      b: '#d98c4a',
      c: '#8a5426',
      s: '#fff0c0',
    },
    map: { a: 'm', b: 'b', c: 'c' },
    shade: { m: { light: 'l' } },
    set: [0, 1, 2].flatMap((f) => [
      [f, 6, 5, 's'],
      [f, 13, 4, 's'],
      [f, 16, 7, 's'],
      [f, 9, 14, 's'],
    ]),
  }),
  // Lantern lamp: a dark frame, b warm glass, c bright bulb core.
  lamp: recolorSprite(official('lamp'), {
    palette: {
      a: '#4a4a58',
      g: '#ffe9a8',
      c: '#fff7d0',
      d: '#33333d',
    },
    map: { a: 'a', b: 'g', c: 'c' },
    bands: [['a', 21, 24, 'd']],
  }),
  // Castle tower: a battlement, b stone body, c window/door darks.
  tower: recolorSprite(official('tower'), {
    palette: {
      t: '#7d8a9c',
      m: '#b8c2d0',
      l: '#dde4ec',
      d: '#8a96a8',
      c: '#3a3a46',
    },
    map: { a: 't', b: 'm', c: 'c' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Locomotive: a boiler body, b chassis/wheel darks, c wheel metal; the
  // enclosed cab gaps fill as glass.
  train: recolorSprite(official('train'), {
    palette: {
      m: '#e5533b',
      l: '#ff8a6a',
      d: '#a83a28',
      t: '#2e2e38',
      w: '#8a95a0',
      g: '#bfe8ff',
    },
    map: { a: 'm', b: 't', c: 'w' },
    fill: 'g',
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Banana: b pale body -> ripe yellow, a edge -> deeper yellow, stem brown.
  banana: recolorSprite(official('banana'), {
    palette: {
      y: '#ffd93c',
      l: '#ffe98a',
      d: '#d9a520',
      s: '#8a5a1e',
    },
    map: { a: 'd', b: 'y' },
    bands: [['d', 0, 3, 's']],
    shade: { y: { light: 'l', dark: 'd' } },
  }),
  // Slime blob: b marks the face up top and dark drips underneath.
  blob: recolorSprite(official('blob'), {
    palette: {
      m: '#6fd94a',
      l: '#a3ef7d',
      d: '#3d9e2e',
      e: '#1e4d1e',
    },
    map: { a: 'm', b: 'd' },
    bands: [['d', 0, 9, 'e']],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Sitting dog facing right: b face marks, tail up on the left.
  dog: recolorSprite(official('dog'), {
    palette: {
      m: '#c98a4b',
      l: '#e8b878',
      d: '#9e6530',
      e: '#26262f',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Brick wall matching the authored wall palette: b mortar, a brick.
  dreamwall: recolorSprite(official('dreamwall'), {
    palette: {
      m: '#46537a',
      l: '#5a6a96',
      d: '#39415c',
      g: '#1a1f2e',
    },
    map: { a: 'm', b: 'g' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Drum: b drumhead cream, a red shell; the side columns are stand legs.
  drum: recolorSprite(official('drum'), {
    palette: {
      m: '#e5533b',
      l: '#ff8a6a',
      d: '#a83a28',
      h: '#f0e0c0',
      t: '#4a4a58',
    },
    map: { a: 'm', b: 'h' },
    bands: [
      ['m', 9, 10, 't', 0, 3],
      ['m', 9, 10, 't', 20, 24],
      ['m', 11, 19, 't'],
    ],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Yellow chick: b face marks; tiny orange beak stamped on.
  fofo: recolorSprite(official('fofo'), {
    palette: {
      m: '#ffd93c',
      l: '#ffec8a',
      d: '#e0a91e',
      e: '#26262f',
      o: '#ff8c3a',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
    set: [0, 1, 2].flatMap((f) => [
      [f, 13, 10, 'o'],
      [f, 13, 11, 'o'],
    ]),
  }),
  // Guitar: a wood body+neck, b sound hole and fret marks.
  guitar: recolorSprite(official('guitar'), {
    palette: {
      m: '#d98c3a',
      l: '#f0b060',
      d: '#a86428',
      e: '#4a2c14',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Little antennaed blob: b face band.
  it: recolorSprite(official('it'), {
    palette: {
      m: '#a06ee0',
      l: '#c9a3f5',
      d: '#7a4ec2',
      e: '#26262f',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Black cat with yellow eyes, sitting.
  jiji: recolorSprite(official('jiji'), {
    palette: {
      m: '#3d3d4d',
      l: '#5c5c70',
      d: '#2a2a36',
      e: '#ffd93c',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Padlock: brass body, silver shackle on top rows, dark keyhole.
  lock: recolorSprite(official('lock'), {
    palette: {
      m: '#f0b429',
      l: '#ffd97a',
      d: '#b8860b',
      h: '#c9d6e0',
      e: '#4a3210',
    },
    map: { a: 'm', b: 'e' },
    bands: [['m', 0, 8, 'h']],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Green blob monster: b face marks.
  monster: recolorSprite(official('monster'), {
    palette: {
      m: '#5fc94a',
      l: '#8fe87d',
      d: '#3d9e2e',
      e: '#1e4d1e',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Jeans: b marks the waistband/cuff shading — denim blue.
  pants: recolorSprite(official('pants'), {
    palette: {
      m: '#4a7ac2',
      l: '#74a3e0',
      d: '#3560a8',
    },
    map: { a: 'm', b: 'd' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Diamond ring: a is the gem on top, b the gold band.
  ring: recolorSprite(official('ring'), {
    palette: {
      e: '#7ad9f0',
      E: '#c8f4ff',
      D: '#48aed0',
      m: '#f0b429',
      l: '#ffd97a',
      d: '#b8860b',
      w: '#ffffff',
    },
    map: { a: 'e', b: 'm' },
    shade: {
      e: { light: 'E', dark: 'D' },
      m: { light: 'l', dark: 'd' },
    },
    set: [
      [0, 12, 2, 'w'],
      [1, 12, 2, 'w'],
      [2, 12, 2, 'w'],
    ],
  }),
  // Road tile: a curb edge, b asphalt; dashed center line added.
  road: recolorSprite(official('road'), {
    palette: {
      k: '#c9c9d4',
      a: '#3f3f4a',
      y: '#ffd93c',
    },
    map: { a: 'k', b: 'a' },
    set: [0, 1, 2].flatMap((f) => [
      [f, 11, 4, 'y'],
      [f, 11, 5, 'y'],
      [f, 11, 9, 'y'],
      [f, 11, 10, 'y'],
      [f, 11, 14, 'y'],
      [f, 11, 15, 'y'],
      [f, 11, 19, 'y'],
    ]),
  }),
  // Saxophone: a brass body, b key/hole darks.
  sax: recolorSprite(official('sax'), {
    palette: {
      m: '#f0b429',
      l: '#ffd97a',
      d: '#b8860b',
      e: '#4a3210',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  seed: NATURAL_OBJECTS.seed,
  // Sprout: leaves green, b leaf shadows, soil mound at the base.
  sprout: recolorSprite(official('sprout'), {
    palette: {
      g: '#6fd94a',
      l: '#a3ef7d',
      d: '#3d9e2e',
      s: '#8a5a2e',
    },
    map: { a: 'g', b: 'd' },
    bands: [['g', 17, 24, 's']],
    shade: { g: { light: 'l', dark: 'd' } },
  }),
  // Railroad track: b steel rails, a wooden ties.
  track: recolorSprite(official('track'), {
    palette: {
      r: '#8a95a0',
      R: '#b8c2cc',
      t: '#8a5a2e',
      T: '#6b4220',
    },
    map: { a: 't', b: 'r' },
    shade: { r: { light: 'R' }, t: { dark: 'T' } },
  }),
  // Turnip: green tops on y<8, cream root with purple blush below.
  turnip: recolorSprite(official('turnip'), {
    palette: {
      g: '#6fd94a',
      G: '#a3ef7d',
      d: '#3d9e2e',
      m: '#f0e8f0',
      p: '#c9a0d0',
    },
    map: { a: 'm', b: 'd' },
    bands: [['m', 0, 7, 'g']],
    shade: {
      m: { dark: 'p', darkAbove: 0.62 },
      g: { light: 'G' },
    },
  }),
  // Climbing vine: green leaves, b darker leaf centers.
  vine: recolorSprite(official('vine'), {
    palette: {
      g: '#4ab848',
      l: '#7dd977',
      d: '#2e7d32',
    },
    map: { a: 'g', b: 'd' },
    shade: { g: { light: 'l', dark: 'd' } },
  }),
  // Pink worm: b face marks at the right end.
  worm: recolorSprite(official('worm'), {
    palette: {
      m: '#f09aa8',
      l: '#ffc4cf',
      d: '#d4687a',
      e: '#26262f',
    },
    map: { a: 'm', b: 'e' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Direction arrow: saturated blue.
  arrow: recolorSprite(official('arrow'), {
    palette: {
      m: '#4aa3e0',
      l: '#7cc3f2',
      d: '#2e78b5',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  book: PROPS.book,
  // Plain circle: warm orange ball, light/shade kept to the corners so the
  // flat shape does not split into two diagonal halves.
  circle: recolorSprite(official('circle'), {
    palette: {
      m: '#ff8c3a',
      l: '#ffbe7a',
      d: '#d96a10',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd', lightBelow: 0.22, darkAbove: 0.8 } },
  }),
  // Crystal cluster: facet linework light over a filled cyan body.
  crystal: recolorSprite(official('crystal'), {
    palette: {
      e: '#d0f4ff',
      m: '#5fc4e8',
      l: '#8adcf5',
      d: '#3a9ec2',
      w: '#ffffff',
    },
    map: { a: 'e' },
    fill: 'm',
    shade: { m: { light: 'l', dark: 'd' } },
    set: [
      [0, 5, 3, 'w'],
      [1, 5, 3, 'w'],
      [2, 5, 3, 'w'],
    ],
  }),
  // Eye: dark outline+lashes, white ball, blue iris, dark pupil, sparkle.
  eye: recolorSprite(official('eye'), {
    palette: {
      e: '#3a3a46',
      w: '#f5f5f0',
      i: '#4aa3e0',
      p: '#1e1e26',
    },
    map: { a: 'e' },
    fill: 'w',
    set: [0, 1, 2].flatMap((f) => [
      [f, 11, 10, 'i'],
      [f, 12, 10, 'i'],
      [f, 10, 11, 'i'],
      [f, 11, 11, 'p'],
      [f, 12, 11, 'p'],
      [f, 13, 11, 'i'],
      [f, 11, 12, 'p'],
      [f, 12, 12, 'p'],
      [f, 11, 13, 'i'],
      [f, 12, 13, 'i'],
      [f, 13, 12, 'i'],
      [f, 10, 10, 'w'],
    ]),
  }),
  foot: NATURAL_OBJECTS.foot,
  // Hi-hat: brass cymbal discs up top, dark stand below.
  hihat: recolorSprite(official('hihat'), {
    palette: {
      y: '#f0b429',
      l: '#ffd97a',
      d: '#b8860b',
      t: '#4a4a58',
    },
    map: { a: 'y' },
    bands: [['y', 11, 24, 't']],
    shade: { y: { light: 'l', dark: 'd' } },
  }),
  // House: red roof rows, cream walls, dark interior shows through the
  // window/door cutouts.
  house: recolorSprite(official('house'), {
    palette: {
      r: '#c94a3a',
      R: '#e8756a',
      w: '#f0e8d0',
      i: '#2e2e38',
    },
    map: { a: 'w' },
    bands: [['w', 0, 5, 'r']],
    fill: 'i',
    shade: { r: { light: 'R' } },
  }),
  // Switch lever: dark base, red arm with a brighter knob up top.
  lever: recolorSprite(official('lever'), {
    palette: {
      t: '#4a4a58',
      T: '#33333d',
      r: '#e5533b',
      l: '#ff8a6a',
    },
    map: { a: 't' },
    bands: [
      ['t', 3, 12, 'r'],
      ['r', 3, 7, 'l'],
    ],
    shade: { t: { dark: 'T' } },
  }),
  // Lift platform: steel blue-gray.
  lift: recolorSprite(official('lift'), {
    palette: {
      m: '#8a95a0',
      l: '#b8c2cc',
      d: '#5c6a78',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Green lizard: head top-left, tail curling bottom-right; eye dotted on.
  lizard: recolorSprite(official('lizard'), {
    palette: {
      m: '#5fc94a',
      l: '#8fe87d',
      d: '#3d9e2e',
      e: '#1e4d1e',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
    set: [
      [0, 7, 3, 'e'],
      [1, 7, 3, 'e'],
      [2, 7, 3, 'e'],
    ],
  }),
  piano: PROPS.piano,
  // The pixel object: one saturated blue square, corner-only shading.
  pixel: recolorSprite(official('pixel'), {
    palette: {
      m: '#4a8ae8',
      l: '#7ab0f5',
      d: '#3568c8',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd', lightBelow: 0.22, darkAbove: 0.8 } },
  }),
  // Plane: light body, red tail fin at the left.
  plane: recolorSprite(official('plane'), {
    palette: {
      m: '#e8ecf4',
      l: '#ffffff',
      d: '#b0b8c8',
      r: '#f05555',
    },
    map: { a: 'm' },
    bands: [['m', 7, 9, 'r', 0, 5]],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Purple planet with a golden ring (two diagonal bands).
  planet: recolorSprite(official('planet'), {
    palette: {
      m: '#7a6ee0',
      l: '#a89bf5',
      d: '#5a48b8',
      r: '#f0b429',
    },
    map: { a: 'm' },
    bands: [
      ['m', 14, 22, 'r', 0, 10],
      ['m', 2, 7, 'r', 16, 24],
    ],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Potato: warm brown blob.
  potato: recolorSprite(official('potato'), {
    palette: {
      m: '#c9975a',
      l: '#e0b878',
      d: '#9e7038',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Pumpkin: orange ribs with a green stem on top.
  pumpkin: recolorSprite(official('pumpkin'), {
    palette: {
      m: '#ff8c2e',
      l: '#ffb060',
      d: '#d96a10',
      s: '#5a8a2e',
    },
    map: { a: 'm' },
    bands: [['m', 1, 5, 's', 10, 16]],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  selector: PROPS.selector,
  // Scallop shell: pink fan, rib grooves stay open.
  shell: recolorSprite(official('shell'), {
    palette: {
      m: '#ff9ab8',
      l: '#ffc4d8',
      d: '#e06a90',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Signpost: wooden board, darker post below.
  sign: recolorSprite(official('sign'), {
    palette: {
      b: '#a86b32',
      l: '#c98d4e',
      d: '#7a4e20',
      t: '#5c3a18',
      e: '#3a2a10',
    },
    map: { a: 'b' },
    bands: [['b', 17, 24, 't']],
    shade: { b: { light: 'l', dark: 'd' } },
    set: [0, 1, 2].flatMap((f) => [
      [f, 5, 4, 'e'],
      [f, 19, 4, 'e'],
    ]),
  }),
  // Rounded square: soft purple block, corner-only shading.
  square: recolorSprite(official('square'), {
    palette: {
      m: '#a06ee0',
      l: '#c9a3f5',
      d: '#7a4ec2',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd', lightBelow: 0.22, darkAbove: 0.8 } },
  }),
  // Tooth row: white teeth, gum-pink roots.
  teeth: recolorSprite(official('teeth'), {
    palette: {
      m: '#f0f0e8',
      l: '#ffffff',
      d: '#c8c8b8',
      g: '#f08a9a',
    },
    map: { a: 'm' },
    bands: [
      ['m', 0, 2, 'g'],
      ['m', 21, 24, 'g'],
    ],
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Triangle: saturated yellow, corner-only shading.
  triangle: recolorSprite(official('triangle'), {
    palette: {
      m: '#ffd93c',
      l: '#ffe98a',
      d: '#d9a520',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd', lightBelow: 0.22, darkAbove: 0.8 } },
  }),
  // Egg: warm cream shell.
  egg: recolorSprite(official('egg'), {
    palette: {
      m: '#f5e8cc',
      l: '#fff8e4',
      d: '#d4bb90',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  // Wind swirls: icy blue-white.
  wind: recolorSprite(official('wind'), {
    palette: {
      m: '#bfe8ff',
      l: '#f0fbff',
      d: '#8ac4e8',
    },
    map: { a: 'm' },
    shade: { m: { light: 'l', dark: 'd' } },
  }),
  bee: NATURAL_OBJECTS.bee,
  clock: PROPS.clock,
}
