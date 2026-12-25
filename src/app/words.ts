// Every word of the page, in both languages. A missing one is a type error.
import { NAME } from '../name.ts';
import type { Names } from '../plan/home.ts';
import type { Lang } from '../plan/words.ts';
import { number } from '../units.ts';

/** The name of the app. The file format has a name of its own (plan/types.ts), so this one can change at any time. */
export const APP_NAME: Names = NAME;

const en = {
  // header and views
  undo: 'Undo', redo: 'Redo', language: 'العربية', view3d: '3D', viewPlan: 'From above', viewWalk: 'Walk', wholeHome: 'Show the whole home', close: 'Close', cancel: 'Cancel', views: 'View', tools: 'Tools',
  saved: 'Saved in this browser', waiting: 'Saving…', failed: 'This browser cannot save it. Please save a file.', copied: '', newerShown: 'This home was changed in another tab. You see the latest version.', copyKept: 'This home was also changed in another tab. Your version is now a separate home, and both are kept.', sample: 'Sample home', sampleMore: 'Your changes make it your own copy.',
  myHome: 'My home', design: (n: number) => `Design ${n}`, copyOf: (name: string) => `${name}, copy`,
  invite: 'Look around this sample home, or go inside.', walkIn: 'Walk in', drawOwn: 'Draw my own home',
  // homes
  homes: 'Homes', samples: 'Sample homes', mine: 'My homes in this browser', newHome: 'New home', openFile: 'Open a file', saveFile: 'Save as a file', name: 'Name', deleteHome: 'Delete this home from the browser?', remove: 'Delete', export: 'Take it with you',
  picture: 'Picture of this view', drawing: 'Plan with sizes', list: 'Furniture list', model: '3D model (GLB)', private: 'Your home stays on this device. Nothing is sent anywhere.',
  designs: 'Designs of this home', addDesign: 'Copy this design', emptyDesign: 'Start with an empty design',
  // rooms
  rooms: 'Rooms', drawRoom: 'Draw a room', addDoor: 'Door', addWindow: 'Window', use: 'Used as', width: 'Width', depth: 'Depth', height: 'Height', length: 'Length', ceiling: 'Ceiling height', outerWall: 'Outside walls', innerWall: 'Inside walls', measures: 'The whole home', addFixture: 'Add to this room',
  drawHint: 'Draw a rectangle on the plan. Rooms side by side get one wall between them.', doorHint: 'Click or tap a wall for the door.', windowHint: 'Click or tap an outside wall for the window.', planHint: 'From above you can drag walls, rooms, doors and windows.',
  sill: 'Height of the sill', top: 'Upper edge', kind: 'Kind', swing: 'Hinged', slide: 'Sliding', open: 'No door leaf', otherHinge: 'Hinges on the other side', otherWay: 'Opens the other way', openDoor: 'Open', closeDoor: 'Close', turn: 'Turn', startHere: 'Start the walk here', removeRoom: 'Delete this room', notes: 'Notes about the plan',
  // furniture
  furniture: 'Furniture', all: 'All', placeHint: 'Click where it should stand. R turns it, Esc stops.', ownModel: 'Own 3D model (GLB)', copy: 'Copy', lock: 'Keep in place', unlock: 'Let it move', price: 'Price', note: 'Note', angle: 'Turned by', above: 'Above the floor', parts: 'Parts', lampOn: 'Lamp is on', inTheWay: 'Something is in the way here.',
  misfits: (n: number) => (n === 1 ? 'One piece of furniture has no place any more.' : `${n} pieces of furniture have no place any more.`), bringInside: 'Bring inside', stillOutside: 'Some pieces do not fit into any room.',
  // look
  look: 'Look', styles: 'Style for the whole home', light: 'Light', day: 'Day', evening: 'Evening', night: 'Night', lamps: 'Lamps', on: 'On', off: 'Off', paintHint: 'Click or tap a wall, a floor or a piece of furniture to change its material.', material: 'Material', color: 'Colour', usual: 'Back to the usual one', wholeRoom: 'All walls of this room', ownPicture: 'Own picture', pictureWidth: 'Real width of the picture', tileSize: 'Size of a tile or plank',
  shown: 'What is shown', labels: 'Room names', visible: 'Shown', hidden: 'Hidden', walls: 'Walls', full: 'Whole', low: 'Low', quality: 'Quality', qualityLow: 'Fast', qualityMedium: 'Normal', qualityHigh: 'Best',
  // walking
  walkKeys: 'Arrow keys or W A S D to walk, Shift to run, mouse to look, E for doors and lamps, Esc to leave.', walkTouch: 'Left thumb walks, right thumb looks. Tap a door to open it.', use_: 'E', openIt: 'open', closeIt: 'close', switchIt: 'switch', leave: 'Leave', clickToLook: 'Click to look around',
  // files
  notOpened: 'This file cannot be opened', openedWith: 'Opened, but some things were changed or left out', tooLarge: 'This file is larger than 60 MB.', storedBroken: 'A saved home cannot be read any more. You can save its text and send it to someone who can help.', saveText: 'Save the text', refused: 'That does not work here.', ok: 'All right', pictureBad: 'This picture cannot be used. Please take a PNG, JPEG or WebP file up to 8 MB.', modelBad: 'This model cannot be used. Please take one GLB file without outside or compressed parts, up to 24 MB.',
  preparing: 'Preparing the home…', noWebgl: 'This browser shows no 3D graphics. Your homes are safe; please try another browser.', lost: 'The graphics card had to start again. The picture comes back in a moment.', busy: 'One moment…',
};

