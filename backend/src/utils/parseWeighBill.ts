/** Parse weighment slips. Trip weight comes from Net, Nett Weight, or Accepted Qty. */

export type WeighBillParse = {
  net_weight_mt: number | null;
  accepted_weight_mt: number | null;
  goods_weight: number | null;
  weight_source: 'ACCEPTED' | 'NET' | null;
  slip_no: string | null;
  vehicle_no: string | null;
  heading_name: string | null;
  party_name: string | null;
  unit_name: string | null;
  bill_date: string | null;
};

const NOISE_NAME = /\b(PRIVATE|LIMITED|PVT|LTD|COMPANY|NUTRITION|INDUSTRIES?|HATCHERIES+|FEEDS?|FARM|TRADERS?|AND|COMMISSION|PRODUCTS?|AGRO|ANIMAL|GOVT|APPROVED)\b/gi;

const STATE_CODES = 'AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TG|TN|TR|TS|UK|UP|WB';

export const normalizeVehicleNo = (value?: string | null) =>
  String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const foldPlateChars = (value: string) =>
  String(value || '')
    .toUpperCase()
    .replace(/[OQD]/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/G/g, '6')
    .replace(/[BE]/g, '8');

export const vehicleNosMatch = (a?: string | null, b?: string | null) => {
  const x = normalizeVehicleNo(a);
  const y = normalizeVehicleNo(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return foldPlateChars(x) === foldPlateChars(y);
};

const formatIndianPlate = (compact: string) => {
  const m = compact.match(new RegExp(`^(${STATE_CODES})([0-9]{1,2})([A-Z]{1,3})([0-9]{3,4})$`));
  if (!m) return compact;
  return `${m[1]}${m[2]}${m[3]}${m[4]}`;
};

const plateFromToken = (raw: string) => {
  const compact = normalizeVehicleNo(raw);
  if (compact.length < 8 || compact.length > 11) return null;
  const repaired = compact.replace(/^([A-Z]{2})([0-9OIL]{1,2})([A-Z]{1,3})([0-9OILSBZG]{3,4})$/, (_all, st, dist, series, num) => {
    const d = String(dist).replace(/O/g, '0').replace(/[IL]/g, '1');
    const n = String(num)
      .replace(/O/g, '0')
      .replace(/[IL]/g, '1')
      .replace(/Z/g, '2')
      .replace(/S/g, '5')
      .replace(/G/g, '6')
      .replace(/B/g, '8');
    return `${st}${d}${series}${n}`;
  });
  if (!new RegExp(`^(${STATE_CODES})[0-9]{1,2}[A-Z]{1,3}[0-9]{3,4}$`).test(repaired)) return null;
  return formatIndianPlate(repaired);
};

/** Plates in reading order; `labeled` are the ones printed beside a Truck / Vehicle label. */
export const extractVehiclePlates = (rawText: string): { labeled: string[]; all: string[] } => {
  // Certificates and phone numbers look like plates once letters and digits run together
  // ("AN ISO 22000", or "ANISO22000" / "AN1SO2200" as OCR reads it). Drop them first.
  // Not after a digit, so a real plate such as TN01SO1234 is kept.
  const text = String(rawText || '')
    .toUpperCase()
    .replace(/(?<![0-9])[I1L|]\s?[S5]\s?[O0]\s*[:\-]?\s*[0-9]{3,5}(?::[0-9]{4})?/g, ' ')
    .replace(/\b(?:CELL|PHONE|PH|MOBILE|MOB|TEL)\b[^\n]*/g, ' ');
  const found: string[] = [];
  const labeled: string[] = [];
  let collectingLabeled = true;
  const add = (value?: string | null) => {
    const token = String(value || '');
    let plate = plateFromToken(token);
    if (!plate) {
      const compact = normalizeVehicleNo(token);
      const embedded = compact.match(new RegExp(`(${STATE_CODES})[0-9OIL]{1,2}[A-Z]{1,3}[0-9OILSBZG]{3,4}`));
      if (embedded) plate = plateFromToken(embedded[0]);
    }
    if (plate && !found.includes(plate)) found.push(plate);
    if (plate && collectingLabeled && !labeled.includes(plate)) labeled.push(plate);
  };

  // Only the text right after a Truck / Vehicle label counts as "the bill's truck"
  // (plain "REG" is not a label: it appears in "Regd. office").
  const LABEL = String.raw`\b(?:TRUCK|LORRY|VEHICLE|VECHILE|VEHICAL|VAHICLE|VECICLE|REGN|REGISTRATION)\b`;
  const labelRe = new RegExp(`${LABEL}\\s*(?:NO|NUMBER|NUM|NO\\.|#)?\\s*[:.\\-]*\\s*([A-Z0-9][A-Z0-9\\s./-]{6,18})`, 'g');
  let hit: RegExpExecArray | null;
  while ((hit = labelRe.exec(text))) add(hit[1]);

  // Label and value on separate lines (column layouts): the value is the next short line.
  const lines = text.split(/\r?\n/);
  const labelOnly = new RegExp(`${LABEL}|வண்டி`);
  for (let i = 0; i < lines.length; i++) {
    const at = lines[i].search(labelOnly);
    if (at < 0) continue;
    add(lines[i].slice(at));
    const next = lines[i + 1] || '';
    if (normalizeVehicleNo(next).length <= 14) add(next);
  }

  collectingLabeled = false;
  const loose = new RegExp(`(${STATE_CODES})\\s*[-./]?\\s*[0-9OIL]{1,2}\\s*[-./]?\\s*[A-Z]{1,3}\\s*[-./]?\\s*[0-9OILSBZG]{3,4}`, 'g');
  let m: RegExpExecArray | null;
  while ((m = loose.exec(text))) add(m[0]);

  const compact = normalizeVehicleNo(text);
  const compactRe = new RegExp(`(${STATE_CODES})[0-9OIL]{1,2}[A-Z]{1,3}[0-9OILSBZG]{3,4}`, 'g');
  while ((m = compactRe.exec(compact))) add(m[0]);

  return { labeled, all: found };
};

export const extractVehicleNumbers = (rawText: string): string[] => extractVehiclePlates(rawText).all;

export const pickVehicleNo = (rawText: string, expectedVehicleNo?: string | null) => {
  const { labeled, all: plates } = extractVehiclePlates(rawText);
  const expected = plateFromToken(expectedVehicleNo || '');
  if (expected) {
    if (plates.some((p) => vehicleNosMatch(p, expected))) return expected;
    const compact = foldPlateChars(normalizeVehicleNo(rawText));
    const expectedFold = foldPlateChars(expected);
    const expectedLooks = [expectedFold, expectedFold.replace(/^T/, '7'), expectedFold.replace(/^TN/, 'IN')];
    if (expectedLooks.some((look) => compact.includes(look))) return expected;
    // A different truck counts only when printed beside a Truck / Vehicle label; stray
    // address or certificate text that looks like a plate must not cause a mismatch.
    return labeled[0] || null;
  }
  return labeled[0] || plates[0] || null;
};

/**
 * OCR often reads I as ] [ ! | or 1, and O as 0, inside names (KRISH] -> KRISHI).
 * Fold those before comparing names.
 */
export const foldOcrName = (value?: string | null) =>
  String(value || '')
    .toUpperCase()
    .replace(/([A-Z])[\][!|¡]/g, '$1I')
    .replace(/[\][!|¡](?=[A-Z])/g, 'I')
    .replace(/(?<=[A-Z])1|1(?=[A-Z]{2})/g, 'I')
    .replace(/(?<=[A-Z])0(?=[A-Z])/g, 'O');

/** A name word of 6+ letters found with at most one wrong letter (one OCR slip). */
const nearlyIncludes = (hay: string, word: string) => {
  if (word.length < 6 || hay.length < word.length) return false;
  for (let i = 0; i + word.length <= hay.length; i++) {
    let miss = 0;
    for (let j = 0; j < word.length && miss <= 1; j++) if (hay[i + j] !== word[j]) miss++;
    if (miss <= 1) return true;
  }
  return false;
};

export const normalizeBillName = (value?: string | null) =>
  foldOcrName(value)
    .replace(NOISE_NAME, ' ')
    .replace(/[^A-Z0-9]+/g, '')
    .trim();

export const expandNameAliases = (value?: string | null): string[] => {
  const raw = String(value || '').trim();
  if (!raw) return [];
  const upper = foldOcrName(raw);
  const compact = normalizeBillName(upper);
  const out = new Set<string>([raw, upper]);
  if (compact === 'KNC' || /(^|[^A-Z0-9])KNC([^A-Z0-9]|$)/.test(upper)) {
    out.add('KNC');
    out.add('KRISHI');
    out.add('KRISHI NUTRITION COMPANY');
    out.add('KRISHI NUTRITION COMPANY PRIVATE LIMITED');
  }
  if (compact.includes('KRISHI')) {
    out.add('KNC');
    out.add('KRISHI');
    out.add('KRISHI NUTRITION COMPANY');
  }
  if (compact.includes('SAKTH')) {
    out.add('SAKTHE');
    out.add('SAKTHI');
    out.add('SAKTHE ANIMAL FEEDS');
    out.add('SAKTHI ANIMAL FEEDS');
  }
  return Array.from(out);
};

const basicNameMatch = (a?: string | null, b?: string | null) => {
  const x = normalizeBillName(a);
  const y = normalizeBillName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length >= 3 && y.includes(x)) return true;
  if (y.length >= 3 && x.includes(y)) return true;
  return false;
};

