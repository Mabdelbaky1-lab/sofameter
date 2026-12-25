// The sentences of the answer to "will it get in?", in the words of the page. One source for every sentence: what the
// answer says comes from here, what stands on buttons and fields comes from texts.json.
// words.ts puts `page` over its own English sentences. All of the Arabic ones are here, and the type checker names a missing one.
import type { Words } from './words.ts';

/**
 * English: only what the page says in another way, a group of sentences always as a whole. "Missing" and not "too big", because it
 * may be the door that is too small. And no sentence says "front door": a piece may also come through a gate, a terrace or a balcony.
 */
export const page: Partial<Words> = {
  passes: cm => `It gets in, with ${cm} cm to spare`,
  tight: cm => (cm ? `Tight: only ${cm} cm to spare` : 'Tight: it just fits, with nothing to spare'),
  stuck: cm => `It gets stuck: ${cm} cm missing`,
  stuckAtMost: cm => `It gets stuck: up to ${cm} cm missing`,
  tooTall: cm => `It gets stuck: ${cm} cm too tall`,
  tooLong: 'It gets stuck: it is far too long',
  noWay: 'No way leads there',
  unknown: 'We cannot say',
  tipped: poses => `Carry it ${poses}.`,
  unchecked: 'Not checked: the stairs, the lift and the landing at your door.',
  outside: 'Outside, in front of the door',
  reason: {
    'bad-input': 'A size is missing or cannot be right. Please check the numbers.',
    'too-large': 'The plan or the piece is larger than we can check.',
    'no-start': 'There is no free floor outside, in front of the door, to start from.',
    'no-goal': 'There is no free floor in this room.',
    'too-complex': 'This plan has so many corners and doors that the check would take too long.',
    stopped: 'The check was stopped before it was finished.',
    'no-way': 'You cannot get from this door to this room. Is a door missing in the plan, or does an open door block the way?',
  },
  fault: {
    'unknown-door': 'This door is not in the plan.',
    'unknown-room': 'This room is not in the plan.',
    'door-off-wall': 'This door is not in a wall. Move it onto a wall first.',
    'door-inside': 'This door leads from one room to another. Pick the one that leads outside.',
  },
  counted: {
    'clear-way': ({ width, height }, door) => (width === undefined ? `${door}: we assume it is ${height} cm high inside the frame. Nobody has measured that.`
      : `${door}: we assume it is ${width} cm wide and ${height} cm high inside the frame. Nobody has measured it.`),
    'half-open': ({ width, height }, door) => `${door}: a sliding door opens only half. We assume an opening ${width} cm wide and ${height} cm high.`,
    'both-leaves': (_, door) => `${door}: this is a double door, and both sides are open.`,
    'leaf-off': (_, door) => `${door}: the door is lifted off its hinges.`,
    'narrower-than-measured': ({ width }, door) => `${door}: in the plan it is narrower than what you typed. We used the ${width} cm from the plan.`,
    'side-doors-open': (_, doors) => `These doors are open too, for more room to turn: ${doors}.`,
    'side-doors-shut': (_, doors) => `These doors are shut, because they would be in the way when open: ${doors}.`,
    'space-outside': ({ width, depth }) => `Outside, in front of the door, we assume free space, ${width} cm wide and ${depth} cm deep.`,
    'legs-off': ({ height }) => `The legs are off. Without them it is ${height} cm high.`,
    'way-cleared': () => 'Furniture in the way is moved aside.',
  },
};

/** What people do with the piece at that place. */
const WHILE = { carry: '', turn: ' عند تدويرها', tip: ' عند قلبها' };

