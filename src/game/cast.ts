import { Body, Hair, Hat, Look } from '../render/people';

const SK = [0xf3c7a0, 0xe0a578, 0xc08457, 0x935d3c, 0x6b432e];
export interface Person { name: string; look: Look }

/** name, body, skin, shirt, sleeve, pants, legs, shoes, hair, hairColor, hat, hatColor, shades, pattern */
const p = (name: string, body: Body, skin: number, shirt: number, sleeve: Look['sleeve'], pants: number, legs: Look['legs'], shoes: number, hair: Hair = 'short', hairColor = 0x3a2a24, hat: Hat = 'none', hatColor = 0xffffff, shades = false, pattern?: number): Person =>
  ({ name, look: { body, skin: SK[skin], shirt, sleeve, pants, legs, shoes, hair, hairColor, hat, hatColor, shades, pattern } });

export const HERO = p('Jason', 'male', 1, 0xb9bcc4, 'none', 0x35598f, 'long', 0x54392b, 'buzz', 0x4a3226);
export const STORY = {
  brian: p('Brian', 'large', 0, 0x2f9aa0, 'short', 0xc9b48a, 'short', 0x7a5236, 'beard', 0xb9b2aa, 'cap', 0x23365c, true, 0xf6e6b4),
  dale: p('Dale', 'male', 0, 0xf7f0e2, 'none', 0xe58f3a, 'short', 0xf7f0e2, 'mohawk', 0xe0b04a, 'none', 0, true),
  roxanne: p('Roxanne', 'female', 1, 0xe2508a, 'none', 0x4d6fae, 'short', 0xf7f0e2, 'bun', 0xb0502c, 'none', 0, true),
  marisol: p('Marisol', 'female', 2, 0x3a2a52, 'long', 0x1d1a24, 'long', 0xe2508a, 'long', 0x1d1a24, 'none', 0, true),
  ray: p('Gator Ray', 'large', 1, 0x5a6a3a, 'none', 0x4a4456, 'long', 0x3a2a24, 'beard', 0x8a4a24, 'straw', 0xc9a45a),
  olga: p('Olga', 'large', 0, 0xf08434, 'long', 0x23365c, 'long', 0x1d1a24, 'bun', 0xf0d890, 'beanie', 0x23365c),
  sterling: p('Sterling', 'male', 0, 0xf7f0e2, 'long', 0xf7f0e2, 'long', 0x7a5236, 'short', 0xd8d4d0, 'none', 0, true, 0xf6cf4e),
  goon: p('Hired Muscle', 'large', 1, 0x2b2735, 'none', 0x4a4456, 'long', 0x1d1a24, 'buzz', 0x1d1a24, 'none', 0, true),
};
export const LAW = {
  cop: p('Deputy', 'male', 1, 0x9aa88a, 'short', 0x3c4a3c, 'long', 0x1d1a24, 'buzz', 0x3a2a24, 'police', 0x3c4a3c, true),
  cop2: p('Deputy', 'female', 3, 0x9aa88a, 'short', 0x3c4a3c, 'long', 0x1d1a24, 'bun', 0x1d1a24, 'police', 0x3c4a3c),
  swat: p('Tactical', 'large', 1, 0x2d3344, 'long', 0x23283a, 'long', 0x14121c, 'none', 0, 'helmet', 0x2d3344),
};