export const namesLooselyMatch = (a?: string | null, b?: string | null) => {
  const left = expandNameAliases(a);
  const right = expandNameAliases(b);
  for (const x of left) {
    for (const y of right) {
      if (basicNameMatch(x, y)) return true;
    }
  }
  return false;
};

const significantNameWords = (value?: string | null) =>
  foldOcrName(value)
    .replace(NOISE_NAME, ' ')
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

export const nameAppearsOnBill = (selected?: string | null, sources: Array<string | null | undefined> = []) => {
  if (!selected) return false;
  const haystacks = sources.filter(Boolean).map((s) => String(s));
  if (!haystacks.length) return false;
  if (haystacks.some((h) => namesLooselyMatch(h, selected))) return true;
  const hay = normalizeBillName(haystacks.join(' '));
  const needle = normalizeBillName(selected);
  if (needle.length >= 4 && hay.includes(needle)) return true;
  const words = significantNameWords(selected);
  if (words.length && words.every((w) => hay.includes(w))) return true;
  if (words.some((w) => w.length >= 5 && hay.includes(w))) return true;
  return words.some((w) => nearlyIncludes(hay, w));
};

const SKIP_HEADING = /MATERIAL RECEIPT|WEIGHMENT|WEIGH SLIP|GATE ENTRY|AN ISO|ISO |REGD|PLOT NO|SF NO|CELL|PHONE|CONTACT|SERIAL NO|SLIP NO|DEVELOPED BY/;