/** Arabic: simple standard Arabic like the rest of the page, spoken to one person. */
export const ar: Words = {
  passes: cm => `تدخل، ويبقى ${cm} سم`,
  tight: cm => (cm ? `تدخل بصعوبة: يبقى ${cm} سم فقط` : 'تدخل بالمقاس تمامًا، ولا يبقى شيء'),
  stuck: cm => `تعلق في الطريق: ينقص ${cm} سم`,
  stuckAtMost: cm => `تعلق في الطريق: ينقص ${cm} سم على الأكثر`,
  tooTall: cm => `تعلق في الطريق: ارتفاعها زائد ${cm} سم`,
  tooLong: 'تعلق في الطريق: أطول من اللازم بكثير',
  noWay: 'لا طريق يؤدي إلى هناك',
  unknown: 'لا نستطيع الجزم',
  tipped: poses => `انقلها ${poses}.`,
  then: '، ثم ',
  stillPossible: 'هذه ليست الكلمة الأخيرة: الأرجل تُفكّ، والوسائد تنضغط، والأسرّة والخزائن تُفكّك، ويمكن رفع الباب عن مفصلاته.',
  tipping: 'عند قلبها دع أسفلها ينزلق معها، وإلا احتاجت إلى مساحة أكبر مما فحصناه.',
  unchecked: 'لم يُفحص الدرج ولا المصعد ولا بسطة الدرج أمام بابك.',
  spare: (place, cm, doing) => `${place}: يبقى ${cm} سم${WHILE[doing]}.`,
  only: (place, cm, doing) => `${place}: ${cm ? `يبقى ${cm} سم فقط` : 'لا يبقى شيء'}${WHILE[doing]}. قِس هنا مرة أخرى.`,
  // the word before the number belongs to it, so no line may end between them (\u00a0)
  narrow: (cm, doing) => `أضيق من اللازم بـ\u00a0${cm} سم${WHILE[doing]}`,
  low: (cm, doing) => `أخفض من اللازم بـ\u00a0${cm} سم${doing === 'tip' ? WHILE.tip : ''}`,
  place: (place, trouble) => `${place}: ${trouble}.`,
  stuckHere: (place, trouble) => `تعلق هنا: ${place}${trouble ? `، ${trouble}` : ''}.`,
  reason: {
    'bad-input': 'هناك مقاس ناقص أو غير معقول. راجع الأرقام.',
    'too-large': 'المخطط أو القطعة أكبر مما نستطيع فحصه.',
    'no-start': 'لا توجد مساحة خالية أمام الباب من الخارج لنبدأ منها.',
    'no-goal': 'لا توجد مساحة خالية في هذه الغرفة.',
    'too-complex': 'في هذا المخطط زوايا وأبواب كثيرة، وسيطول الفحص أكثر من اللازم.',
    stopped: 'توقّف الفحص قبل أن ينتهي.',
    'no-way': 'لا يمكن الوصول من هذا الباب إلى هذه الغرفة. هل ينقص باب في المخطط، أو يسدّ باب مفتوح الطريق؟',
  },
  fault: {
    'unknown-door': 'هذا الباب غير موجود في المخطط.',
    'unknown-room': 'هذه الغرفة غير موجودة في المخطط.',
    'door-off-wall': 'هذا الباب ليس على جدار. ضعه على جدار أولًا.',
    'door-inside': 'هذا الباب بين غرفتين. اختر الباب الذي يؤدي إلى الخارج.',
  },
  held: { flat: 'على وضعها العادي', back: 'على ظهرها', edge: 'على حافتها الطويلة', end: 'واقفة على طرفها', side: 'على جنبها' },
  leavesOff: (doors, many) => (many ? `ارفع هذه الأبواب عن مفصلاتها: ${doors}.` : `ارفع هذا الباب عن مفصلاته: ${doors}.`),
  legsOff: cm => `فكّ الأرجل إذا كان ذلك ينقص ارتفاعها ${cm} سم على الأقل.`,
  tipIt: 'اقلبها أثناء النقل.',
  thenIn: 'عندها تدخل.',
  thenEasy: 'عندها يصبح المكان كافيًا.',
  comma: '، ', someDoor: 'باب', someRoom: 'غرفة', outside: 'أمام الباب من الخارج',
  counted: {
    'clear-way': ({ width, height }, door) => (width === undefined ? `${door}: نفترض أن ارتفاعه من داخل الإطار ${height} سم. لم يقِسه أحد.`
      : `${door}: نفترض أن عرضه من داخل الإطار ${width} سم وارتفاعه ${height} سم. لم يقِسه أحد.`),
    'half-open': ({ width, height }, door) => `${door}: الباب السحّاب يفتح نصفه فقط. نفترض أن عرض الفتحة ${width} سم وارتفاعها ${height} سم.`,
    'both-leaves': (_, door) => `${door}: باب بدرفتين، وكلتاهما مفتوحة.`,
    'leaf-off': (_, door) => `${door}: الباب مرفوع عن مفصلاته.`,
    'narrower-than-measured': ({ width }, door) => `${door}: هو في المخطط أضيق مما كتبته. أخذنا ${width} سم من المخطط.`,
    'side-doors-open': (_, doors) => `هذه الأبواب مفتوحة أيضًا ليتّسع المكان للدوران: ${doors}.`,
    'side-doors-shut': (_, doors) => `هذه الأبواب مغلقة، لأنها تسدّ الطريق إذا فُتحت: ${doors}.`,
    'space-outside': ({ width, depth }) => `نفترض أمام الباب من الخارج مساحة خالية، عرضها ${width} سم وعمقها ${depth} سم.`,
    'legs-off': ({ height }) => `الأرجل مفكوكة، والارتفاع بدونها ${height} سم.`,
    'way-cleared': () => 'يُزاح الأثاث الذي في الطريق جانبًا.',
  },
};
