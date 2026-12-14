// Ashen Banner Tactics — all static game data: terrain, classes, skills, maps, roster.
// Original names, art direction and numbers; no external assets anywhere in the game.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 64;

// Terrain: move cost (99 = impassable), defence bonus, evade bonus for the defender.
export const TERRAIN = {
  '.': { name: 'Ashen Plain', cost: 1, def: 0, evade: 0, tint: '#8a9a5b', tint2: '#7d8f52' },
  '=': { name: 'Old Road', cost: 1, def: 0, evade: -5, tint: '#b09a72', tint2: '#a38d66' },
  'F': { name: 'Cinderwood', cost: 2, def: 1, evade: 15, tint: '#4d6b3f', tint2: '#43603a' },
  'H': { name: 'High Ground', cost: 2, def: 1, evade: 5, tint: '#9c8a5e', tint2: '#8d7c54', high: true },
  'R': { name: 'Ruins', cost: 2, def: 1, evade: 10, tint: '#7d7a72', tint2: '#6f6c64' },
  'T': { name: 'Watch Fort', cost: 1, def: 2, evade: 10, tint: '#8d8578', tint2: '#7e7668', heal: 4 },
  '~': { name: 'River', cost: 99, def: 0, evade: 0, tint: '#3e6f8e', tint2: '#35627f', water: true },
  '#': { name: 'Basalt Wall', cost: 99, def: 0, evade: 0, tint: '#4a4a52', tint2: '#3f3f47', wall: true },
  'C': { name: 'Supply Chest', cost: 1, def: 0, evade: 0, tint: '#a08b5a', tint2: '#927f52', chest: true },
  'V': { name: 'Village', cost: 1, def: 1, evade: 5, tint: '#9a8a68', tint2: '#8b7c5e', heal: 3 },
};

// Every skill: range band, cooldown in the user's own turns, target kind, effect type.
export const SKILLS = {
  shieldwall: { name: 'Shield Wall', icon: '🛡', cd: 3, range: [0, 0], target: 'self', type: 'shield', power: 8, desc: 'Gain an 8-point shield. Adjacent allies take 2 less damage while it holds.' },
  charge: { name: 'Banner Charge', icon: '⚔', cd: 2, range: [1, 1], target: 'enemy', type: 'charge', power: 3, desc: '+3 damage, +1 more per tile moved this turn (max +6). Cannot be countered.' },
  pierce: { name: 'Piercing Shot', icon: '➶', cd: 2, range: [2, 4], target: 'enemy', type: 'pierce', power: 2, desc: 'Range 2–4, ignores terrain defence, +2 damage.' },
  volley: { name: 'Arrow Volley', icon: '☄', cd: 3, range: [2, 3], target: 'tile', type: 'aoe', power: -2, aoe: 1, desc: 'Rain arrows on a 3×3 area at range 2–3. Damage −2, no counter.' },
  fireball: { name: 'Emberfall', icon: '🔥', cd: 3, range: [1, 3], target: 'tile', type: 'aoe', power: 2, aoe: 1, desc: 'Hurl fire into a 3×3 area at range 1–3. Damage +2, burns for 2.' },
  frost: { name: 'Rime Shackle', icon: '❄', cd: 3, range: [1, 2], target: 'enemy', type: 'stun', power: -3, desc: 'Damage −3 and the target loses its next turn (stunned).' },
  mend: { name: 'Mend', icon: '✚', cd: 1, range: [0, 3], target: 'ally', type: 'heal', power: 12, desc: 'Restore 12 HP to an ally at range 0–3. Grants XP.' },
  aegis: { name: 'Dawn Aegis', icon: '☀', cd: 3, range: [0, 2], target: 'ally', type: 'shieldAlly', power: 9, desc: 'Give an ally a 9-point shield and cleanse poison and stun.' },
  venom: { name: 'Venom Edge', icon: '☠', cd: 2, range: [1, 1], target: 'enemy', type: 'poison', power: 0, desc: 'Strike and poison: 4 damage at the start of the victim’s next 2 turns.' },
  vanish: { name: 'Ash Vanish', icon: '◐', cd: 3, range: [0, 0], target: 'self', type: 'vanish', power: 0, desc: 'Become untargetable until your next turn and ignore zones of control.' },
  impale: { name: 'Impale', icon: '♆', cd: 2, range: [1, 2], target: 'enemy', type: 'line', power: 1, desc: 'Thrust through the target: the enemy directly behind takes half damage too.' },
  brace: { name: 'Brace', icon: '⛨', cd: 3, range: [0, 0], target: 'self', type: 'brace', power: 4, desc: '+4 defence and counterattacks deal +4 until your next turn.' },
  maul: { name: 'Maul', icon: '✸', cd: 2, range: [1, 1], target: 'enemy', type: 'charge', power: 4, desc: 'A crushing blow: +4 damage. Cannot be countered.' },
  hexbolt: { name: 'Hex Bolt', icon: '✦', cd: 2, range: [1, 3], target: 'enemy', type: 'poison', power: 1, desc: 'A cursed bolt that poisons for 4 over 2 turns.' },
  rally: { name: 'War Rally', icon: '⚑', cd: 4, range: [0, 0], target: 'self', type: 'rally', power: 6, desc: 'The boss shields itself for 6 and every ally for 4.' },
};