type Words = typeof en;

/** Arabic has different forms for one, two, 3 to 10 and more. */
const pieces = (n: number): string => (n === 1 ? 'قطعة أثاث واحدة لم يعد لها مكان.' : n === 2 ? 'قطعتا أثاث لم يعد لهما مكان.' : `${number(n, 'ar')} ${n % 100 >= 3 && n % 100 <= 10 ? 'قطع' : 'قطعة'} أثاث لم يعد لها مكان.`);

const ar: Words = {
  undo: 'تراجع', redo: 'إعادة', language: 'English', view3d: 'ثلاثي الأبعاد', viewPlan: 'من الأعلى', viewWalk: 'تجوّل', wholeHome: 'إظهار المنزل كاملاً', close: 'إغلاق', cancel: 'إلغاء', views: 'طريقة العرض', tools: 'الأدوات',
  saved: 'محفوظ في هذا المتصفح', waiting: 'جارٍ الحفظ…', failed: 'تعذّر الحفظ في هذا المتصفح. احفظ المنزل في ملف.', copied: '', newerShown: 'تغيّر هذا المنزل في علامة تبويب أخرى، وهذه أحدث نسخة منه.', copyKept: 'تغيّر هذا المنزل في علامة تبويب أخرى أيضًا. حُفظت نسختك كمنزل مستقل، ولم يضع شيء.', sample: 'منزل نموذجي', sampleMore: 'عند أول تعديل يصبح نسختك الخاصة.',
  myHome: 'منزلي', design: n => `التصميم ${number(n, 'ar')}`, copyOf: name => `نسخة من ${name}`,
  invite: 'شاهد هذا المنزل النموذجي من الخارج، أو ادخل إليه.', walkIn: 'تفضّل بالدخول', drawOwn: 'ارسم منزلي',
  homes: 'المنازل', samples: 'منازل نموذجية', mine: 'منازلي في هذا المتصفح', newHome: 'منزل جديد', openFile: 'فتح ملف', saveFile: 'حفظ في ملف', name: 'الاسم', deleteHome: 'هل تريد حذف هذا المنزل من المتصفح؟', remove: 'حذف', export: 'خذه معك',
  picture: 'صورة لهذا المشهد', drawing: 'المخطط مع المقاسات', list: 'قائمة الأثاث', model: 'مجسّم ثلاثي الأبعاد (GLB)', private: 'منزلك يبقى على جهازك، ولا يُرسل أي شيء إلى أي مكان.',
  designs: 'تصاميم هذا المنزل', addDesign: 'نسخ هذا التصميم', emptyDesign: 'البدء بتصميم فارغ',
  rooms: 'الغرف', drawRoom: 'رسم غرفة', addDoor: 'باب', addWindow: 'نافذة', use: 'الاستخدام', width: 'العرض', depth: 'العمق', height: 'الارتفاع', length: 'الطول', ceiling: 'ارتفاع السقف', outerWall: 'الجدران الخارجية', innerWall: 'الجدران الداخلية', measures: 'المنزل كله', addFixture: 'إضافة إلى هذه الغرفة',
  drawHint: 'ارسم مستطيلاً على المخطط. الغرف المتجاورة يفصل بينها جدار واحد.', doorHint: 'اضغط على الجدار الذي تريد فيه الباب.', windowHint: 'اضغط على جدار خارجي لإضافة نافذة.', planHint: 'في العرض من الأعلى يمكنك سحب الجدران والغرف والأبواب والنوافذ.',
  sill: 'ارتفاع الحافة السفلية', top: 'الحافة العلوية', kind: 'النوع', swing: 'بمفصلات', slide: 'منزلق', open: 'فتحة بلا باب', otherHinge: 'المفصلات في الجهة الأخرى', otherWay: 'يفتح في الاتجاه الآخر', openDoor: 'فتح', closeDoor: 'إغلاق', turn: 'تدوير', startHere: 'بدء الجولة من هنا', removeRoom: 'حذف هذه الغرفة', notes: 'ملاحظات على المخطط',
  furniture: 'الأثاث', all: 'الكل', placeHint: 'اضغط حيث تريد وضع القطعة. مفتاح R للتدوير وEsc للإلغاء.', ownModel: 'مجسّم خاص بك (GLB)', copy: 'نسخ', lock: 'تثبيت في المكان', unlock: 'إلغاء التثبيت', price: 'السعر', note: 'ملاحظة', angle: 'زاوية الدوران', above: 'الارتفاع عن الأرض', parts: 'الأجزاء', lampOn: 'المصباح مضاء', inTheWay: 'يوجد ما يعيق القطعة هنا.',
  misfits: pieces, bringInside: 'إدخالها إلى أقرب غرفة', stillOutside: 'بعض القطع لا تتسع لها أي غرفة.',
  look: 'المظهر', styles: 'طراز المنزل كله', light: 'الإضاءة', day: 'نهار', evening: 'مساء', night: 'ليل', lamps: 'المصابيح', on: 'مضاءة', off: 'مطفأة', paintHint: 'اضغط على جدار أو أرضية أو قطعة أثاث لتغيير خامتها.', material: 'الخامة', color: 'اللون', usual: 'العودة إلى الخامة المعتادة', wholeRoom: 'كل جدران هذه الغرفة', ownPicture: 'صورة من جهازك', pictureWidth: 'عرض الصورة الحقيقي', tileSize: 'مقاس البلاطة أو اللوح',
  shown: 'ما يظهر في المشهد', labels: 'أسماء الغرف', visible: 'ظاهرة', hidden: 'مخفية', walls: 'الجدران', full: 'كاملة', low: 'منخفضة', quality: 'الجودة', qualityLow: 'سريعة', qualityMedium: 'عادية', qualityHigh: 'عالية',
  walkKeys: 'امشِ بالأسهم أو W A S D، واركض مع Shift، وانظر حولك بالفأرة. مفتاح E للأبواب والمصابيح، وEsc للخروج.', walkTouch: 'الإبهام الأيسر للمشي والأيمن للنظر. المس الباب لفتحه.', use_: 'E', openIt: 'فتح', closeIt: 'إغلاق', switchIt: 'تشغيل أو إطفاء', leave: 'خروج', clickToLook: 'اضغط للنظر حولك',
  notOpened: 'تعذّر فتح هذا الملف', openedWith: 'فُتح الملف، لكن بعض الأشياء تغيّرت أو حُذفت', tooLarge: 'حجم الملف أكبر من 60 ميغابايت.', storedBroken: 'تعذّرت قراءة أحد المنازل المحفوظة. يمكنك حفظ نصّه وإرساله إلى من يستطيع المساعدة.', saveText: 'حفظ النص', refused: 'هذا غير ممكن هنا.', ok: 'حسناً', pictureBad: 'لا يمكن استخدام هذه الصورة. اختر ملف PNG أو JPEG أو WebP لا يزيد على 8 ميغابايت.', modelBad: 'لا يمكن استخدام هذا المجسّم. اختر ملف GLB واحداً بلا أجزاء خارجية أو مضغوطة، ولا يزيد على 24 ميغابايت.',
  preparing: 'جارٍ تجهيز المنزل…', noWebgl: 'هذا المتصفح لا يعرض الرسوم ثلاثية الأبعاد. منازلك محفوظة، جرّب متصفحاً آخر.', lost: 'أُعيد تشغيل بطاقة الرسوم. سيعود المشهد بعد لحظة.', busy: 'لحظة من فضلك…',
};

export const WORDS: Record<Lang, Words> = { en, ar };