const extractHeading = (lines: string[]) => {
  for (const line of lines.slice(0, 12)) {
    const cleaned = cleanNameValue(line.replace(/^[.\-*:]+/, ''));
    if (!cleaned || cleaned.length < 4 || cleaned.length > 80) continue;
    if (SKIP_HEADING.test(cleaned)) continue;
    if (/^[0-9.:\s/-]+$/.test(cleaned)) continue;
    if (!/[A-Z]{3,}/.test(cleaned)) continue;
    if (/^(DATE|TIME|GROSS|TARE|NET|PARTY|CUSTOMER|VEHICLE|TRUCK|UNIT)/.test(cleaned)) continue;
    return cleaned;
  }
  return null;
};

const cleanNameValue = (raw?: string | null) => {
  const value = String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+(MATERIAL|ITEM NAME|BILL NO|DATE|TRUCK NO|VEHICLE NO)$/i, '')
    .replace(/[:.\-]+$/g, '')
    .replace(/\s+\d{1,2}$/g, '')
    .trim();
  if (!value) return null;
  if (/^(NO|NIL|NA|XXX|--)$/i.test(value)) return null;
  return value.slice(0, 80);
};

const STOP_LABEL = String.raw`(?=\s+(?:MATERIAL|BILL|GATE|TRUCK|VEHICLE|PARTY|CUSTOMER|SUPPLIER|UNIT|PLANT|GROSS|TARE|NET|DATE|ITEM|CHARGES|RST|SERIAL|SLIP|ACCEPTED|RECEIVED|REJECTED|IN TIME|OUT TIME)\b|$)`;

const labeledValue = (text: string, label: RegExp) => {
  const m = text.match(label);
  return m ? cleanNameValue(m[1]) : null;
};

type FieldKind = 'gross' | 'tare' | 'net' | 'accepted';

const GROSS_LABEL = /(?:GROSS(?:\s*(?:WEIGHT|WT))?|FIRST\s*(?:WEIGHT|WT)|1ST\s*(?:WEIGHT|WT))/i;
const TARE_LABEL = /(?:TARE(?:\s*(?:WEIGHT|WT))?|SECOND\s*(?:WEIGHT|WT)|2ND\s*(?:WEIGHT|WT))/i;
const NET_STRICT = /NETT?\s*(?:WEIGHT|WT|WGT)/i;
const NET_SHORT = /(?:^|\s)NETT?(?:\s|:|-|$)/i;
const ACCEPTED_LABEL = /ACCEPTED\s*(?:QTY|QUANTITY|WEIGHT|WT)/i;
const BILL_QTY_LABEL = /BILL\s*(?:QTY|QUANTITY)/i;
const RECEIVED_QTY_LABEL = /RECEIVED\s*(?:QTY|QUANTITY)/i;