// Classes: silhouette key drives the vector drawing in render.js.
export const CLASSES = {
  knight: { name: 'Knight', glyph: '♞', hp: 34, atk: 11, def: 6, spd: 5, move: 4, range: [1, 1], crit: 8, color: '#3f6fb5', trim: '#d8b45a', skills: ['shieldwall', 'charge'], growth: { hp: 4, atk: 2, def: 1, spd: 0 }, blurb: 'Armoured anchor. Holds chokepoints, shields the line.' },
  archer: { name: 'Archer', glyph: '➶', hp: 24, atk: 10, def: 3, spd: 8, move: 5, range: [2, 3], crit: 15, color: '#4d8a4f', trim: '#e3d29b', skills: ['pierce', 'volley'], growth: { hp: 3, atk: 2, def: 0, spd: 1 }, blurb: 'Deadly at range 2–3, helpless up close. Volley clears crowds.' },
  mage: { name: 'Ember Mage', glyph: '✦', hp: 22, atk: 13, def: 2, spd: 6, move: 4, range: [1, 2], crit: 10, color: '#8a4fb5', trim: '#ffb35c', skills: ['fireball', 'frost'], growth: { hp: 2, atk: 3, def: 0, spd: 1 }, blurb: 'Fragile artillery. Emberfall melts formations; frost stops bosses.' },
  cleric: { name: 'Cleric', glyph: '✚', hp: 26, atk: 8, def: 4, spd: 7, move: 5, range: [1, 1], crit: 5, color: '#c9b458', trim: '#fff3c4', skills: ['mend', 'aegis'], growth: { hp: 3, atk: 1, def: 1, spd: 1 }, blurb: 'Keeps the banner standing: heals, shields, cleanses.' },
  rogue: { name: 'Rogue', glyph: '◐', hp: 25, atk: 10, def: 3, spd: 11, move: 6, range: [1, 1], crit: 28, color: '#3a3f4a', trim: '#7fe0c3', skills: ['venom', 'vanish'], growth: { hp: 3, atk: 2, def: 0, spd: 1 }, blurb: 'Fastest on the field. Ignores zones of control, crits often.' },
  spearman: { name: 'Spearman', glyph: '♆', hp: 30, atk: 10, def: 5, spd: 6, move: 5, range: [1, 2], crit: 10, color: '#b5653f', trim: '#ffe0b3', skills: ['impale', 'brace'], growth: { hp: 4, atk: 2, def: 1, spd: 0 }, blurb: 'Reach weapon: strikes at range 1–2 and counters archers.' },
  brute: { name: 'Ash Brute', glyph: '✸', hp: 40, atk: 13, def: 4, spd: 4, move: 4, range: [1, 1], crit: 8, color: '#8a3b3b', trim: '#ffb3a0', skills: ['maul'], growth: { hp: 5, atk: 2, def: 1, spd: 0 }, blurb: 'Slow, enormous, hits like a falling gate.' },
  hexer: { name: 'Hexer', glyph: '☽', hp: 23, atk: 12, def: 2, spd: 7, move: 4, range: [1, 3], crit: 10, color: '#5b3a6e', trim: '#c39bff', skills: ['hexbolt'], growth: { hp: 2, atk: 3, def: 0, spd: 1 }, blurb: 'Cursed bolts poison from range 3.' },
  warlord: { name: 'Warlord', glyph: '⚑', hp: 58, atk: 15, def: 7, spd: 7, move: 5, range: [1, 2], crit: 12, color: '#6e1f2a', trim: '#ffd166', skills: ['rally', 'maul'], growth: { hp: 6, atk: 2, def: 1, spd: 0 }, blurb: 'The Ashen Warlord. Rallies his host and duels at range 2.' },
};

export const HEROES = [
  { cls: 'knight', name: 'Ser Brannic', x: 1, y: 4 },
  { cls: 'spearman', name: 'Pella', x: 1, y: 3 },
  { cls: 'archer', name: 'Wren', x: 0, y: 5 },
  { cls: 'mage', name: 'Odile', x: 0, y: 3 },
  { cls: 'cleric', name: 'Brother Tam', x: 0, y: 4 },
  { cls: 'rogue', name: 'Sable', x: 1, y: 5 },
];

