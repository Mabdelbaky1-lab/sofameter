// The material library. Names are in both languages; colours, sizes and joints can be changed per surface.
import type { Names } from '../plan/home.ts';

export type Generator = 'flat' | 'plaster' | 'stripes' | 'lattice' | 'planks' | 'grain' | 'herringbone' | 'tiles' | 'marble' | 'terrazzo' | 'concrete' | 'stone' | 'carpet' | 'fabric' | 'metal' | 'glass' | 'paving' | 'door' | 'sadu' | 'custom';
export type Pattern = 'grid' | 'brick' | 'herringbone' | 'planks';
/** Where a material makes sense. The pickers offer only what suits. */
export type SurfaceKind = 'wall' | 'floor' | 'ceiling' | 'furniture' | 'glass';
export type MaterialCategory = 'paint' | 'plaster' | 'wallpaper' | 'wood' | 'parquet' | 'tile' | 'stone' | 'carpet' | 'fabric' | 'metal' | 'glass' | 'own';

export interface MaterialDef {
  id: string;
  names: Names;
  category: MaterialCategory;
  generator: Generator;
  color: string;
  /** Second tone: stripes, chips, veins, grain. */
  color2?: string;
  roughness: number;
  metalness: number;
  normalIntensity?: number;
  opacity?: number;
  /** Real size of a tile, or width of a plank, in metres. */
  scale: number;
  plankLength?: number;
  groutWidth?: number;
  groutColor?: string;
  pattern?: Pattern;
  /** Has no inside, like a leaf: it is seen from both sides. */
  thin?: boolean;
  suits: SurfaceKind[];
}

export const categoryNames: Record<MaterialCategory, Names> = {
  paint: { en: 'Paint', ar: 'دهان' },
  plaster: { en: 'Plaster', ar: 'لياسة' },
  wallpaper: { en: 'Wallpaper', ar: 'ورق جدران' },
  wood: { en: 'Wood', ar: 'خشب' },
  parquet: { en: 'Parquet', ar: 'باركيه' },
  tile: { en: 'Tiles', ar: 'بلاط' },
  stone: { en: 'Stone and concrete', ar: 'حجر وخرسانة' },
  carpet: { en: 'Carpet', ar: 'موكيت' },
  fabric: { en: 'Fabric and leather', ar: 'أقمشة وجلد' },
  metal: { en: 'Metal', ar: 'معدن' },
  glass: { en: 'Glass', ar: 'زجاج' },
  own: { en: 'Your picture', ar: 'صورتك' },
};

type More = Partial<MaterialDef> & { suits: SurfaceKind[] };
const M = (id: string, en: string, ar: string, category: MaterialCategory, generator: Generator, color: string, more: More): MaterialDef =>
  ({ id, names: { en, ar }, category, generator, color, roughness: 0.7, metalness: 0, scale: 0.6, ...more });

const paint: More = { roughness: 0.9, suits: ['wall', 'ceiling', 'furniture'] };
const planks: More = { roughness: 0.58, normalIntensity: 0.55, pattern: 'planks', suits: ['floor', 'wall'] };
const veneer: More = { roughness: 0.55, scale: 0.9, suits: ['furniture'] };
const tile: More = { roughness: 0.35, normalIntensity: 0.7, groutWidth: 0.003, pattern: 'grid', suits: ['floor', 'wall'] };
const cloth: More = { roughness: 0.97, scale: 0.12, suits: ['furniture'] };
const foliage: More = { roughness: 0.75, thin: true, suits: [] };