export const TOWNSPEOPLE: Person[] = [
  p('Marlon', 'male', 3, 0xe2503f, 'short', 0xf0e2c0, 'short', 0xf7f0e2, 'short', 0x1d1a24, 'straw', 0xf0cf7a, false, 0xf7f0e2),
  p('Tina', 'female', 0, 0xf08fb0, 'none', 0x4d6fae, 'short', 0xf7f0e2, 'long', 0xc4622e),
  p('Big Lou', 'large', 0, 0x7fb6d8, 'short', 0x8a6a4a, 'short', 0x54392b, 'none', 0, 'cap', 0xe2503f),
  p('Rosa', 'female', 2, 0xf2c53d, 'none', 0xf7f0e2, 'short', 0xc98a5a, 'long', 0x241a20),
  p('Dwight', 'male', 4, 0x7a5aa8, 'short', 0x4a4456, 'long', 0x1d1a24, 'buzz', 0x1d1a24),
  p('Gus', 'large', 1, 0xf7f0e2, 'none', 0x35598f, 'long', 0x54392b, 'beard', 0x8b8590, 'cap', 0x2f7b62),
  p('Mei', 'female', 0, 0x23a99e, 'short', 0x2b2735, 'long', 0xe2503f, 'bun', 0x1d1a24, 'none', 0, true),
  p('Hector', 'male', 2, 0xf08434, 'short', 0x4d6fae, 'long', 0x54392b, 'short', 0x1d1a24, 'cowboy', 0xa66a3c),
  p('Skye', 'female', 0, 0xb7e3da, 'none', 0xe2508a, 'short', 0xf7f0e2, 'pony', 0xf0c860, 'visor', 0xf7f0e2),
  p('Walt', 'male', 0, 0xdac8a0, 'long', 0x8a7a5a, 'long', 0x54392b, 'short', 0xd8d4d0, 'straw', 0xe0c890),
  p('Darnell', 'large', 4, 0xf2c53d, 'none', 0x2b2735, 'short', 0xf7f0e2, 'afro', 0x1d1a24),
  p('Priya', 'female', 2, 0xc04a7a, 'long', 0x5a3a6a, 'long', 0x3a2a24, 'long', 0x1d1a24),
  p('Chuck', 'large', 0, 0xe2503f, 'short', 0xc9b48a, 'short', 0xf7f0e2, 'short', 0xb0602c, 'none', 0, true, 0xf2c53d),
  p('Nico', 'male', 1, 0x2b2735, 'none', 0x4a4456, 'long', 0xe2503f, 'mohawk', 0x3fc98a),
  p('Bev', 'large', 1, 0xc79ae0, 'short', 0x6a7ab0, 'long', 0xf7f0e2, 'curly', 0xd0a05a),
  p('Omar', 'male', 3, 0x3fa060, 'short', 0xdac8a0, 'long', 0x54392b, 'beard', 0x1d1a24),
  p('Candy', 'female', 0, 0xf7f0e2, 'none', 0xe2503f, 'short', 0xe2503f, 'pony', 0xe2508a, 'none', 0, true),
  p('Earl', 'large', 0, 0x9c6b4a, 'long', 0x35598f, 'long', 0x3a2a24, 'beard', 0xd8d4d0, 'cowboy', 0xe8dcc0),
  p('Lani', 'female', 2, 0x2f6fc0, 'none', 0xf2c53d, 'short', 0xc98a5a, 'long', 0x3a2a24, 'none', 0, false, 0xf7f0e2),
  p('Trey', 'male', 4, 0xf7f0e2, 'short', 0x35598f, 'short', 0xf7f0e2, 'afro', 0x241a20, 'none', 0, true),
  p('Sven', 'male', 0, 0x4a8fd0, 'none', 0x23365c, 'short', 0xc98a5a, 'long', 0xf0d890),
  p('Dolores', 'large', 2, 0x3fb0a0, 'short', 0xe8dcc0, 'long', 0x54392b, 'bun', 0x8b8590, 'visor', 0x3fb0a0),
  p('Kip', 'male', 1, 0xf2c53d, 'short', 0x3fa060, 'short', 0xf7f0e2, 'curly', 0xb0602c, 'cap', 0x4a8fd0),
  p('June', 'female', 3, 0xf08434, 'short', 0x4d6fae, 'long', 0xf7f0e2, 'curly', 0x1d1a24),
  p('Vic', 'male', 0, 0x5a4a68, 'long', 0x2b2735, 'long', 0x1d1a24, 'short', 0x1d1a24, 'none', 0, true),
  p('Marge', 'large', 0, 0xf08fb0, 'none', 0xf7f0e2, 'short', 0xf08fb0, 'curly', 0xe8dcc0, 'straw', 0xf0cf7a, true),
  p('Tobias', 'male', 3, 0xb7c94a, 'none', 0x6a5a4a, 'short', 0x54392b, 'buzz', 0x1d1a24, 'bandana', 0xe2503f),
  p('Astrid', 'female', 0, 0x35598f, 'short', 0x8a6a4a, 'long', 0x54392b, 'short', 0xf0c860),
  p('Manny', 'large', 2, 0x4a8fd0, 'short', 0x4a4456, 'long', 0x1d1a24, 'short', 0x1d1a24, 'cap', 0xf2c53d),
  p('Coral', 'female', 1, 0xff7f66, 'none', 0x23a99e, 'short', 0xf7f0e2, 'pony', 0x8a3a24, 'cap', 0xff7f66),
  p('Rusty', 'male', 0, 0xc05a3a, 'long', 0x5a4a3a, 'long', 0x3a2a24, 'beard', 0xc05a2a, 'beanie', 0x3f5a4a),
  p('Yolanda', 'large', 4, 0xf2c53d, 'none', 0xc04a7a, 'long', 0xf7f0e2, 'bun', 0x1d1a24, 'none', 0, true, 0xe2503f),
  p('Finn', 'male', 0, 0x23a99e, 'long', 0xf7f0e2, 'short', 0xc98a5a, 'curly', 0xe0b04a, 'bandana', 0x2f6fc0),
  p('Opal', 'female', 4, 0xf7f0e2, 'long', 0xb7a0d8, 'long', 0x54392b, 'afro', 0x3a2a24),
  p('Santa Steve', 'large', 0, 0xd8402f, 'short', 0xd8402f, 'short', 0x1d1a24, 'beard', 0xf7f0e2, 'santa', 0xd8402f, true),
  p('Ines', 'female', 2, 0x7fc05a, 'none', 0x35598f, 'long', 0xe2503f, 'short', 0x241a20, 'beanie', 0xe2508a),
];
export const CAST: Person[] = [HERO, STORY.brian, STORY.dale, STORY.roxanne, LAW.cop, LAW.cop2, LAW.swat, ...TOWNSPEOPLE];
export const castIndex = (q: Person) => CAST.indexOf(q);