const toNumber = (raw: string) => {
  const n = parseFloat(String(raw).replace(/[, ]/g, ''));
  return Number.isFinite(n) ? n : null;
};

const toMt = (value: number, unitHint?: string | null) => {
  const unit = String(unitHint || '').toUpperCase();
  if (/\b(MT|TONNES?|TONS?)\b/.test(unit) && value < 150) return Math.round(value * 1000) / 1000;
  if (/\b(KG|KGS|KILO|KILOGRAMS?)\b/.test(unit)) return Math.round(value) / 1000;
  if (value >= 150) return Math.round(value) / 1000;
  return Math.round(value * 1000) / 1000;
};

const plausibleMt = (mt: number | null): mt is number => mt != null && mt >= 5 && mt <= 55;

const looksLikeDateOrTime = (token: string, around: string) => {
  if (/^\d{1,2}[-/]\d{1,2}([-/]\d{2,4})?$/.test(token)) return true;
  if (/20\d{2}/.test(token)) return true;
  if (/^\d{1,2}:\d{2}/.test(around)) return true;
  return false;
};

const nearbyUnit = (text: string) => {
  const m = String(text).match(/\b(KGS?|KILOGRAMS?|MT|TONNES?|TONS?)\b/i);
  return m ? m[1] : null;
};

const numbersFrom = (text: string) => {
  const out: Array<{ value: number }> = [];
  const re = /[0-9]{1,6}(?:[.,][0-9]{1,3})?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (looksLikeDateOrTime(m[0], text.slice(Math.max(0, m.index - 6), m.index + m[0].length + 10))) continue;
    const value = toNumber(m[0]);
    if (value == null) continue;
    out.push({ value });
  }
  return out;
};

const recoverOcrDigits = (text: string) =>
  text.replace(/\b([A-Z0-9]{4,6})\b/g, (tok) => {
    // Only repair tokens that are already mostly numeric (e.g. 32S40). Plain words such as
    // BILL or TOTE must never turn into weights.
    if ((tok.match(/[0-9]/g) || []).length < 2) return tok;
    const mapped = tok
      .replace(/[OQD]/g, '0')
      .replace(/[IL]/g, '1')
      .replace(/Z/g, '2')
      .replace(/S/g, '5')
      .replace(/G/g, '6')
      .replace(/T/g, '7')
      .replace(/[BE]/g, '8');
    if (!/^[0-9]+$/.test(mapped)) return tok;
    const n = parseInt(mapped, 10);
    if (n >= 5000 && n <= 49999) return mapped;
    return tok;
  });

const normalizeOcr = (rawText: string) =>
  recoverOcrDigits(
    String(rawText || '')
      .replace(/([A-Za-z])!/g, '$1I')
      .replace(/[|]/g, ' ')
      .replace(/[–—_]/g, '-')
      .replace(/WE[I1L]GHT/gi, 'WEIGHT')
      .replace(/\bWGT\b/gi, 'WT')
      .replace(/\bN\.?\s*W\.?T\.?\b/gi, 'NET WT')
      .replace(/ACCEP[I1L]ED/gi, 'ACCEPTED')
      .replace(/QUANT[I1L]TY/gi, 'QUANTITY')
      .replace(/F[I1]RST/gi, 'FIRST')
      .replace(/SEC[O0]ND/gi, 'SECOND')
      .replace(/GR[O0]SS/gi, 'GROSS')
      .replace(/T[A4]RE/gi, 'TARE')
      .replace(/\[ES\]/gi, 'KGS')
      .replace(/,/g, (ch, offset, str: string) => {
        const prev = str[offset - 1];
        const next = str[offset + 1];
        if (/\d/.test(prev || '') && /\d/.test(next || '')) return '';
        return ' ';
      })
      .replace(/[:=]+/g, ':')
      .replace(/[ \t]+/g, ' ')
      .toUpperCase()
  );

const fieldFits = (kind: FieldKind, mt: number) => {
  if (kind === 'tare') return mt >= 3 && mt <= 16;
  if (kind === 'gross') return mt >= 18 && mt <= 55;
  if (kind === 'net') return mt >= 8 && mt <= 40;
  return plausibleMt(mt);
};

const chooseFromRow = (kind: FieldKind, nums: Array<{ value: number }>, unit: string | null) => {
  if (!nums.length) return null;
  let picked = nums[0];
  if (nums.length >= 3) {
    if (kind === 'gross') picked = nums[0];
    else if (kind === 'tare') picked = nums[1];
    else if (kind === 'net') picked = nums[nums.length - 1];
    else picked = nums[0];
  }
  const mt = toMt(picked.value, unit);
  return plausibleMt(mt) ? mt : null;
};