export const MATERIALS: MaterialDef[] = [
  M('paint-white', 'Soft white', 'أبيض هادئ', 'paint', 'flat', '#efece5', paint),
  M('paint-warm-grey', 'Warm grey', 'رمادي دافئ', 'paint', 'flat', '#cfc8bc', paint),
  M('paint-sage', 'Sage green', 'أخضر مريمي', 'paint', 'flat', '#9aa88f', paint),
  M('paint-terracotta', 'Clay', 'طيني', 'paint', 'flat', '#b2714f', paint),
  M('paint-navy', 'Navy', 'كحلي', 'paint', 'flat', '#223a5e', paint),
  M('paint-navy-light', 'Dusty blue', 'أزرق ضبابي', 'paint', 'flat', '#6f8aa6', paint),
  M('paint-charcoal', 'Charcoal', 'فحمي', 'paint', 'flat', '#3a3a3c', paint),
  M('plaster-lime', 'Lime plaster', 'لياسة جيرية', 'plaster', 'plaster', '#e6dfd2', { roughness: 0.95, normalIntensity: 0.4, scale: 1, suits: ['wall', 'ceiling'] }),
  M('plaster-micro', 'Microcement', 'ميكروسمنت', 'plaster', 'plaster', '#b9b5ad', { roughness: 0.6, normalIntensity: 0.3, scale: 1, suits: ['wall', 'floor', 'ceiling'] }),
  M('wallpaper-stripe', 'Striped', 'مقلّم', 'wallpaper', 'stripes', '#e7e1d6', { color2: '#cfc3b2', roughness: 0.9, scale: 0.12, suits: ['wall'] }),
  M('wallpaper-lattice', 'Lattice', 'شبكي', 'wallpaper', 'lattice', '#d9dfe4', { color2: '#8d9ba7', roughness: 0.9, scale: 0.25, suits: ['wall'] }),
  M('wood-oak', 'Oak planks', 'ألواح بلوط', 'wood', 'planks', '#c9a97c', { ...planks, color2: '#a8865a', scale: 0.15, plankLength: 1.8 }),
  M('wood-ash', 'Ash planks', 'ألواح دردار', 'wood', 'planks', '#e3d5bb', { ...planks, color2: '#d3c2a3', scale: 0.16, plankLength: 1.8 }),
  M('wood-walnut', 'Walnut planks', 'ألواح جوز', 'wood', 'planks', '#6b4a32', { ...planks, color2: '#4a3121', scale: 0.15, plankLength: 1.5 }),
  M('wood-walnut-dark', 'Dark walnut planks', 'ألواح جوز داكن', 'wood', 'planks', '#4a3121', { ...planks, color2: '#2f1d13', scale: 0.19, plankLength: 1.9 }),
  M('wood-laminate-grey', 'Grey laminate', 'أرضية خشبية رمادية', 'wood', 'planks', '#9c948a', { ...planks, color2: '#7d756b', roughness: 0.45, normalIntensity: 0.3, scale: 0.2, plankLength: 1.3 }),
  M('oak', 'Oak', 'بلوط', 'wood', 'grain', '#cfa777', { ...veneer, color2: '#a47c4e' }),
  M('ash', 'Ash', 'دردار', 'wood', 'grain', '#dccdb4', { ...veneer, color2: '#bda98a' }),
  M('walnut', 'Walnut', 'جوز', 'wood', 'grain', '#7a4e31', { ...veneer, color2: '#4b2c1a' }),
  M('walnut-dark', 'Dark walnut', 'جوز داكن', 'wood', 'grain', '#4d3424', { ...veneer, color2: '#2f1d13' }),
  M('door-najdi', 'Painted Najdi door', 'باب نجدي ملوّن', 'wood', 'door', '#6a3b22', { roughness: 0.8, scale: 1.2, suits: ['furniture'] }),
  M('parquet-herringbone-oak', 'Oak herringbone', 'بلوط متعرّج', 'parquet', 'herringbone', '#c19a6b', { color2: '#9c7850', roughness: 0.55, normalIntensity: 0.6, scale: 0.07, suits: ['floor', 'wall'] }),
  M('parquet-herringbone-walnut', 'Walnut herringbone', 'جوز متعرّج', 'parquet', 'herringbone', '#5e4030', { color2: '#3d281c', roughness: 0.55, normalIntensity: 0.6, scale: 0.07, suits: ['floor', 'wall'] }),
  M('ceramic-white', 'White tiles', 'بلاط أبيض', 'tile', 'tiles', '#eaf1ec', { ...tile, scale: 0.3, groutColor: '#c9c5bb' }),
  M('ceramic-grey', 'Grey tiles', 'بلاط رمادي', 'tile', 'tiles', '#b7b8b4', { ...tile, scale: 0.6, groutColor: '#8e8f8b' }),
  M('ceramic-subway', 'Small white bricks', 'بلاط طوب أبيض', 'tile', 'tiles', '#f4f3ef', { ...tile, roughness: 0.25, normalIntensity: 1, scale: 0.1, groutColor: '#b6b2a8', pattern: 'brick', suits: ['wall', 'furniture'] }),
  M('porcelain-greige', 'Beige porcelain', 'بورسلان بيج', 'tile', 'tiles', '#cdc5b8', { ...tile, scale: 0.6, groutWidth: 0.002, groutColor: '#a39b8f' }),
  M('porcelain-dark', 'Dark porcelain', 'بورسلان داكن', 'tile', 'tiles', '#4d4d4f', { ...tile, scale: 0.6, groutWidth: 0.002, groutColor: '#2c2c2e', pattern: 'brick' }),
  M('ceramic-plain', 'White ceramic', 'سيراميك أبيض', 'tile', 'flat', '#f6f5f1', { roughness: 0.18, suits: ['furniture'] }),
  M('marble-carrara', 'Light marble', 'رخام فاتح', 'stone', 'marble', '#eceae5', { ...tile, color2: '#8d919a', roughness: 0.18, normalIntensity: 0.3, scale: 0.6, groutWidth: 0.002, groutColor: '#c9c7c1', suits: ['floor', 'wall', 'furniture'] }),
  M('marble-nero', 'Black marble', 'رخام أسود', 'stone', 'marble', '#1f2022', { ...tile, color2: '#d9d6cf', roughness: 0.18, normalIntensity: 0.3, scale: 0.6, groutWidth: 0.002, groutColor: '#111111', suits: ['floor', 'wall', 'furniture'] }),
  M('stone-travertine', 'Travertine', 'ترافرتين', 'stone', 'stone', '#d4c4a8', { ...tile, color2: '#b79f7c', roughness: 0.7, scale: 0.4, groutColor: '#a8957a', pattern: 'brick' }),
  M('stone-paving', 'Pale paving', 'رصف حجري فاتح', 'stone', 'paving', '#e3d3b5', { roughness: 0.95, color2: '#a88e63', scale: 0.6, groutWidth: 0.009, groutColor: '#b7a27e', suits: ['floor'] }),
  M('stone-dark-slate', 'Dark slate', 'أردواز داكن', 'stone', 'stone', '#3b3f44', { ...tile, color2: '#262a2e', roughness: 0.75, normalIntensity: 1, scale: 0.6, groutWidth: 0.004, groutColor: '#1c1f22' }),
  M('concrete', 'Polished concrete', 'خرسانة مصقولة', 'stone', 'concrete', '#9e9c97', { color2: '#7d7b76', roughness: 0.5, normalIntensity: 0.4, scale: 1.2, suits: ['floor', 'wall', 'ceiling'] }),
  M('terrazzo', 'Terrazzo', 'تيرازو', 'stone', 'terrazzo', '#e3ded4', { ...tile, color2: '#6b6f7a', roughness: 0.3, normalIntensity: 0.2, scale: 0.6, groutWidth: 0.002, groutColor: '#bdb8ad', suits: ['floor', 'wall', 'furniture'] }),
  M('carpet-grey', 'Grey carpet', 'موكيت رمادي', 'carpet', 'carpet', '#8d8c88', { roughness: 1, normalIntensity: 0.4, scale: 0.5, suits: ['floor', 'furniture'] }),
  M('carpet-cream', 'Cream wool', 'صوف كريمي', 'carpet', 'carpet', '#d9d1c2', { roughness: 1, normalIntensity: 0.4, scale: 0.5, suits: ['floor', 'furniture'] }),
  M('fabric-linen', 'Linen', 'كتّان', 'fabric', 'fabric', '#e4daca', cloth),
  M('fabric-charcoal', 'Charcoal cloth', 'قماش فحمي', 'fabric', 'fabric', '#4a4a4c', cloth),
  M('fabric-navy', 'Navy velvet', 'مخمل كحلي', 'fabric', 'fabric', '#263b5e', { ...cloth, roughness: 0.8 }),
  M('fabric-leather', 'Tan leather', 'جلد جملي', 'fabric', 'fabric', '#9a6a44', { ...cloth, roughness: 0.55 }),
  M('fabric-sadu', 'Sadu weave', 'نسيج السدو', 'fabric', 'sadu', '#93483d', { roughness: 0.95, scale: 0.625, suits: ['furniture'] }),
  M('leaf-green', 'Leaf green', 'أخضر ورقي', 'paint', 'flat', '#557f46', foliage),
  M('leaf-dark', 'Dark leaf green', 'أخضر ورقي داكن', 'paint', 'flat', '#3f6b3b', foliage),
  M('mirror', 'Mirror', 'مرآة', 'glass', 'flat', '#c9d3d8', { roughness: 0.06, metalness: 0.25, suits: [] }),
  M('metal-brushed', 'Brushed steel', 'فولاذ مصقول', 'metal', 'metal', '#b9bcc0', { roughness: 0.35, metalness: 1, scale: 0.3, suits: ['furniture'] }),
  M('metal-black', 'Black metal', 'معدن أسود', 'metal', 'metal', '#2a302e', { roughness: 0.6, metalness: 0.2, scale: 0.3, suits: ['furniture'] }),
  M('metal-brass', 'Brass', 'نحاس', 'metal', 'metal', '#c9a35a', { roughness: 0.35, metalness: 1, scale: 0.3, suits: ['furniture'] }),
  M('glass-clear', 'Clear glass', 'زجاج شفاف', 'glass', 'glass', '#d5e6e4', { roughness: 0.05, opacity: 0.16, scale: 1, suits: ['glass', 'furniture'] }),
  M('glass-smoked', 'Smoked glass', 'زجاج مدخّن', 'glass', 'glass', '#5a6066', { roughness: 0.05, opacity: 0.55, scale: 1, suits: ['glass', 'furniture'] }),
  M('custom-image', 'Your picture', 'صورتك', 'own', 'custom', '#ffffff', { roughness: 0.7, scale: 1, suits: ['wall', 'floor', 'ceiling', 'furniture'] }),
];

export const materialsById = new Map(MATERIALS.map(m => [m.id, m]));
