# [Sofameter صوفامتر](https://mabdelbaky1-lab.github.io/sofameter/)

**[Open the page](https://mabdelbaky1-lab.github.io/sofameter/)** · [بالعربية](#بالعربية)

A free 3D home planner that takes the sizes from your tape measure and tells you, before you buy, whether the sofa fits the room and gets through the door.

![A sofa is carried through the gate of a small home to its place, and a yellow sign says how many centimetres are left](docs/gets-in.webp)

## What it does

**Will it get in?** It carries the sofa from your front door to its room, through every door on the way, and says how many centimetres are left or missing.

![The way of a sofa through a home, and the answer beside it](docs/way.webp)

**A typed size stays as typed.** Type the rooms as you measured them, then one long way across the home: if the two do not agree, it says how much is missing and which wall to measure again.

![A plan with a yellow tape across two rooms, and the centimetres that are missing](docs/check.webp)

**The whole home is in one link.** Whoever opens it walks through your home, on a phone too, without an app, an account or a server.

<img src="docs/link.webp" alt="A home that somebody sent, on a phone" width="300">

## How to use it

1. **Draw.** Start with one room and type its width and length. Then add the other rooms, the doors and the windows.
2. **Check.** Measure one long way across several rooms and type what your tape says.
3. **Furnish.** Choose a piece, type the sizes from the shop page and drag it to its place. Yellow tapes show the gaps around it.
4. **Ask.** "Will it get in?" shows the way of the piece from your front door to its room, and how much is left.
5. **Share.** Copy the link and send it, or save the home as a file.

## Good to know

- Right angles only, one floor, no stairs. Slanted and round walls cannot be drawn.
- Sizes are whole centimetres.
- "Will it get in?" is a careful calculation, not a promise. It counts a piece as a full box, does not tilt it at a slant, and does not check stairs, lift and landing. Handles, skirting boards and radiators are not in the plan. Measure narrow places again.
- When nobody typed the clear width of a door, the height of the ceiling or the size of the landing, the answer counts on a guess and says so. A small landing or a low ceiling can turn a yes into a no.
- The number of people in a majlis is an estimate. Shops may count corners in another way.
- Your homes are kept in this browser only. A browser can delete them; Safari can do so when you have not used the page for seven days. Save a file.
- Whoever has the link can see the home. The app that carries the link can see it, too.
- The tool is for planning furniture, not for building.
- Without a working graphics chip walking through a big home is slow.
- Lamps shine through walls, and mirrors do not show the room.
- The steps for "Undo" are gone when the page is closed. The home itself is kept.
- The page does not notice when two doors would hit each other.

## What was tested

`npm run check` goes through the page like a person, in a real Chrome: it draws, types sizes, furnishes, asks, saves, sends a link, opens it again and walks, in both languages, in the window of a computer and in one as small as a phone, with the mouse, with fingers and with the keyboard alone. It also proves that nothing leaves your device.

The last complete run was on 26 December 2026, on a Mac with an Apple M5 chip, 16 GB of memory and macOS 27.3, with Chrome 159: 948 unit tests and 269 checks in the browser. All are green, two of the browser checks only after the check itself was repaired.

How fast the page is there:

| | |
| --- | --- |
| First visit, from a server on the same computer, until the home can be turned | 0.7 to 0.9 seconds |
| The same in a phone window, with a processor slowed down four times and a network of 9 Mbit/s | 2.0 to 2.3 seconds |
| Walking through a home, 1440 × 900 with double pixels | 234 to 291 pictures a second |
| Walking without any graphics chip, 1280 × 800 | 9 to 16 pictures a second |

What was not tested yet:

- No real phone was tried, only windows of the same size on a computer.
- Safari, Firefox and Windows were not tried.
- Nobody has proofread the Arabic.
- Nobody has sent a long link through WhatsApp, mail or SMS. The square code for another phone stays switched off until three real phones have read it.
- No real sofa was carried. "Will it get in?" was compared with a second program and with formulas, not with a staircase in Riyadh.

## Run it yourself

You need Node 26 and, for the checks in the browser, Google Chrome.

```sh
npm ci
npm run dev      # the page on your own computer
npm run check    # types, all tests, both builds, and the checks in Chrome
```

`npm run build` makes the page, `npm run build:single` makes one file that opens from the disk without a network. The pictures above come from the page itself: `node tests/browser/run.mjs --only readme` takes them again.

| Folder | What is in it |
| --- | --- |
| `src/plan` | rooms, walls, doors, typed sizes and long measurements; no browser and no packages |
| `src/design` | furniture in a home, the gaps around it, and the file of a home |
| `src/fit` | the calculation behind "Will it get in?" |
| `src/link` | a whole home as one link, and back |
| `src/core` | the open home with "Undo", and what the browser keeps |
| `src/geometry`, `src/furniture`, `src/materials` | walls, furniture, wood and cloth, all made by code |
| `src/scene` | the 3D picture: light, cameras, walking |
| `src/page` | what you see and press; every word stands in `texts.json`, in both languages |
| `src/getin`, `src/majlis` | the cards for the way of a piece and for the seats of a majlis |
| `tests` | the checks in the browser; the other tests stand beside the code |

Worth opening first:

- [`src/fit/solve.ts`](src/fit/solve.ts): turns a box round every corner of a home and proves that it gets through.
- [`src/link/home-link.ts`](src/link/home-link.ts): puts a home into a link that every messenger leaves alone.
- [`src/plan/typed.test.ts`](src/plan/typed.test.ts): makes 1,000 random changes and shows that no typed size ever moved by itself.

A home is a JSON file. All lengths are whole centimetres, x goes to the right and y goes down, as on a drawing. A room is the list of its inner corners. A door and a window have two points on a wall. Walls are never stored: they are the gaps between the rooms. [`src/plan/types.ts`](src/plan/types.ts) describes every field.

## Licence

MIT, see [LICENSE](LICENSE). The fonts are Reem Kufi, IBM Plex Sans and IBM Plex Sans Arabic, under the SIL Open Font License. All parts from other people and their licences are in [THIRD-PARTY.md](THIRD-PARTY.md).

Made by [Mohamed Abdelbaky](https://github.com/Mabdelbaky1-lab). AI tools helped in the process.

---

<div dir="rtl">

## بالعربية

**[افتح الصفحة](https://mabdelbaky1-lab.github.io/sofameter/)**

صوفامتر أداة مجانية ترسم بها بيتك بالأبعاد الثلاثية: اكتب المقاسات كما أخذتها، واعرف قبل الشراء هل تتسع الغرفة للكنبة وهل تمر من الباب.

![كنبة تُنقل من باب بيت صغير إلى مكانها، ولافتة صفراء تقول كم سنتيمترًا يبقى](docs/gets-in-ar.webp)

### ماذا تقدّم لك

**هل تدخل القطعة؟** ترى الكنبة وهي تُنقل من باب البيت إلى غرفتها عبر كل باب في الطريق، وتعرف كم سنتيمترًا يبقى أو ينقص.

![طريق كنبة داخل البيت وبجانبه الجواب](docs/way-ar.webp)

**ما تكتبه يبقى كما كتبته.** اكتب مقاسات الغرف، ثم قِس مسافة واحدة طويلة تمر بعدة غرف. إن لم يتطابق القياسان عرفت كم ينقص، ومن أين تبدأ القياس من جديد.

![مخطط يمر عليه شريط قياس أصفر عبر غرفتين، والسنتيمترات الناقصة](docs/check-ar.webp)

**البيت كله في رابط واحد.** أرسله لأهلك أو لصاحب المحل، فيفتحه من جواله ويتجوّل في بيتك، بلا تطبيق ولا حساب ولا خادم.

<img src="docs/link-ar.webp" alt="بيت وصل في رابط، على شاشة جوال" width="300">

### طريقة الاستخدام

1. **ارسم.** ابدأ بغرفة واحدة واكتب عرضها وطولها، ثم أضف بقية الغرف والأبواب والنوافذ.
2. **تحقّق.** قِس مسافة طويلة تمر بعدة غرف، واكتب قراءة الشريط.
3. **أثّث.** اختر قطعة، واكتب مقاساتها كما هي في صفحة المتجر، واسحبها إلى مكانها. الأشرطة الصفراء تبيّن المسافات حولها.
4. **اسأل.** زر «هل تدخل القطعة؟» يريك طريقها من باب البيت إلى الغرفة، وكم يبقى.
5. **شارك.** انسخ الرابط وأرسله، أو احفظ البيت في ملف.

### قبل أن تعتمد عليه

- زوايا قائمة وطابق واحد فقط، بلا درج. ولا يمكن رسم جدران مائلة أو منحنية.
- المقاسات بالسنتيمتر الكامل.
- الجواب عن سؤال «هل تدخل القطعة؟» حساب متحفّظ وليس وعدًا. تُحسب القطعة كصندوق كامل ولا تُمال بزاوية، ولا يشمل الحساب الدرج والمصعد والبسطة. والمقابض والنعلات والدفايات ليست في المخطط، فقِس الأماكن الضيقة مرة أخرى.
- ما دام أحد لم يكتب عرض فتحة الباب الفعلي أو ارتفاع السقف أو مساحة البسطة، فالجواب مبني على تقدير، والصفحة تذكر ذلك. وقد تقلب بسطة ضيقة أو سقف منخفض الجواب من نعم إلى لا.
- عدد الأشخاص في المجلس تقدير، وقد تحسب المحلات الزوايا بطريقة مختلفة.
- بيوتك محفوظة في هذا المتصفح فقط، وقد يحذفها المتصفح. ويمكن أن يفعل Safari ذلك إذا لم تفتح الصفحة سبعة أيام. لذلك احفظ نسخة في ملف.
- كل من يصله الرابط يستطيع أن يرى البيت، والتطبيق الذي ينقل الرابط يستطيع أن يراه أيضًا.
- الأداة لتخطيط الأثاث وليست للبناء.
- التجوّل في بيت كبير بطيء على جهاز لا تعمل بطاقة الرسومات فيه.
- ضوء المصابيح يمرّ عبر الجدران، والمرايا لا تعكس الغرفة.
- خطوات «تراجع» تضيع عند إغلاق الصفحة، أما البيت نفسه فيبقى محفوظًا.
- لا تنتبه الصفحة إذا كان بابان سيصطدمان ببعضهما.

### ما جُرّب وما لم يُجرَّب

الأمر `npm run check` يستعمل الصفحة كما يستعملها الناس داخل متصفح Chrome: يرسم ويكتب المقاسات ويؤثّث ويسأل ويحفظ ويرسل رابطًا ثم يفتحه ويتجوّل، باللغتين، في نافذة حاسوب وفي نافذة بحجم الجوال، بالفأرة وبالأصابع وبلوحة المفاتيح وحدها. ويتأكد أيضًا أن لا شيء يغادر جهازك.

آخر تشغيل كامل كان في 26 ديسمبر 2026 على جهاز Mac بمعالج Apple M5 وذاكرة 16 غيغابايت ونظام macOS 27.3 ومتصفح Chrome 159: ‏948 اختبارًا للكود و269 فحصًا في المتصفح. كلها ناجحة، غير أن اثنين من فحوص المتصفح لم ينجحا إلا بعد إصلاح الفحص نفسه.

سرعة الصفحة على هذا الجهاز:

| | |
| --- | --- |
| أول زيارة من خادم على الجهاز نفسه، حتى يمكن تدوير البيت | من 0.7 إلى 0.9 ثانية |
| الزيارة نفسها في نافذة بحجم الجوال، بمعالج أبطأ أربع مرات وشبكة سرعتها 9 ميغابت في الثانية | من 2.0 إلى 2.3 ثانية |
| التجوّل في البيت، بمقاس 1440 × 900 وبكثافة بكسل مضاعفة | من 234 إلى 291 صورة في الثانية |
| التجوّل بلا بطاقة رسومات، بمقاس 1280 × 800 | من 9 إلى 16 صورة في الثانية |

وما لم يُجرَّب بعد:

- لم تُفتح الصفحة على جوال حقيقي، بل في نوافذ بحجم الجوال على الحاسوب.
- لم تُجرَّب في Safari ولا Firefox ولا على Windows.
- لم يراجع أحد النص العربي بعد.
- لم يُرسل رابط طويل عبر واتساب أو البريد أو الرسائل النصية. والرمز المربّع الذي يُمسح بجوال آخر مغلق حتى تقرأه ثلاثة جوالات حقيقية.
- لم تُحمل كنبة حقيقية. قورن حساب «هل تدخل القطعة؟» ببرنامج ثانٍ وبمعادلات، لا بدرج عمارة في الرياض.

### شغّلها على جهازك

تحتاج إلى Node 26، وإلى متصفح Google Chrome لفحوص المتصفح. والأوامر هي نفسها في الأعلى: `npm ci` ثم `npm run dev`، و`npm run check` لكل الفحوص. وشرح مجلدات الكود وملف البيت بالإنجليزية في الجزء الأول.

### الرخصة

رخصة MIT في ملف [LICENSE](LICENSE). والخطوط هي ريم كوفي وIBM Plex Sans وIBM Plex Sans Arabic برخصة SIL Open Font License، وتراخيص كل ما صنعه آخرون في [THIRD-PARTY.md](THIRD-PARTY.md).

من عمل [Mohamed Abdelbaky](https://github.com/Mabdelbaky1-lab). ساعدت أدوات الذكاء الاصطناعي في العمل.

</div>