const qtyImmediatelyAfter = (text: string, label: RegExp, kind: FieldKind) => {
  const re = new RegExp(
    label.source + String.raw`[:\s.\-]*([0-9]{1,6}(?:[.,][0-9]{1,3})?)\s*(KGS?|KILOGRAMS?|MT|TONNES?|TONS?)?`,
    'i'
  );
  const m = String(text || '').match(re);
  if (!m) return null;
  const value = toNumber(m[1]);
  if (value == null) return null;
  const unit = m[2] || (value >= 150 ? 'KG' : 'MT');
  const mt = toMt(value, unit);
  return fieldFits(kind, mt) ? mt : null;
};

const valueAfterLabel = (lines: string[], label: RegExp, kind: FieldKind) => {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(label);
    if (!m || m.index == null) continue;
    const after = line.slice(m.index + m[0].length);
    const unit = nearbyUnit(after) || nearbyUnit(line) || nearbyUnit(lines[i + 1] || '');
    const same = qtyImmediatelyAfter(line, label, kind) || chooseFromRow(kind, numbersFrom(after), unit);
    if (same != null && fieldFits(kind, same)) return same;

    const nextLine = lines[i + 1] || '';
    const nextUnit = nearbyUnit(nextLine) || unit;
    if (GROSS_LABEL.test(nextLine) || TARE_LABEL.test(nextLine) || NET_STRICT.test(nextLine) || ACCEPTED_LABEL.test(nextLine)) {
      continue;
    }
    const fromNext = chooseFromRow(kind, numbersFrom(nextLine), nextUnit);
    if (fromNext != null && fieldFits(kind, fromNext)) return fromNext;
  }
  return null;
};

/** OCR passes are joined with a form feed; positional rules work inside one pass only. */
export const OCR_PASS_SEPARATOR = '\n\f\n';

const NON_WEIGHT_LINE = /PHONE|CELL|MOBILE|CONTACT|PIN|GST|SL\.?\s*NO|SLIP|SERIAL|RST|GATE\s*ENTRY|ORDER|BILL\s*NO|PLOT|SF\s*NO|ISO|VEHICLE|TRUCK|LORRY|TIME/;

/** Weight-looking numbers in reading order: 32.640 (MT) or 32640 (kg), not part of a plate/phone/date. */
const weightTokens = (segment: string) => {
  const out: number[] = [];
  for (const line of segment.split(/\r?\n/)) {
    if (NON_WEIGHT_LINE.test(line) && !/GROSS|TARE|NETT?[:.\s]*(?:WEIGHT|WT)/.test(line)) continue;
    const re = /(?<![\dA-Z.:/-])(\d{1,2}\.\d{3}|\d{4,5})(?![\d.:/A-JL-Z-])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const raw = m[1];
      const mt = raw.includes('.') ? parseFloat(raw) : parseInt(raw, 10) / 1000;
      if (mt >= 3 && mt <= 55) out.push(Math.round(mt * 1000) / 1000);
    }
  }
  return out;
};

/** Gross − Tare = Net, all three printed on the slip. Exact to 10 kg, or no answer. */
const netFromTriangle = (lines: string[], grossKnown: number | null, tareKnown: number | null) => {
  const values = Array.from(new Set(weightTokens(lines.join('\n'))));
  const answers = new Set<number>();
  for (const g of values) {
    if (!fieldFits('gross', g) || (grossKnown != null && Math.abs(g - grossKnown) > 0.011)) continue;
    for (const t of values) {
      if (t === g || !fieldFits('tare', t) || (tareKnown != null && Math.abs(t - tareKnown) > 0.011)) continue;
      for (const n of values) {
        if (n === g || n === t || !fieldFits('net', n)) continue;
        if (Math.abs(g - t - n) <= 0.011) answers.add(n);
      }
    }
  }
  return answers.size === 1 ? Array.from(answers)[0] : null;
};

/**
 * Column layout: values printed top-to-bottom as Gross, Tare, Net above the NETT WEIGHT label.
 * The net is the last weight before that label, and a smaller tare must be printed before it.
 * Every OCR pass that finds one must agree.
 */
