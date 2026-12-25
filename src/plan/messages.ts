// Turns a problem into one or two plain sentences: what is wrong, and what to do about it.
// The result is plain text. Show it with textContent (React does), never as HTML.
import type { Issue, Plan } from './types.ts';
import { describe, isFeminine, quoted, roomName, type Lang } from './words.ts';

/** "245 cm" / "245 سم" */
export const centimetres = (value: number, lang: Lang): string => (lang === 'ar' ? `${value} سم` : `${value} cm`);
/** Keeps a path or a number range from the file in left-to-right order inside an Arabic sentence. */
const code = (text: string): string => `\u2066${text}\u2069`;

/** What a problem is about and what to do, in the reader's language. `plan` gives the names; without it, places in the file are named. */
export function explain(issue: Issue, plan: Plan | null, lang: Lang): string {
  const text = lang === 'ar' ? arabic(issue, plan) : english(issue, plan);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function english({ code: kind, ids, path = '', data = {} }: Issue, plan: Plan | null): string {
  const at = code(path);
  const cm = (key: string) => centimetres(Number(data[key]), 'en');
  const thing = (i: number) => (plan && ids[i] ? describe(plan, ids[i], 'en') : 'something');
  switch (kind) {
    case 'not-json': return 'This file is damaged, or it is not a plan file. Nothing was changed.';
    case 'too-big': return `This file is too big (${data.size} MB). The limit is ${data.max} MB.`;
    case 'not-a-plan': return 'This is not a home plan. Choose a file that was saved with this app.';
    case 'no-version': return 'The file does not say which version of the plan format it uses, so it cannot be read safely.';
    case 'newer-version': return `This file was saved by a newer version of the app (format ${data.found}; this one reads up to ${data.known}). Reload the page to get the newest version, then open the file again.`;
    case 'missing': return `${at} is missing in the file.`;
    case 'wrong-type': return `${at} should be ${{ number: 'a number', point: 'a point such as [120, 80]', text: 'a text', list: 'a list', object: 'a group in braces' }[String(data.expected)] ?? 'something else'}.`;
    case 'not-whole': return `${at} is ${data.value}. Sizes are whole centimetres, without decimals.`;
    case 'out-of-range': return `${at} is ${data.value}. It must be between ${data.min} and ${data.max}.`;
    case 'unknown-choice': return `${at} is ${quoted(String(data.value), 'en')}. Possible values: ${data.choices}.`;
    case 'unknown-field': return `${at} is not part of the plan format and was ignored. Is it a typing mistake?`;
    case 'bad-id': return `${at}: an id may only have letters a to z, digits, “-” and “_”, and at most 40 of them.`;
    case 'duplicate-id': return `The id ${code(String(data.id))} is used twice. Every id must be unique.`;
    case 'too-many': return `${at} has ${data.count} entries. The limit is ${data.max}.`;
    case 'more-problems': return data.count === 1 ? 'There is one more problem like these.' : `There are ${data.count} more problems like these.`;

    case 'no-rooms': return 'There is no room yet. Draw the first one.';
    case 'outline-corners': return `${thing(0)} needs at least four corners.`;
    case 'outline-slanted': return `${thing(0)} has a slanted wall, from ${data.x0}, ${data.y0} to ${data.x1}, ${data.y1}. Walls can only run straight across or straight down.`;
    case 'outline-crosses': return `The outline of ${thing(0)} crosses or touches itself. Move one of its corners.`;
    case 'room-small': return `${thing(0)} is only ${cm('size')} wide. A room needs at least ${cm('min')}.`;
    case 'rooms-overlap': return `${thing(0)} and ${thing(1)} overlap by ${cm('size')}. Move one of them or make it smaller.`;
    case 'wall-thin': return ids.length > 1
      ? `The wall between ${thing(0)} and ${thing(1)} is only ${cm('size')} thick. Leave at least ${cm('min')}, or let the rooms touch to join them into one open space.`
      : `A wall inside ${thing(0)} is only ${cm('size')} thick. Leave at least ${cm('min')}.`;
    case 'home-large': return `The home is ${cm('size')} long. The limit is ${cm('max')}. Was a size typed in millimetres?`;
    case 'room-closed': return `Nobody can walk into ${thing(0)}: no door leads there from the rest of the home.`;
    case 'outdoor-open': return `There is no wall between ${pairs(plan, ids, 'en')}. Leave a gap of ${cm('size')}, the thickness of the outer wall.`;

    case 'opening-slanted': return `${thing(0)} is slanted. It must run along a wall.`;
    case 'opening-off-wall': return `${thing(0)} does not sit on a wall. Drag it onto one.`;
    case 'opening-past-end': return `${thing(0)} reaches past the end of its wall. Move it along the wall or make it narrower.`;
    case 'opening-width': return `${thing(0)} is ${cm('size')} wide. It must be between ${cm('min')} and ${cm('max')}.`;
    case 'openings-overlap': return `${thing(0)} and ${thing(1)} are in the same place. Move one of them.`;
    case 'opening-high': return `${thing(0)} reaches ${cm('size')} high, but the ceiling is at ${cm('ceiling')}.`;
    case 'opening-over-yard': return `${thing(0)} reaches ${cm('size')} high, but the wall around the courtyard is only ${cm('wall')} high. Make it ${cm('max')} or lower, so that some wall stays above it.`;
    case 'window-flat': return `${thing(0)} has no height: its top must be at least ${cm('min')} above its lower edge.`;
    case 'window-inside': return `There is a window between ${plan ? `${describe(plan, ids[1], 'en')} and ${describe(plan, ids[2], 'en')}` : 'two rooms'}. Was a door meant, or a window in an outer wall?`;
    case 'door-direction': return `${thing(0)} is set to open along its own wall. It now opens into the room.`;
    case 'clear-wide': return `${thing(0)}: a clear width of ${cm('size')} was typed, but the opening is only ${cm('max')} wide. Measure one of them again.`;

    case 'typed-lost': return `Some marks for typed sizes at ${at} do not fit the outline of the room. The sizes are as in the file, but they count as only drawn.`;
    case 'clear-lost': return `The clear width at ${at} cannot be true, so it was left out. Measure it again with the door open.`;
    case 'check-off': return `One long size does not run from wall to wall any more. Draw it again.`;

    case 'fixture-outside': return `${thing(0)} is not completely inside a room. Move it.`;
    case 'fixtures-overlap': return `${thing(0)} and ${thing(1)} are in the same place. Move one of them.`;
    case 'start-outside': return 'The starting point of the walk is not inside a room, so the walk starts at the door.';

    case 'left-out': return `${at} cannot be used as it is and was left out.`;
    case 'unknown-item': return `This version does not know the piece of furniture ${quoted(String(data.value), 'en')}. It was left out.`;
    case 'unknown-material': return `This version does not know the material ${quoted(String(data.value), 'en')}. The usual one is shown instead.`;
    case 'unknown-surface': return `The file has paint for ${code(String(data.value))}, which this home does not have. It was left out.`;
    case 'bad-picture': return `The picture or model ${code(String(data.value))} was left out. Only PNG, JPEG, WebP and GLB files up to ${data.max} MB can be used.`;
  }
}

function arabic({ code: kind, ids, path = '', data = {} }: Issue, plan: Plan | null): string {
  const at = code(path);
  const cm = (key: string) => centimetres(Number(data[key]), 'ar');
  const thing = (i: number) => (plan && ids[i] ? describe(plan, ids[i], 'ar') : 'عنصر');
  /** The form of a word that fits the thing: she('ليس', 'ليست', 0). Two things are feminine when both are. */
  const she = (masculine: string, feminine: string, ...which: number[]): string => (plan && which.every(i => ids[i] !== undefined && isFeminine(plan, ids[i])) ? feminine : masculine);
  switch (kind) {
    case 'not-json': return 'الملف تالف أو ليس ملف مخطط. لم يتغيّر أي شيء.';
    case 'too-big': return `حجم الملف كبير جدًا (${data.size} م.ب)، والحد الأقصى ${data.max} م.ب.`;
    case 'not-a-plan': return 'هذا ليس ملف مخطط بيت. اختر ملفًا سبق حفظه من هذا التطبيق.';
    case 'no-version': return 'لا يذكر الملف رقم إصدار الصيغة، لذلك لا يمكن قراءته بأمان.';
    case 'newer-version': return `حُفظ هذا الملف بإصدار أحدث من التطبيق (الصيغة ${data.found}، وهذا الإصدار يقرأ حتى ${data.known}). حدّث الصفحة ثم افتح الملف مرة أخرى.`;
    case 'missing': return `الحقل ${at} غير موجود في الملف.`;
    case 'wrong-type': return `قيمة ${at} يجب أن تكون ${{ number: 'رقمًا', point: `نقطة مثل ${code('[120, 80]')}`, text: 'نصًا', list: 'قائمة', object: 'مجموعة بين أقواس معقوفة' }[String(data.expected)] ?? 'من نوع آخر'}.`;
    case 'not-whole': return `قيمة ${at} هي ${data.value}. تُكتب المقاسات بالسنتيمتر كأعداد صحيحة دون كسور.`;
    case 'out-of-range': return `قيمة ${at} هي ${data.value}، ويجب أن تكون بين ${data.min} و${data.max}.`;
    case 'unknown-choice': return `قيمة ${at} هي ${quoted(String(data.value), 'ar')} وهي غير معروفة. القيم الممكنة: ${code(String(data.choices))}.`;
    case 'unknown-field': return `الحقل ${at} ليس جزءًا من صيغة المخطط، لذلك تم تجاهله. هل هو خطأ في الكتابة؟`;
    case 'bad-id': return `${at}: يتكوّن المعرّف من حروف إنجليزية وأرقام والعلامتين ${code('-')} و${code('_')} فقط، وبحد أقصى 40 خانة.`;
    case 'duplicate-id': return `المعرّف ${code(String(data.id))} مستخدم مرتين. يجب أن يكون لكل عنصر معرّف مختلف.`;
    case 'too-many': return `عدد العناصر في ${at} هو ${data.count}، والحد الأقصى ${data.max}.`;
    case 'more-problems': return data.count === 1 ? 'وتوجد مشكلة أخرى مشابهة.' : `وتوجد مشكلات أخرى مشابهة، عددها ${data.count}.`;

    case 'no-rooms': return 'لا توجد غرف بعد. ارسم الغرفة الأولى.';
    case 'outline-corners': return `${thing(0)}: تحتاج الغرفة إلى أربع زوايا على الأقل.`;
    case 'outline-slanted': return `${thing(0)}: يوجد جدار مائل من ${code(`${data.x0}, ${data.y0}`)} إلى ${code(`${data.x1}, ${data.y1}`)}. الجدران هنا أفقية أو رأسية فقط.`;
    case 'outline-crosses': return `${thing(0)}: حدود الغرفة تتقاطع أو تتلامس مع نفسها. حرّك إحدى الزوايا.`;
    case 'room-small': return `${thing(0)}: العرض ${cm('size')} فقط، والحد الأدنى للغرفة ${cm('min')}.`;
    case 'rooms-overlap': return `يوجد تداخل بمقدار ${cm('size')} بين ${thing(0)} و${thing(1)}. حرّك أحد المكانين أو صغّره.`;
    case 'wall-thin': return ids.length > 1
      ? `سماكة الجدار بين ${thing(0)} و${thing(1)} هي ${cm('size')} فقط. اترك ${cm('min')} على الأقل، أو اجعل الغرفتين متلاصقتين لتصبحا مساحة مفتوحة واحدة.`
      : `${thing(0)}: يوجد جدار داخلي سماكته ${cm('size')} فقط. اترك ${cm('min')} على الأقل.`;
    case 'home-large': return `طول البيت ${cm('size')}، والحد الأقصى ${cm('max')}. هل أُدخل أحد المقاسات بالمليمتر؟`;
    case 'room-closed': return `لا يمكن الدخول إلى ${thing(0)}: لا يوجد باب يربط هذا المكان ببقية البيت.`;
    case 'outdoor-open': return `لا يوجد جدار بين ${pairs(plan, ids, 'ar')}. اترك مسافة ${cm('size')}، وهي سماكة الجدار الخارجي.`;

    case 'opening-slanted': return `${thing(0)}: الوضع مائل. يجب أن يكون على امتداد الجدار.`;
    case 'opening-off-wall': return `${thing(0)} ${she('ليس على جدار. اسحبه', 'ليست على جدار. اسحبها', 0)} إلى أحد الجدران.`;
    case 'opening-past-end': return `${thing(0)} ${she('يتجاوز نهاية الجدار. حرّكه', 'تتجاوز نهاية الجدار. حرّكها', 0)} على امتداد الجدار أو قلّل ${she('عرضه', 'عرضها', 0)}.`;
    case 'opening-width': return `${thing(0)}: العرض ${cm('size')}، ويجب أن يكون بين ${cm('min')} و${cm('max')}.`;
    case 'openings-overlap': return `${thing(0)} و${thing(1)} في المكان نفسه. حرّك ${she('أحدهما', 'إحداهما', 0, 1)}.`;
    case 'opening-high': return `${thing(0)}: الارتفاع يصل إلى ${cm('size')} بينما السقف على ارتفاع ${cm('ceiling')}.`;
    case 'opening-over-yard': return `${thing(0)}: الارتفاع يصل إلى ${cm('size')}، بينما ارتفاع سور الحوش ${cm('wall')} فقط. اجعل الارتفاع ${cm('max')} أو أقل، ليبقى جزء من السور في الأعلى.`;
    case 'window-flat': return `${thing(0)}: لا يوجد ارتفاع كافٍ. يجب أن تعلو الحافة العليا عن السفلى بمقدار ${cm('min')} على الأقل.`;
    case 'window-inside': return `توجد نافذة بين ${plan ? `${describe(plan, ids[1], 'ar')} و${describe(plan, ids[2], 'ar')}` : 'غرفتين'}. هل المقصود باب، أم نافذة في جدار خارجي؟`;
    case 'door-direction': return `${thing(0)}: اتجاه الفتح على امتداد الجدار نفسه، لذلك يُفتح الآن نحو داخل الغرفة.`;
    case 'clear-wide': return `${thing(0)}: كُتب عرض الفتحة ${cm('size')}، بينما عرض الباب في المخطط ${cm('max')} فقط. قِس أحدهما مرة أخرى.`;

    case 'typed-lost': return `بعض علامات المقاسات المكتوبة في ${at} لا تطابق شكل الغرفة. بقيت المقاسات كما هي في الملف، لكنها تُعدّ مرسومة فقط.`;
    case 'clear-lost': return `عرض الفتحة المكتوب في ${at} لا يمكن أن يكون صحيحًا، لذلك تُرك. قِسه مرة أخرى والباب مفتوح.`;
    case 'check-off': return 'أحد القياسات الطويلة لم يعد يمتد من جدار إلى جدار. ارسمه من جديد.';

    case 'fixture-outside': return `${thing(0)} ${she('ليس بالكامل داخل الغرفة. حرّكه', 'ليست بالكامل داخل الغرفة. حرّكها', 0)}.`;
    case 'fixtures-overlap': return `${thing(0)} و${thing(1)} في المكان نفسه. حرّك ${she('أحدهما', 'إحداهما', 0, 1)}.`;
    case 'start-outside': return 'نقطة بداية الجولة ليست داخل غرفة، لذلك تبدأ الجولة من عند الباب.';

    case 'left-out': return `تعذّر استخدام ${at} بقيمته الحالية، لذلك تم تجاهله.`;
    case 'unknown-item': return `قطعة الأثاث ${quoted(String(data.value), 'ar')} غير معروفة في هذا الإصدار، لذلك لم تُعرض.`;
    case 'unknown-material': return `الخامة ${quoted(String(data.value), 'ar')} غير معروفة في هذا الإصدار، لذلك تظهر الخامة المعتادة بدلًا منها.`;
    case 'unknown-surface': return `يحتوي الملف على لون لسطح ${code(String(data.value))} غير موجود في هذا البيت، لذلك تم تجاهله.`;
    case 'bad-picture': return `لم تُستخدم الصورة أو المجسّم ${code(String(data.value))}. الملفات المقبولة: ${code('PNG، JPEG، WebP، GLB')} حتى ${data.max} م.ب.`;
  }
}

function pairs(plan: Plan | null, ids: string[], lang: Lang): string {
  const names = ids.map(id => (plan ? quoted(roomName(plan, id, lang), lang) : id));
  return names.join(lang === 'ar' ? ' و' : ' and ');
}
