/* Masareef quick-add parser.
 * Turns a spoken/typed sentence (English, Jordanian Arabic, Arabizi, or a mix) into transactions.
 * Fully offline: dictionaries + rules + what it learns from your own history. No network, no model.
 */
(function (root) {
  'use strict';

  /* ---------------- normalization ---------------- */
  const AR_DIAC = /[ً-ٰٟـ]/g; // harakat + tatweel
  const normDigits = s => String(s)
    .replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0)
    .replace(/٫/g, '.').replace(/٬/g, ',').replace(/،/g, ',').replace(/؛/g, ';').replace(/؟/g, '?');
  const normTok = s => s.replace(AR_DIAC, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').toLowerCase();
  const isAr = s => /[؀-ۿ]/.test(s);

  function tokenize(text) {
    let s = normDigits(text).replace(AR_DIAC, '').replace(/['’`]/g, '');
    s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');                                     // 1,200 -> 1200
    s = s.replace(/(\d+(?:\.\d+)?)(jds?|jod|dinars?|k)(?![a-z0-9])/gi, '$1 $2');      // 5jd -> 5 jd
    s = s.replace(/(\d)([؀-ۿ])/g, '$1 $2').replace(/([؀-ۿ])(\d)/g, '$1 $2');
    s = s.replace(/(\d)\.(?!\d)/g, '$1 ').replace(/(^|\D)\./g, '$1 ');                // sentence dots
    s = s.replace(/[!?;:()"“”,+&\-–—\n]/g, m => ' ' + (m === '\n' ? ',' : m) + ' ');
    return s.split(/\s+/).filter(Boolean).map(raw => ({ raw, n: normTok(raw) }));
  }

  const AR_PREFIXES = ['وبال', 'وال', 'بال', 'عال', 'فال', 'كال', 'لل', 'ال', 'و', 'ب', 'ل', 'ع', 'ف'];
  const LAT_PREFIXES = ['wel', 'wil', 'bel', 'bil', '3al', 'w', 'b'];
  /* forms of a token with attached prefixes removed (و "and", ب "for/with", ال "the", ع "on") */
  function variants(n, latin = false) {
    const out = [n];
    if (isAr(n)) {
      for (const p of AR_PREFIXES) if (n.startsWith(p) && n.length - p.length >= 2) out.push(n.slice(p.length));
    } else if (latin) {
      for (const p of LAT_PREFIXES) if (n.startsWith(p) && n.length - p.length >= 2) out.push(n.slice(p.length));
    }
    return out;
  }
  /* canonical key for learning: strip Arabic article/prefixes, English plural s */
  function canon(n) {
    if (isAr(n)) {
      for (const p of ['وبال', 'وال', 'بال', 'عال', 'فال', 'لل', 'ال']) if (n.startsWith(p) && n.length - p.length >= 2) return n.slice(p.length);
      return n;
    }
    if (n.length > 4 && n.endsWith('s') && !n.endsWith('ss')) return n.slice(0, -1);
    return n;
  }

  /* ---------------- number & money lexicon ---------------- */
  const LEX = new Map();
  const add = (words, obj) => words.trim().split(/\s+/).forEach(w => LEX.set(normTok(w), obj));
  const N = (v, words) => add(words, { k: 'n', v });

  ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'].forEach((w, i) => LEX.set(w, { k: 'n', v: i }));
  N(20, 'twenty عشرين 3eshreen 3ishreen 3eshrin 3ishrin 3shreen 3ishreen');
  N(30, 'thirty ثلاثين تلاتين تلاثين tlateen tlatin thalatheen tlaten');
  N(40, 'forty fourty اربعين arb3een arba3een arb3in arba3in');
  N(50, 'fifty خمسين 5amseen khamseen 5amsin khamsin 5amsen');
  N(60, 'sixty ستين sitteen sittin siteen');
  N(70, 'seventy سبعين sab3een sab3in');
  N(80, 'eighty ثمانين تمانين ثمنين tamaneen tmanin tamanin thamanin');
  N(90, 'ninety تسعين tis3een tis3in tes3een');
  N(1, 'واحد واحده وحده wa7ad wa7ed wahad wa7deh wa7de wa7da');
  N(2, 'اثنين اثنان ثنين تنين اتنين اثنتين ثنتين تنتين tnen tnein itnen itnein ethnein 2tnen tintein etnen');
  N(3, 'ثلاث ثلاثه تلات تلاته تلت tlat tlateh tlate tlaate tlaateh thalath tlatt tlata');
  N(4, 'اربع اربعه arba3 arba3a arba3ah arb3a arba3eh 2arba3');
  N(5, 'خمس خمسه 5ams 5amse 5amseh 5amsa khams khamse khamseh khamsa');
  N(6, 'ست سته sitt sitteh sitte sette setteh');
  N(7, 'سبع سبعه sab3 sab3a sab3ah sab3eh sab3e');
  N(8, 'ثمان ثماني ثمانيه تمان تمانيه ثمنيه تمنيه tamanyeh tamanye tmanyeh thamanyeh taman tamanya');
  N(9, 'تسع تسعه tis3a tes3a tis3ah tis3 tes3 tis3eh');
  N(10, 'عشر عشره 3ashra 3ashrah 3ashara 3asharah 3ashreh 3ashr');
  N(11, 'احدعش احدعشر حدعش احداعش 7da3sh 7ida3sh ida3sh 7d3sh');
  N(12, 'اثنعش طنعش اتنعش اثناعش تنعش اطنعش اتناعش itna3sh tna3sh 6na3sh itna3esh');
  N(13, 'ثلطعش تلتعش تلطعش ثلاثطعش تلتطعش tlat6a3sh tlatta3sh tlata3sh');
  N(14, 'اربعطعش اربعتعش arba36a3sh arbata3sh arba3ta3sh');
  N(15, 'خمسطعش خمستعش 5ams6a3sh khamsta3sh 5amsta3sh khamsata3sh');
  N(16, 'ستطعش ستعش سطعش sitta3sh sit6a3sh');
  N(17, 'سبعطعش سبعتعش sab3ata3sh saba3ta3sh');
  N(18, 'ثمنطعش تمنطعش ثمانطعش تمنتعش tamanta3sh tmanta3sh');
  N(19, 'تسعطعش تسعتعش tis3ata3sh tisa3ta3sh');
  N(200, 'ميتين مئتين مايتين ميتان mitein miten meeten mteen mitten');
  N(300, 'ثلاثميه تلتميه تلاتميه ثلثميه tlatmeyye tultmiyye');
  N(400, 'اربعميه ربعميه arba3meyye rub3meyye');
  N(500, 'خمسميه 5amsmeyye khamsmiyye 5ammeyye');
  N(600, 'ستميه sittmeyye');
  N(700, 'سبعميه sab3meyye');
  N(800, 'ثمنميه تمنميه ثمانميه tamanmeyye');
  N(900, 'تسعميه tis3meyye');
  N(2000, 'الفين الفان alfen alfein');
  add('hundred ميه مايه مئه ميت meyye miyye meeh mya miya mi2a meyeh miyeh meet', { k: 'h' });
  add('thousand thousands الف الاف تلاف الوف alf 2alf alaf 2alaf tlaf k', { k: 'k' });
  add('half نص نصف nus nos nuss noss', { k: 'f', v: 0.5 });
  add('quarter ربع rub3 rob3 ruba3 rube3', { k: 'f', v: 0.25 });
  add('and w wa و & + u', { k: 'and' });
  add('a', { k: 'a' });
  add('الا illa ella 2illa ila', { k: 'minus' });
  // currency units (value in JD); c = built-in count (dual forms)
  add('jd jds jod dinar dinars dinnar denar دينار دنانير دينارات ليره ليرات لير lira lera leera liras leerat lerat lirat dananeer', { k: 'u', m: 1 });
  add('ليرتين دينارين lirtein lerten lirten leerten leertein dinarein dinaren', { k: 'u', m: 1, c: 2 });
  add('قرش قروش ersh irsh 2irsh 2ersh qirsh piaster piasters 2rosh 2roush qroosh uroosh', { k: 'u', m: 0.01 });
  add('قرشين 2irshen irshein 2ershen', { k: 'u', m: 0.01, c: 2 });
  add('fils فلس', { k: 'u', m: 0.001 });
  add('شلن shilin shelen shilling shlen', { k: 'u', m: 0.05 });
  add('شلنين shilnen shlenen', { k: 'u', m: 0.05, c: 2 });
  add('بريزه briza breeze brize brizeh', { k: 'u', m: 0.1 });
  add('بريزتين brizten briztein', { k: 'u', m: 0.1, c: 2 });

  const MEASURE = new Set('kilo kilos كيلو كيلوات kg كغم gram grams غرام غم liter liters litre لتر لترات piece pieces pcs حبه حبات 7abbe 7abbeh 7abat x boxes box علب علبه packs pack باكيت cups كاسات كاسه items hours ساعه ساعات days ايام mins دقيقه times مرات % percent bottles قناني'.split(' ').map(normTok));
  const FOR_WORDS = new Set('for b bi be ب cost costs price سعر حق ثمن حقها حقه paid pay spent spend دفعت صرفت dafa3t dfa3t sraft saraft = was it'.split(' ').map(normTok));

  function look(tok) {
    if (/^\d+(\.\d+)?$/.test(tok.n)) return { k: 'd', v: parseFloat(tok.n) };
    const vs = variants(tok.n, true);
    for (const v of vs) {
      const L = LEX.get(v);
      if (L) {
        if (v !== tok.n && /ال$/.test(tok.n.slice(0, tok.n.length - v.length))) continue; // "الميه" = the water, not 100
        // don't treat stripped single-letter latin connectors etc. as numbers: only exact for connectors
        if (v !== tok.n && (L.k === 'and' || L.k === 'a' || L.k === 'minus')) continue;
        return { ...L, prefix: tok.n.slice(0, tok.n.length - v.length) };
      }
    }
    return null;
  }

  /* parse a money phrase starting at token i */
  function parseRun(T, i) {
    let total = 0, n = 0, cur = 0, frac = 0, hadNum = false, hasUnit = false, lastUnit = 0;
    let pendingAnd = false, minus = false, end = -1, isDigit = false, ints = false;
    for (let j = i; j < T.length; j++) {
      const L = look(T[j]);
      if (!L) break;
      const next = T[j + 1] ? look(T[j + 1]) : null;
      if (L.k === 'and') { if (!hadNum && !hasUnit) break; pendingAnd = true; continue; }
      if (L.prefix && /^(و|w)/.test(L.prefix) && (hadNum || hasUnit)) pendingAnd = true;   // "وعشرين", "w5amseen
      if (L.k === 'a') { if (next && next.k === 'f' && (hadNum || hasUnit)) continue; break; }
      if (L.k === 'minus') { if ((hadNum || hasUnit) && next && next.k === 'f') { minus = true; continue; } break; }
      if (L.k === 'd') {
        if (hadNum) break;
        if (hasUnit && !pendingAnd) break;
        cur = L.v; hadNum = true; isDigit = true; ints = true;
      } else if (L.k === 'n') {
        if (hasUnit && !pendingAnd) break;
        if (hadNum && isDigit) break;
        if (!hadNum || cur === 0 || pendingAnd || (cur >= 20 && cur % 10 === 0 && L.v < 10) || (cur % 100 === 0 && L.v < 100)) cur += L.v;
        else break;
        hadNum = true; ints = true;
      } else if (L.k === 'h') {
        if (hasUnit && !pendingAnd) break;
        if (cur > 0 && cur < 10 && !pendingAnd) cur *= 100;
        else if (cur === 0 || pendingAnd) cur += 100;
        else break;
        hadNum = true; ints = true;
      } else if (L.k === 'k') {
        if (!hadNum && L.prefix === undefined) { /* bare "k" */ }
        n += (cur || 1) * 1000; cur = 0; hadNum = true; ints = true;
      } else if (L.k === 'f') {
        const v = minus ? -L.v : L.v;
        if (hasUnit && !hadNum) total += v * lastUnit;
        else { frac += v; hadNum = true; }
        minus = false;
      } else if (L.k === 'u') {
        if (hasUnit && !pendingAnd && !hadNum) break;
        const count = L.c ? (hadNum && n + cur + frac ? (n + cur + frac) * L.c / L.c : L.c) : (hadNum ? n + cur + frac : 1);
        total += count * L.m;
        lastUnit = L.m; hasUnit = true; ints = true;
        n = 0; cur = 0; frac = 0; hadNum = false; isDigit = false;
      }
      pendingAnd = false;
      end = j;
    }
    if (end < i) return null;
    if (hadNum) {
      const v = n + cur;
      if (hasUnit) {
        if (lastUnit === 1 && frac === 0 && v >= 100 && v < 1000) total += v / 1000;      // "3 JD w 250" -> 3.250
        else if (lastUnit === 1 && frac === 0 && v >= 10 && v < 100) total += v / 100;    // "ليره وخمسين" -> 1.50
      } else {
        if (!ints) return null;               // just "half" with no number or currency
        total += v + frac;
      }
    }
    if (!(total > 0)) return null;
    return { start: i, end, fils: Math.round(total * 1000), hasUnit, isDigit };
  }

  /* ---------------- vocab: dates, types, accounts, stopwords ---------------- */
  const set = s => new Set(s.trim().split(/\s+/).map(normTok));
  const SEPARATORS = set(', and w wa و & + then also plus ثم بعدين وبعدين كمان وكمان ba3dein ba3den kaman ; ،');
  const CLAUSE_VERBS = set('صرفت دفعت اشتريت شريت جبت اخذت حطيت عبيت سحبت حولت قبضت استلمت دفعنا sraft dafa3t eshtarait jebt jibt 5adt akhadt 7atet 3abbet s7abt 7awalt');
  const STOP = set(`i im ive i've me my mine spent spend paid pay bought buy got get on for at in from with to the a an some of and also just was it its
    cost costs worth about around like used using via by gave give put had have today this that these those
    انا نزل نزلت صرفت دفعت اشتريت شريت جبت اخذت على ع عال عل ب في ف عند مع من ال و حق ثمن سعر بس كمان حوالي تقريبا اشي شي لل هاد هاي هذا هذي يعني دفعتها صرفتهم حطيت حقها ثمنها حقه دفعت عليه دفعنا اخدت
    ana nezel nizil sraft saraft srafet dafa3t dfa3t defa3t eshtarait ishtarait ishtareit shareit jbt jebt jibt 2a5adt akhadt 5adt 3ala 3a 3al b bi bel bil fi fe 3ind 3end ma3 min mn men el il al w wa 7a2 ha2 7ag taman bas kaman 7awali ta2reeban ishi shi hal hay hada yaane ya3ni`);
  const INCOME = set(`salary paycheck received receive earned earn income refund refunded bonus cashback sold
    راتب الراتب معاش المعاش قبضت استلمت وصلني اجاني اجتني ربحت بعت رجعولي مرتجع عيديه مكافاه بونص
    rateb ratib ma3ash ma3ashi 2abadt abadt qabadt estalamt istalamt wosolni wasalni ijani ejani rbe7t ribe7t be3t 3eedeyye eidiyye mukafa2a`);
  const TRANSFER = set('transfer transferred moved move حولت نقلت 7awalt 7awwalt 7awwlt na2alt nqalt');
  const WITHDRAW = set('withdrew withdraw withdrawal atm سحبت صراف الصراف s7abt sa7abt');
  const TO_WORDS = set('to into la لل ل عال 3al 3a على 3ala');

  const GENERIC = set('bank account card wallet my the بنك البنك حساب بطاقه محفظه');
  const TYPE_ALIASES = {
    cash: ['cash', 'كاش', 'نقدي', 'نقدا', 'نقد', 'kash', 'ka4', 'cashat'],
    credit: ['visa', 'فيزا', 'الفيزا', 'credit', 'كريدت', 'card', 'كارد', 'بطاقه', 'ماستر', 'master', 'mastercard', 'credit card'],
    checking: ['bank', 'بنك', 'debit', 'حساب', 'account', 'cliq', 'كليك'],
    savings: ['savings', 'saving', 'توفير', 'tawfeer'],
    wallet: ['wallet', 'محفظه', 'zain cash', 'zaincash', 'زين كاش', 'orange money', 'اورنج موني', 'dinarak', 'دينارك', 'ewallet'],
    investment: ['stocks', 'اسهم', 'invest', 'investment'],
  };

  const WEEKDAYS = [
    ['sunday', 'الاحد', 'الحد', 'a7ad', 'el7ad', 'l7ad'],
    ['monday', 'الاثنين', 'الاتنين', 'التنين', 'itnein', 'etnen', 'itnen'],
    ['tuesday', 'الثلاثاء', 'الثلاثا', 'التلات', 'التلاته', 'tlata', 'talat'],
    ['wednesday', 'الاربعاء', 'الاربعا', 'arb3a', 'arba3a'],
    ['thursday', 'الخميس', '5amees', 'khamees', 'khamis'],
    ['friday', 'الجمعه', 'jom3a', 'jum3a', 'jem3a'],
    ['saturday', 'السبت', 'sabt'],
  ].map(list => new Set(list.map(normTok)));
  const TODAY_W = set('today tonight اليوم lyom elyom ilyom alyom elyoum lyoum el-yom');
  const YEST_W = set('yesterday امبارح مبارح امس البارحه بارح imbare7 embare7 mbare7 mbari7 imbari7 ams 2ams yesterdy');
  const BEFORE_W = set('اول awal 2awal awwal');
  const DAY_LEAD = set('yom youm يوم on el il al last');

  /* ---------------- built-in category keywords (Jordan-flavoured) ---------------- */
  const KW = {
    'Dining out': `restaurant mat3am مطعم falafel فلافل shawarma shawerma شاورما hummus حمص foul فول burger برغر pizza بيتزا mansaf منسف
      knafeh kunafa kunafeh كنافه coffee قهوه ahweh 2ahwe qahwa starbucks cafe كافيه كوفي lunch dinner breakfast غدا عشا فطور fotour ftour 3asha ghada
      talabat طلبات hashem هاشم habibah حبيبه mcdonalds kfc tea shay شاي juice عصير 3aseer sandwich ساندويش سندويشه snack argileh arguileh ارجيله
      nescafe zinger زنجر fries بطاطا manakeesh مناقيش ka3ak كعك sushi dessert حلويات 7elweyat ice cream بوظه booza delivery food اكل akel`,
    'Groceries': `supermarket سوبرماركت سوبر carrefour كارفور cozmo كوزمو safeway سيفوي sameh سامح groceries grocery بقاله ba2ale dukkan دكان
      vegetables خضره خضار khodra fruit فواكه bread خبز 5obez khobez milk حليب 7aleeb eggs بيض meat لحمه la7me chicken جاج djaj jaj
      water مي rice رز ruz oil زيت sugar سكر cheese جبنه jibneh labaneh لبنه yogurt لبن tomatoes بندوره bandora mall-market`,
    'Transport': `taxi تكسي careem كريم uber اوبر bus باص gas petrol fuel بنزين banzeen benzine banzin servees سرفيس service parking
      صفه jett car-wash غسيل mechanic ميكانيكي ميكانيك tires كوشوك ترخيص tarkhees diesel سولار ride توصيله tawseeleh`,
    'Utilities': `electricity كهربا كهرباء kahraba water-bill internet انترنت نت net fiber فايبر orange اورنج zain زين umniah امنيه
      bill فاتوره fatoora recharge شحن sha7en رصيد raseed gas-cylinder جره غاز ghaz jarra`,
    'Subscriptions': `netflix نتفليكس spotify سبوتيفاي shahid شاهد osn youtube icloud apple-music chatgpt claude subscription اشتراك eshterak ishtirak
      disney anghami انغامي playstation-plus xbox-game-pass prime`,
    'Housing': `rent اجار ايجار ajar ijar furniture عفش موبيليا repairs تصليح tasle7 plumber سباك electrician كهربجي cleaning تنظيف maintenance صيانه
      house بيت dar دار`,
    'Shopping': `clothes اواعي awa3i ملابس shoes بوط boot كندره kondara amazon shein شي-ان noon نون mall مول city-mall taj abdali عبدلي electronics
      perfume عطر 3etr gift هديه hdiyye hadiyye watch ساعه bag شنته shanta jacket جاكيت ikea ايكيا`,
    'Health': `pharmacy صيدليه saydaliyeh saydaleyye doctor دكتور daktor hospital مستشفى mustashfa dentist اسنان medicine دوا dawa gym جيم
      clinic عياده 3yade lab مختبر vitamins haircut حلاق 7ala2 7ela2a barber`,
    'Entertainment': `cinema سينما movie فيلم games العاب al3ab playstation steam concert outing طلعه tal3a bowling بولينغ football كوره
      park ملاهي netflix-party escape`,
    'Travel': `hotel فندق flight طياره tayara ticket تذكره airbnb booking aqaba عقبه dead-sea البحر-الميت petra البترا rum wadi rum resort منتجع trip رحله re7le`,
    'Debt payment': `loan قرض 2ard installment قسط 2est ist debt دين dein`,
    'Salary': `salary راتب معاش rateb ratib ma3ash paycheck`,
    'Side income': `freelance project مشروع side شغل-جانبي`,
    'Gift': `gift هديه عيديه 3eedeyye eidiyye`,
    'Refund': `refund refunded مرتجع رجعولي cashback`,
  };
  const KWN = Object.fromEntries(Object.entries(KW).map(([k, v]) => [k.toLowerCase(), v.trim().split(/\s+/).map(w => normTok(w).replace(/-/g, ' '))]));

  function lev1(a, b) { // true if edit distance <= 1
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  function kwHit(vs, kw) {
    for (const t of vs) {
      if (t === kw) return true;
      if (kw.length >= 4 && t.startsWith(kw) && t.length - kw.length <= 3) return true;
      if (kw.length >= 5 && t.length >= 5 && lev1(t, kw)) return true;
    }
    return false;
  }

  /* ---------------- helpers ---------------- */
  const pad = n => String(n).padStart(2, '0');
  const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return toStr(d); };
  const inSet = (S, tok) => variants(tok.n).some(v => S.has(v));

  function detectDate(T, idxs, today) {
    for (let k = 0; k < idxs.length; k++) {
      const i = idxs[k], t = T[i];
      if (inSet(YEST_W, t)) {
        const prev = k > 0 ? T[idxs[k - 1]] : null;
        if (prev && inSet(BEFORE_W, prev)) return { date: addDays(today, -2), used: [idxs[k - 1], i] };
        return { date: addDays(today, -1), used: [i] };
      }
      if (t.n === 'day' && T[idxs[k + 1]]?.n === 'before' && T[idxs[k + 2]] && inSet(YEST_W, T[idxs[k + 2]])) return { date: addDays(today, -2), used: [i, idxs[k + 1], idxs[k + 2]] };
      if (inSet(TODAY_W, t)) return { date: today, used: [i] };
      if ((t.n === 'el' || t.n === 'il') && /^(yom|youm|yoom)$/.test(T[idxs[k + 1]]?.n || '')) return { date: today, used: [i, idxs[k + 1]] };
      // dd/mm
      const m = t.n.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
      if (m) {
        const td = parseD(today);
        let y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : td.getFullYear();
        let d = new Date(y, +m[2] - 1, +m[1]);
        if (!m[3] && d > td) d = new Date(y - 1, +m[2] - 1, +m[1]);
        if (d.getMonth() === +m[2] - 1) return { date: toStr(d), used: [i] };
      }
      for (let w = 0; w < 7; w++) {
        if (!WEEKDAYS[w].has(t.n)) continue;
        const prev = k > 0 ? T[idxs[k - 1]] : null;
        const english = /^[a-z]+day$/.test(t.n), arabicWithAl = isAr(t.n) && t.n.startsWith('ال');
        if (!english && !arabicWithAl && !(prev && DAY_LEAD.has(prev.n))) continue;
        const td = parseD(today);
        let back = (td.getDay() - w + 7) % 7;
        if (prev && prev.n === 'last' && back === 0) back = 7;
        const used = [i];
        if (prev && (DAY_LEAD.has(prev.n) || prev.n === 'يوم')) used.push(idxs[k - 1]);
        return { date: addDays(today, -back), used };
      }
    }
    return null;
  }

  function buildAccountMatchers(accounts) {
    const list = [];
    for (const a of accounts) {
      if (a.archived) continue;
      const names = [a.name, ...String(a.aliases || '').split(/[,،\n]/)].map(x => x.trim()).filter(Boolean);
      for (const nm of names) {
        const toks = tokenize(nm).map(t => t.n);
        if (toks.length) list.push({ a, toks, w: 4 + toks.length });
        for (const t of toks) if (t.length >= 3 && !GENERIC.has(t) && toks.length > 1) list.push({ a, toks: [t], w: 3 });
      }
      for (const al of TYPE_ALIASES[a.type] || []) list.push({ a, toks: al.split(' ').map(normTok), w: 1 + al.split(' ').length * 0.5 });
    }
    return list;
  }
  /* find account mentions in a token index list, returns [{a, used:[idx], pos, w}] in order */
  function detectAccounts(T, idxs, matchers) {
    const found = [];
    for (let k = 0; k < idxs.length; k++) {
      let best = null;
      for (const m of matchers) {
        if (k + m.toks.length > idxs.length) continue;
        let ok = true;
        for (let q = 0; q < m.toks.length; q++) {
          const vs = variants(T[idxs[k + q]].n);
          if (!vs.includes(m.toks[q])) { ok = false; break; }
        }
        if (ok && (!best || m.w > best.w)) best = { a: m.a, used: idxs.slice(k, k + m.toks.length), pos: k, w: m.w };
      }
      if (best) {
        // if two different accounts share a type alias, prefer the one used most recently (resolved by caller order)
        found.push(best);
        k += best.used.length - 1;
      }
    }
    return found;
  }

  /* ---------------- main ---------------- */
  function parse(text, ctx) {
    const today = ctx.today;
    const T = tokenize(text);
    if (!T.length) return [];

    // 1. money runs
    const runs = [];
    for (let i = 0; i < T.length;) {
      const r = parseRun(T, i);
      if (r) {
        const prev = T[r.start - 1], nextTok = T[r.end + 1];
        const firstPrefix = look(T[r.start])?.prefix || '';
        r.forWord = (prev && inSet(FOR_WORDS, prev)) || firstPrefix === 'ب' || firstPrefix === 'b';
        r.measure = !!(nextTok && MEASURE.has(nextTok.n));
        r.countLike = !r.hasUnit && !r.forWord && !!nextTok && !SEPARATORS.has(nextTok.n) && !look(nextTok) && !MEASURE.has(nextTok.n) && !STOP.has(nextTok.n);
        r.score = (r.hasUnit ? 4 : 0) + (r.forWord ? 2 : 0) - (r.measure ? 5 : 0) + (r.isDigit ? 0.5 : 0) + r.start * 0.01;
        runs.push(r);
        i = r.end + 1;
      } else i++;
    }
    if (!runs.length) return [];
    const inRun = new Array(T.length).fill(-1);
    runs.forEach((r, ri) => { for (let j = r.start; j <= r.end; j++) inRun[j] = ri; });

    // 2. split into clauses
    let segs = [[]];
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (inRun[i] < 0) {
        if (SEPARATORS.has(t.n)) { if (segs[segs.length - 1].length) segs.push([]); continue; }
        if (isAr(t.n) && t.n.startsWith('و') && CLAUSE_VERBS.has(t.n.slice(1)) && segs[segs.length - 1].length) segs.push([]);
        else if (/^w[a-z0-9]/.test(t.n) && CLAUSE_VERBS.has(t.n.slice(1)) && segs[segs.length - 1].length) segs.push([]);
      }
      segs[segs.length - 1].push(i);
    }
    segs = segs.filter(s => s.length).map(idxs => ({ idxs, runs: [...new Set(idxs.map(i => inRun[i]).filter(x => x >= 0))] }));

    const bestRun = s => s.runs.map(ri => runs[ri]).filter(r => !r.measure || s.runs.length === 1).sort((a, b) => b.score - a.score)[0];
    // merge segments without money into a neighbour
    const merged = [];
    for (const s of segs) {
      if (!s.runs.length || !bestRun(s)) {
        if (merged.length) { merged[merged.length - 1].idxs.push(...s.idxs); merged[merged.length - 1].runs.push(...s.runs); }
        else merged.push({ ...s, orphan: true });
      } else if (merged.length && merged[merged.length - 1].orphan) {
        const o = merged.pop();
        merged.push({ idxs: [...o.idxs, ...s.idxs], runs: [...o.runs, ...s.runs] });
      } else merged.push(s);
    }
    // "3 coffees and 2 cakes for 7": weak count-like amounts merge into the next clause when a strong amount exists
    const strongExists = runs.some(r => r.hasUnit || r.forWord);
    const segs2 = [];
    for (let k = 0; k < merged.length; k++) {
      const s = merged[k], b = bestRun(s);
      if (!b) continue;
      if (strongExists && !(b.hasUnit || b.forWord) && b.countLike && k + 1 < merged.length) {
        merged[k + 1] = { idxs: [...s.idxs, ...merged[k + 1].idxs], runs: [...s.runs, ...merged[k + 1].runs] };
        continue;
      }
      segs2.push(s);
    }

    // 3. global context
    const allIdx = T.map((_, i) => i);
    const matchers = buildAccountMatchers(ctx.accounts || []);
    const gDate = detectDate(T, allIdx.filter(i => inRun[i] < 0), today);
    const gAcc = detectAccounts(T, allIdx.filter(i => inRun[i] < 0), matchers);
    const defaultAcc = ctx.defaultAccountId || (ctx.accounts || []).find(a => !a.archived)?.id || null;

    const learned = buildLearned(ctx);

    return segs2.map(s => {
      const r = bestRun(s);
      const rest = s.idxs.filter(i => !(i >= r.start && i <= r.end));
      const date = detectDate(T, rest.filter(i => inRun[i] < 0), today) || gDate;
      const accs = detectAccounts(T, rest.filter(i => inRun[i] < 0), matchers);
      const segAccs = accs.length ? accs : gAcc;
      const used = new Set([...(date?.used || []), ...accs.flatMap(x => x.used)]);

      // type
      let type = 'expense';
      const has = S => rest.some(i => inSet(S, T[i]));
      const gotPaid = rest.some((i, k) => /^(got|get|getting)$/.test(T[i].n) && /^(paid|salary|my)$/.test(T[rest[k + 1]]?.n || ''));
      let fromId = null, toId = null;
      if (has(WITHDRAW)) {
        type = 'transfer';
        const cash = (ctx.accounts || []).find(a => !a.archived && a.type === 'cash');
        toId = cash?.id || null;
        fromId = segAccs.find(x => x.a.id !== toId)?.a.id || (ctx.accounts || []).find(a => !a.archived && a.type === 'checking')?.id || defaultAcc;
      } else if (has(TRANSFER)) {
        type = 'transfer';
        if (segAccs.length >= 2) { fromId = segAccs[0].a.id; toId = segAccs[1].a.id; }
        else if (segAccs.length === 1) {
          const before = T[segAccs[0].used[0] - 1];
          const prefix = variants(T[segAccs[0].used[0]].n);
          const isTo = (before && TO_WORDS.has(before.n)) || /^(لل|ل|عال)/.test(T[segAccs[0].used[0]].n) && prefix.length > 1;
          if (isTo) { toId = segAccs[0].a.id; fromId = defaultAcc !== toId ? defaultAcc : (ctx.accounts || []).find(a => !a.archived && a.id !== toId)?.id; }
          else { fromId = segAccs[0].a.id; toId = (ctx.accounts || []).find(a => !a.archived && a.id !== fromId && a.type === 'savings')?.id || null; }
        }
      } else if (has(INCOME) || gotPaid) type = 'income';

      // description tokens
      const descIdx = rest.filter(i => !used.has(i) && (inRun[i] < 0 || runs[inRun[i]].countLike || runs[inRun[i]].measure || inRun[i] !== runs.indexOf(r)));
      const content = descIdx.filter(i => {
        const t = T[i];
        if (SEPARATORS.has(t.n) || STOP.has(t.n)) return false;
        if (inRun[i] < 0) {
          const L = look(t);
          if (L && L.k === 'u') return false;
          if (inSet(INCOME, t) && type === 'income' && !/salary|راتب|معاش/.test(t.n)) return false;
          if (inSet(TRANSFER, t) || inSet(WITHDRAW, t)) return false;
          if (variants(t.n).some(v => STOP.has(v)) && t.n.length <= 3) return false;
        }
        return true;
      });
      const name = prettyName(content.map(i => T[i].raw));

      // category
      let categoryId = null, why = '';
      if (type !== 'transfer') {
        const kind = type === 'income' ? 'income' : 'expense';
        const cats = (ctx.categories || []).filter(c => c.kind === kind);
        const toks = content.map(i => T[i]);
        const pick = scoreCategories(toks, cats, learned, name);
        categoryId = pick.id; why = pick.why;
      }
      let accountId = fromId || segAccs[0]?.a.id || defaultAcc;
      if (type === 'transfer' && !toId) toId = (ctx.accounts || []).find(a => !a.archived && a.id !== accountId)?.id || null;

      return {
        type, amount: r.fils, name, categoryId, why,
        accountId, toAccountId: type === 'transfer' ? toId : null,
        date: date?.date || today,
        accountGuessed: !segAccs.length && type !== 'transfer',
        text: s.idxs.map(i => T[i].raw).join(' '),
      };
    }).filter(e => e.amount > 0);
  }

  function prettyName(raws) {
    const words = raws.map(w => {
      if (isAr(w)) {
        const n = w.replace(AR_DIAC, '');
        for (const [p, r] of [['وبال', 'ال'], ['بال', 'ال'], ['عال', 'ال'], ['فال', 'ال'], ['وال', 'ال']]) if (n.startsWith(p) && n.length - p.length >= 2) return r + n.slice(p.length);
        return n;
      }
      return w;
    });
    let s = words.join(' ').replace(/\s+/g, ' ').trim();
    if (/^[a-z]/.test(s)) s = s.charAt(0).toUpperCase() + s.slice(1);
    return s.slice(0, 60);
  }

  /* learned associations: confirmed quick-add words (ctx.vocab) + names of all past transactions */
  function buildLearned(ctx) {
    const words = new Map(), names = new Map();
    const bump = (m, k, cat, w) => { if (!k) return; let o = m.get(k); if (!o) m.set(k, o = {}); o[cat] = (o[cat] || 0) + w; };
    for (const t of ctx.txns || []) {
      if (!t.categoryId || !t.name) continue;
      const toks = tokenize(t.name).map(x => canon(x.n)).filter(x => x.length >= 2 && !STOP.has(x));
      bump(names, toks.join(' '), t.categoryId, 1);
      for (const k of new Set(toks)) bump(words, k, t.categoryId, 1);
    }
    for (const [k, o] of Object.entries(ctx.vocab || {})) for (const [cat, c] of Object.entries(o)) bump(words, k, cat, c * 3);
    return { words, names };
  }

  function scoreCategories(toks, cats, learned, name) {
    if (!cats.length) return { id: null, why: '' };
    const score = new Map(cats.map(c => [c.id, 0]));
    const reason = new Map();
    const keys = toks.map(t => canon(t.n)).filter(x => x.length >= 2 && !STOP.has(x));
    // whole-name history match
    const full = learned.names.get(keys.join(' '));
    if (full) for (const [cid, c] of Object.entries(full)) if (score.has(cid)) { score.set(cid, score.get(cid) + 6 + Math.min(c, 4)); reason.set(cid, 'from your history'); }
    for (const k of keys) {
      const o = learned.words.get(k);
      if (!o) continue;
      for (const [cid, c] of Object.entries(o)) if (score.has(cid)) { score.set(cid, score.get(cid) + Math.min(c, 9) * 0.8); if (!reason.has(cid)) reason.set(cid, `learned “${k}”`); }
    }
    const joined = ' ' + toks.map(t => t.n).join(' ') + ' ';
    for (const c of cats) {
      const list = KWN[normTok(c.name)];
      if (!list) continue;
      for (const kw of list) {
        const hit = kw.includes(' ') ? joined.includes(' ' + kw + ' ') : toks.some(t => kwHit(variants(t.n), kw));
        if (hit) { score.set(c.id, score.get(c.id) + 2); if (!reason.has(c.id)) reason.set(c.id, `keyword “${kw}”`); break; }
      }
    }
    let best = null;
    for (const c of cats) if (!best || score.get(c.id) > score.get(best.id)) best = c;
    if (score.get(best.id) <= 0) {
      const other = cats.find(c => /^other/i.test(c.name)) || cats[cats.length - 1];
      return { id: other.id, why: 'no match, defaulted' };
    }
    return { id: best.id, why: reason.get(best.id) || '' };
  }

  /* remember a confirmed entry so similar sentences get the same category next time */
  function learn(vocab, name, categoryId) {
    if (!categoryId || !name) return vocab;
    for (const k of new Set(tokenize(name).map(t => canon(t.n)).filter(x => x.length >= 2 && !STOP.has(x) && !look({ n: x })))) {
      const o = vocab[k] || (vocab[k] = {});
      o[categoryId] = Math.min((o[categoryId] || 0) + 1, 20);
    }
    return vocab;
  }

  const api = { parse, learn, tokenize, _parseRun: parseRun };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MasareefParser = api;
})(typeof self !== 'undefined' ? self : this);