const netFromColumn = (text: string, grossKnown: number | null, tareKnown: number | null) => {
  const answers = new Set<number>();
  for (const segment of text.split('\f')) {
    const labelAt = segment.search(/NETT?[:.\s]*(?:WEIGHT|WT)/);
    if (labelAt < 0) continue;
    const before = segment.slice(0, labelAt).split(/\r?\n/).slice(-9).join('\n');
    const lineOfLabel = segment.slice(labelAt).split(/\r?\n/)[0] || '';
    const tokens = weightTokens(`${before}${lineOfLabel.replace(/NETT?[:.\s]*(?:WEIGHT|WT)/, ' ')}`);
    if (tokens.length < 2) continue;
    const net = tokens[tokens.length - 1];
    if (!fieldFits('net', net)) continue;
    if (grossKnown != null && (net >= grossKnown || Math.abs(net - grossKnown) < 0.011)) continue;
    if (tareKnown != null && Math.abs(net - tareKnown) < 0.011) continue;
    const earlier = tokens.slice(0, -1);
    if (!earlier.some((t) => fieldFits('tare', t) && t < net)) continue;
    answers.add(net);
  }
  return answers.size === 1 ? Array.from(answers)[0] : null;
};

const MONTHS: Record<string, string> = {
  JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
  JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
};

