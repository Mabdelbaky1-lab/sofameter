// Invented homes to start with. They are ordinary files of this app, read by the same strict reader.
import type { Names } from '../plan/home.ts';
import { readHome, type HomeFile } from '../design/file.ts';
import courtyard from './courtyard.home.json' with { type: 'json' };
import family from './family.home.json' with { type: 'json' };
import house from './house.home.json' with { type: 'json' };
import studio from './studio.home.json' with { type: 'json' };

export interface Sample { id: string; names: Names; hint: Names; data: unknown }

/** The first one is the home of the first visit. */
export const SAMPLES: Sample[] = [
  { id: 'courtyard', names: { en: 'Small courtyard home', ar: 'بيت صغير بحوش' }, hint: { en: 'One bedroom and a courtyard with a gate', ar: 'غرفة نوم واحدة وحوش له باب' }, data: courtyard },
  { id: 'studio', names: { en: 'Studio flat', ar: 'شقة استوديو' }, hint: { en: 'One room with a balcony', ar: 'غرفة واحدة مع شرفة' }, data: studio },
  { id: 'family', names: { en: 'Family flat', ar: 'شقة عائلية' }, hint: { en: 'Three bedrooms and a guest lounge', ar: 'ثلاث غرف نوم ومجلس' }, data: family },
  { id: 'house', names: { en: 'Small house', ar: 'بيت صغير' }, hint: { en: 'Open kitchen and a terrace', ar: 'مطبخ مفتوح وتراس' }, data: house },
];

/** A fresh copy of a sample. The unit tests make sure that all of them can be read. */
export function openSample(id: string): HomeFile {
  const sample = SAMPLES.find(s => s.id === id) ?? SAMPLES[0], { file } = readHome(sample.data);
  if (!file) throw new Error(`The sample home ${sample.id} is damaged.`);
  return file;
}
