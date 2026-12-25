// The names a link uses. A link holds the place in these lists, so they ONLY GROW AT THE END: never sort, never delete.
// A test compares them with the pinned copy. A name that is missing here still works: it is written out in the link.

export const USES = [
  'living', 'dining', 'kitchen', 'bedroom', 'bathroom', 'hall', 'guest', 'study', 'laundry', 'storage', 'balcony',
  'terrace', 'other', 'entrance', 'kids', 'courtyard',
] as const;

export const DOORS = [
  'swing', 'slide', 'open',
] as const;

export const FIXTURES = [
  'toilet', 'basin', 'kitchen-sink', 'shower', 'bathtub',
] as const;

export const SIDES = [
  'north', 'east', 'south', 'west',
] as const;

export const TIMES = [
  'day', 'evening', 'night',
] as const;

export const PATTERNS = [
  'grid', 'brick', 'herringbone', 'planks',
] as const;

export const ITEMS = [
  'sofa-3', 'sofa-2', 'sofa-l', 'armchair', 'majlis', 'dining-chair', 'office-chair', 'stool', 'coffee-table',
  'coffee-table-round', 'dining-table', 'dining-table-round', 'desk', 'side-table', 'bed-single', 'bed-double',
  'bed-king', 'nightstand', 'cot', 'wardrobe-2', 'wardrobe-3', 'chest', 'bookshelf', 'sideboard', 'tv-unit',
  'wall-shelf', 'shoe-cabinet', 'coat-rack', 'base-cabinet', 'base-cabinet-wide', 'island', 'wall-cabinet',
  'tall-cabinet', 'fridge', 'cooker', 'range-hood', 'washing-machine', 'vanity', 'mirror', 'towel-rail', 'floor-lamp',
  'pendant', 'ceiling-light', 'wall-light', 'table-lamp', 'rug', 'curtain', 'art-frame', 'plant', 'plant-small',
  'outdoor-chair', 'outdoor-table', 'planter', 'own-model',
] as const;

export const MATERIALS = [
  'paint-white', 'paint-warm-grey', 'paint-sage', 'paint-terracotta', 'paint-navy', 'paint-navy-light',
  'paint-charcoal', 'plaster-lime', 'plaster-micro', 'wallpaper-stripe', 'wallpaper-lattice', 'wood-oak', 'wood-ash',
  'wood-walnut', 'wood-walnut-dark', 'wood-laminate-grey', 'oak', 'ash', 'walnut', 'walnut-dark',
  'parquet-herringbone-oak', 'parquet-herringbone-walnut', 'ceramic-white', 'ceramic-grey', 'ceramic-subway',
  'porcelain-greige', 'porcelain-dark', 'ceramic-plain', 'marble-carrara', 'marble-nero', 'stone-travertine',
  'stone-dark-slate', 'concrete', 'terrazzo', 'carpet-grey', 'carpet-cream', 'fabric-linen', 'fabric-charcoal',
  'fabric-navy', 'fabric-leather', 'leaf-green', 'leaf-dark', 'mirror', 'metal-brushed', 'metal-black', 'metal-brass',
  'glass-clear', 'glass-smoked', 'custom-image', 'stone-paving', 'door-najdi', 'fabric-sadu',
] as const;

/** What can be painted: parts of rooms, of the building, of doors, windows and fixtures, and of furniture. */
export const PARTS = [
  'wall.north', 'wall.east', 'wall.south', 'wall.west', 'floor', 'ceiling', 'skirting', 'rail', 'wall.north-2',
  'wall.east-2', 'wall.south-2', 'wall.west-2', 'outside', 'top', 'frame', 'leaf', 'glass', 'body', 'tray', 'cabinet',
  'counter', 'back', 'legs', 'arms', 'cushions', 'base', 'seat', 'shelves', 'drawer', 'headboard', 'mattress', 'cover',
  'pillows', 'doors', 'handles', 'books', 'screen', 'splashback', 'oven', 'basin', 'curtain', 'shade', 'cord', 'rug',
  'border', 'picture', 'pot', 'soil', 'leaves',
] as const;