export function parseWeighBillText(
  rawText: string,
  expectedVehicleNo?: string | null,
  expectedPartyName?: string | null,
  expectedUnitName?: string | null,
  knownUnitNames?: string[] | null
): WeighBillParse {
  const text = normalizeOcr(rawText);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const gross_mt = valueAfterLabel(lines, GROSS_LABEL, 'gross');
  const tare_mt = valueAfterLabel(lines, TARE_LABEL, 'tare');
  let net_weight_mt =
    qtyImmediatelyAfter(text, NET_STRICT, 'net') ||
    qtyImmediatelyAfter(text, /NETT?\s*WEIGHT/i, 'net') ||
    valueAfterLabel(lines, NET_STRICT, 'net') ||
    valueAfterLabel(lines, /NETT?\s*WEIGHT/i, 'net') ||
    valueAfterLabel(lines, NET_SHORT, 'net');

  if (gross_mt != null && tare_mt != null) {
    const computed = Math.round((gross_mt - tare_mt) * 1000) / 1000;
    if (plausibleMt(computed)) {
      if (net_weight_mt == null) net_weight_mt = computed;
      else if (Math.abs(net_weight_mt - gross_mt) < 0.05 || Math.abs(net_weight_mt - tare_mt) < 0.05) {
        net_weight_mt = computed;
      }
    }
  }

  // Slips that print labels in one column and values in another (e.g. R.G. Sundar):
  // the NETT WEIGHT label has no number beside it. Only accept a value that can be proven.
  if (net_weight_mt == null && /NETT?[:.\s]*(?:WEIGHT|WT)|GROSS|TARE/.test(text)) {
    net_weight_mt = netFromTriangle(lines, gross_mt, tare_mt) ?? netFromColumn(text, gross_mt, tare_mt);
  }

  const accepted_weight_mt =
    qtyImmediatelyAfter(text, ACCEPTED_LABEL, 'accepted') ||
    qtyImmediatelyAfter(text, BILL_QTY_LABEL, 'accepted') ||
    qtyImmediatelyAfter(text, RECEIVED_QTY_LABEL, 'accepted') ||
    valueAfterLabel(lines, ACCEPTED_LABEL, 'accepted') ||
    valueAfterLabel(lines, BILL_QTY_LABEL, 'accepted') ||
    valueAfterLabel(lines, RECEIVED_QTY_LABEL, 'accepted');

  const goods_weight = plausibleMt(net_weight_mt)
    ? net_weight_mt
    : (plausibleMt(accepted_weight_mt) ? accepted_weight_mt : null);
  const weight_source = plausibleMt(net_weight_mt)
    ? 'NET'
    : (plausibleMt(accepted_weight_mt) ? 'ACCEPTED' : null);

  const slipMatch =
    text.match(/GATE\s*ENTRY\s*NO[:\s.-]*([0-9]{4,})/) ||
    text.match(/SLIP\s*NO[:\s.-]*([0-9]{3,})/) ||
    text.match(/SERIAL\s*NO[:\s.-]*([0-9]{3,})/) ||
    text.match(/RST\s*NO[:\s.-]*([0-9]{3,})/) ||
    text.match(/SL\.?\s*NO\.?[:\s.-]*([A-Z]{2,4}[.\s-]{0,2}[0-9]{5,})/) ||
    text.match(/\b(?!NO\.)([A-Z]{2,4}\.\s?[0-9]{6,})\b/) ||
    text.match(/SL\.?\s*NO[:\s.-]*([0-9]{3,})/);

  const vehicle_no = pickVehicleNo(`${rawText}\n${text}`, expectedVehicleNo);

  const heading_name = extractHeading(lines);
  const labeledParty =
    labeledValue(text, new RegExp(String.raw`PARTY\s*NAME[:\s.-]+([A-Z0-9 .&/-]{3,80}?)${STOP_LABEL}`)) ||
    labeledValue(text, new RegExp(String.raw`CUSTOMER\s*NAME[:\s.-]+([A-Z0-9 .&/-]{3,80}?)${STOP_LABEL}`)) ||
    labeledValue(text, new RegExp(String.raw`\bPARTY[:\s.-]+([A-Z0-9 .&/-]{3,80}?)${STOP_LABEL}`));
  const labeledSupplier = labeledValue(
    text,
    new RegExp(String.raw`SUPPLIER\s*NAME[:\s.-]+([A-Z0-9 .&/-]{3,80}?)${STOP_LABEL}`)
  );
  const plantLine = labeledValue(
    text,
    new RegExp(String.raw`PLANT\s*(?:ADD(?:RESS)?|UNIT)?[:\s.-]+([A-Z0-9 ,./()-]{8,120}?)${STOP_LABEL}`)
  );
  const nameSources = [heading_name, labeledParty, labeledSupplier, plantLine, text, rawText];
  const knownUnits = [...(knownUnitNames || [])].filter(Boolean).sort((a, b) => b.length - a.length);
  const matchedKnownUnit =
    (expectedUnitName && nameAppearsOnBill(expectedUnitName, nameSources) ? expectedUnitName : null) ||
    knownUnits.find((unit) => nameAppearsOnBill(unit, nameSources)) ||
    null;
  const party_name =
    (labeledParty && /^KNC$/i.test(labeledParty) ? 'KRISHI NUTRITION COMPANY' : labeledParty) ||
    (expectedPartyName && nameAppearsOnBill(expectedPartyName, nameSources) ? expectedPartyName : null) ||
    heading_name ||
    labeledSupplier;
  const unit_name =
    matchedKnownUnit ||
    (heading_name && labeledParty && !namesLooselyMatch(heading_name, labeledParty) ? heading_name : null) ||
    heading_name;

  const dateMatch =
    text.match(/\bDATE[:\s.-]*([0-3]?\d[-./][0-1]?\d[-./](?:20)?\d{2})/) ||
    text.match(/BILL\s*NO[:\s].*?([0-3]?\d[./][0-1]?\d[./](?:20)?\d{2})/) ||
    text.match(/\b([0-3]?\d[-\s./]{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[-\s./,]{1,2}(?:20)?\d{2})\b/) ||
    text.match(/\b([0-3]?\d[./-][0-1]?\d[./-](?:20)?\d{2})\b/);
  let bill_date: string | null = null;
  if (dateMatch) {
    const parts = String(dateMatch[1])
      .replace(/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*/, (mon) => `-${MONTHS[mon.slice(0, 3)]}-`)
      .split(/[-\s./,]+/)
      .filter(Boolean);
    if (parts.length === 3) {
      const [d, m, yRaw] = parts;
      const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
      bill_date = `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
    }
  }

  return {
    net_weight_mt: plausibleMt(net_weight_mt) ? net_weight_mt : null,
    accepted_weight_mt: plausibleMt(accepted_weight_mt) ? accepted_weight_mt : null,
    goods_weight,
    weight_source,
    slip_no: slipMatch ? String(slipMatch[1]).replace(/\s/g, '') : null,
    vehicle_no,
    heading_name,
    party_name,
    unit_name,
    bill_date,
  };
}

/** Edit distance between two short words. */
const editDistance = (a: string, b: string) => {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = keep;
    }
  }
  return prev[b.length];
};

const partyKeyWords = (name: string) => {
  const words = significantNameWords(name);
  if (words.length) return words;
  return foldOcrName(name).replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
};

/**
 * The text read from the box beside the "Party Name" label (faint print, e.g. "Knish" for Krishi).
 * The selected party is accepted only when it is clearly the closest of all known parties:
 * at most 40% of its letters wrong, and no other party as close.
 */
export function partyMatchesFieldReads(
  selectedParty: string | null | undefined,
  fieldReads: string[] | null | undefined,
  knownParties: string[] | null | undefined
): boolean {
  if (!selectedParty) return false;
  const candidates = (fieldReads || [])
    .flatMap((r) => foldOcrName(r).replace(/[^A-Z ]+/g, ' ').split(/\s+/))
    .filter((w) => w.length >= 3);
  if (!candidates.length) return false;
  const distance = (name: string) => {
    let best = Infinity;
    for (const word of partyKeyWords(name)) {
      for (const c of candidates) best = Math.min(best, editDistance(c, word) / Math.max(c.length, word.length));
    }
    return best;
  };
  const selected = distance(selectedParty);
  if (selected > 0.4) return false;
  for (const other of knownParties || []) {
    if (!other || namesLooselyMatch(other, selectedParty)) continue;
    if (distance(other) <= selected) return false;
  }
  return true;
}

/** Smallest edit distance from `needle` to any part of `hay` (free start and end in hay). */
const editDistanceWithin = (needle: string, hay: string) => {
  let prev = new Array(hay.length + 1).fill(0);
  for (let i = 1; i <= needle.length; i++) {
    const cur = [i];
    for (let j = 1; j <= hay.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (needle[i - 1] === hay[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return Math.min(...prev);
};

/**
 * Text read from the box beside "Vehicle No." / "Truck No." (faint print, e.g. "IN33AW 17)" for TN33AW7171).
 * The selected truck is accepted only when at most 30% of its plate is wrong and no other
 * truck in the fleet is as close.
 */
export function truckMatchesFieldReads(
  selectedTruck: string | null | undefined,
  fieldReads: string[] | null | undefined,
  knownTrucks: string[] | null | undefined
): boolean {
  const selected = foldPlateChars(normalizeVehicleNo(selectedTruck));
  if (selected.length < 6) return false;
  const reads = (fieldReads || [])
    .flatMap((r) => String(r).split(/\r?\n/))
    .map((line) => foldPlateChars(normalizeVehicleNo(line)))
    .filter((line) => line.length >= 5);
  if (!reads.length) return false;
  const distance = (plate: string) => Math.min(...reads.map((line) => editDistanceWithin(plate, line))) / plate.length;
  const mine = distance(selected);
  if (mine > 0.3) return false;
  for (const other of knownTrucks || []) {
    const plate = foldPlateChars(normalizeVehicleNo(other));
    if (plate.length < 6 || plate === selected) continue;
    if (distance(plate) <= mine) return false;
  }
  return true;
}

export type WeighBillMatchResult = { ok: boolean; title: string; message: string };

/**
 * Truck and party must be on the bill. The unit / "to" is often not printed on weighment
 * slips, so the unit the user selected is accepted.
 */
export function matchWeighBillToTrip(opts: {
  selectedTruck?: string | null;
  selectedParty?: string | null;
  selectedUnit?: string | null;
  billTruck?: string | null;
  billParty?: string | null;
  billUnit?: string | null;
  billHeading?: string | null;
  billOcr?: string | null;
  /** Party already proven from the box beside the Party Name label. */
  partyVerified?: boolean;
  /** Truck already proven from the box beside the Vehicle No / Truck No label. */
  truckVerified?: boolean;
}): WeighBillMatchResult {
  const selectedTruck = normalizeVehicleNo(opts.selectedTruck);
  const billTruck = opts.truckVerified ? selectedTruck : normalizeVehicleNo(opts.billTruck);
  if (!billTruck) {
    return {
      ok: false,
      title: 'Truck Not Found On Bill',
      message: 'Could not read the truck / vehicle number from the uploaded bill. Capture Truck No or Vehicle No clearly and try again.',
    };
  }
  if (!selectedTruck) {
    return {
      ok: false,
      title: 'Select Truck First',
      message: 'Select the truck number first, then upload the weighment bill.',
    };
  }
  if (!vehicleNosMatch(selectedTruck, billTruck)) {
    return {
      ok: false,
      title: 'Truck Number Mismatch',
      message: `Selected truck ${opts.selectedTruck} does not match the bill truck / vehicle no ${opts.billTruck}. Trip entry cannot start.`,
    };
  }

  const selectedParty = opts.selectedParty || '';
  if (!selectedParty || !opts.selectedUnit) {
    return {
      ok: false,
      title: 'Select Party And Unit',
      message: 'Select party and unit first, then upload the weighment bill so names can be checked.',
    };
  }

  const sources = [opts.billParty, opts.billUnit, opts.billHeading, opts.billOcr];
  const partyOk = !!opts.partyVerified || nameAppearsOnBill(selectedParty, sources);
  if (!partyOk) {
    return {
      ok: false,
      title: 'Party Name Mismatch',
      message: `Party on the bill (${opts.billParty || opts.billHeading || 'not found'}) does not match selected party (${selectedParty}). Trip entry cannot start.`,
    };
  }

  return { ok: true, title: '', message: '' };
}
