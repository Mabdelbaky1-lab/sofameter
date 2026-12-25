// The small pictures of the pieces in the list. They are made from the real 3D pieces: npm run stills

const files: Record<string, string> = import.meta.env.MODE === 'single' ? {} : import.meta.glob<string>('./pictures/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });

/** The address of the picture of a piece of the catalogue. null when there is none (the one-file version has none): then the list
 *  shows itemDrawing(). */
export const pictureOf = (catalogId: string): string | null => files[`./pictures/${catalogId}.webp`] ?? null;