// Maps are 12×9 terrain strings. Enemy entries: [class, name, x, y, levelBonus].
export const MAPS = [
  {
    name: 'I. The Cinder Ford',
    objective: 'Rout the raiders holding the ford',
    intro: 'Raiders burned the tollhouse and hold the only river crossing. Cross the bridge, use the cinderwood for cover, and break them before their friends arrive.',
    terrain: [
      '....F..~.F..',
      '.FF....~..H.',
      '...H...~.F..',
      '..F....=.R..',
      'V......=.T..',
      '..F....=....',
      '.H...F.~.FF.',
      '....F..~..C.',
      '..F....~.H..',
    ],
    enemies: [
      ['spearman', 'Raider', 8, 4, 0], ['knight', 'Raider', 9, 3, 0],
      ['archer', 'Raider', 10, 5, 0], ['rogue', 'Raider', 8, 6, 0],
      ['brute', 'Odo the Wide', 10, 4, 0], ['hexer', 'Raider', 11, 2, 0],
    ],
    reinforcements: [{ round: 4, units: [['rogue', 'Late Raider', 11, 7, 0], ['archer', 'Late Raider', 11, 8, 0]], note: 'More raiders ford the river to the south-east!' }],
    par: 6,
  },
  {
    name: 'II. Ruins of Vesskar',
    objective: 'Defeat Captain Morvain among the ruins',
    intro: 'The old city is a maze of broken walls. Captain Morvain digs in around the watch fort — high ground and ruins reward whoever plans the approach.',
    terrain: [
      'F..R...#..F.',
      '..R..F.#.H..',
      '.H..##...R..',
      '...F...F..C.',
      '.=....T...=.',
      '...R...##...',
      '.F...H...R..',
      '..#..F..#...',
      '.C..R....F..',
    ],
    enemies: [
      ['knight', 'Morvain’s Guard', 8, 4, 1], ['spearman', 'Morvain’s Guard', 8, 3, 1],
      ['archer', 'Ruins Archer', 10, 2, 1], ['mage', 'Ruins Mage', 10, 6, 1],
      ['rogue', 'Ruins Rogue', 7, 6, 1], ['cleric', 'Field Chirurgeon', 10, 4, 1],
      ['warlord', 'Captain Morvain', 9, 4, 0],
    ],
    reinforcements: [{ round: 5, units: [['rogue', 'Ambush Rogue', 0, 0, 1], ['rogue', 'Ambush Rogue', 0, 8, 1]], note: 'Ambush! Rogues slip in behind your line!' }],
    par: 8,
  },
  {
    name: 'III. The Ashen Banner',
    objective: 'Slay the Ashen Warlord and end the war',
    intro: 'The Warlord makes his stand on the basalt steps. His rally shields the whole host — stun him, poison him, or burst through before the banner rises again.',
    terrain: [
      'H..F....F..H',
      '.F....##....',
      '..R..#TT#..F',
      '....F....R..',
      '.V...==...C.',
      '....F....R..',
      '..R..#..#..F',
      '.F....##....',
      'H..F....F..H',
    ],
    enemies: [
      ['knight', 'Banner Guard', 8, 3, 2], ['knight', 'Banner Guard', 8, 5, 2],
      ['spearman', 'Banner Spear', 9, 4, 2], ['archer', 'Banner Archer', 10, 1, 2],
      ['hexer', 'Banner Hexer', 10, 7, 2], ['brute', 'Banner Brute', 9, 2, 2],
      ['cleric', 'Banner Chirurgeon', 11, 6, 2],
      ['warlord', 'THE ASHEN WARLORD', 10, 4, 1],
    ],
    reinforcements: [
      { round: 4, units: [['rogue', 'Banner Rogue', 11, 0, 2], ['rogue', 'Banner Rogue', 11, 8, 2]], note: 'The Warlord’s knives arrive from the flanks!' },
      { round: 7, units: [['brute', 'Last Brute', 11, 4, 2]], note: 'One last brute lumbers up the steps!' },
    ],
    par: 9,
  },
];

export const DIFFICULTIES = {
  story: { name: 'Story', enemyHp: 0.85, enemyAtk: -1, potions: 5, note: 'A gentler war. Learn the ropes.' },
  classic: { name: 'Classic', enemyHp: 1, enemyAtk: 0, potions: 3, note: 'The intended campaign.' },
  iron: { name: 'Iron Banner', enemyHp: 1.15, enemyAtk: 1, potions: 2, note: 'Stronger foes, fewer potions. Glory awaits.' },
};

export const HOW_TO = [
  'Turn order is by Speed — the banner at the top shows who acts next. Each unit moves once, then attacks, uses a skill, drinks a potion, or waits.',
  'Blue tiles are where the active hero can move (forest, hills and ruins cost 2). Red tiles are attack range. Hover any enemy for an exact damage / hit / counter forecast before you commit.',
  'Terrain matters: forest and ruins grant evasion, forts grant defence and heal 4 HP, high ground grants +10 hit. Enemies exert a zone of control — moving next to one ends your move (the Rogue ignores this).',
  'Archers cannot hit adjacent foes; spearmen strike at range 1–2. Skills have cooldowns shown on their buttons. Poison, stun, shields and vanish all stack into real plans.',
  'Heroes gain XP for fighting and healing, level up between and during battles, and carry their levels through all 3 maps. Chests and villages reward detours. Press R to see total enemy threat, H for help, M to mute.',
];
