import crypto from 'crypto';
import {
  OCR_PASS_SEPARATOR,
  nameAppearsOnBill,
  parseWeighBillText,
  partyMatchesFieldReads,
  truckMatchesFieldReads,
  vehicleNosMatch,
} from './parseWeighBill';

export type WeighBillOcrResult = {
  /** All OCR passes, joined with OCR_PASS_SEPARATOR. */
  text: string;
  /** Text read from the box beside a "Party Name" / "Customer" label, one entry per read. */
  partyReads: string[];
  /** Text read from the box beside a "Vehicle No" / "Truck No" label, one entry per read. */
  truckReads: string[];
};

const ocrCache = new Map<string, WeighBillOcrResult>();
const OCR_CACHE_LIMIT = 40;

/** Long side the photo is scaled to before OCR. Small print stays readable, speed stays steady. */
const OCR_LONG_SIDE = 3000;
/** Orientations tried in order. Bills are often photographed sideways. */
const ROTATIONS = [0, 90, 270, 180];
/** No new OCR pass starts after this; keeps the request well inside proxy and app timeouts. */
const OCR_TIME_BUDGET_MS = Number(process.env.WEIGH_BILL_OCR_BUDGET_MS) || 40000;

export function decodeBillImage(dataUri: string): Buffer {
  const raw = String(dataUri || '').trim();
  if (!raw) throw new Error('Weighment bill image is required.');
  const base64 = raw.includes(',') ? raw.split(',').pop() || '' : raw;
  const buffer = Buffer.from(base64.replace(/\s/g, ''), 'base64');
  if (buffer.length < 80) throw new Error('Weighment bill image is invalid.');
  return buffer;
}

export function hashBillImage(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

let workerPromise: Promise<any> | null = null;
let workerQueue: Promise<void> = Promise.resolve();

const getWorker = async () => {
  if (!workerPromise) {
    workerPromise = (async () => {
      let createWorker: any;
      try {
        ({ createWorker } = require('tesseract.js'));
      } catch {
        console.warn('tesseract.js is not installed — weigh bill OCR skipped.');
        return null;
      }
      return createWorker('eng', 1, { logger: () => {} });
    })();
  }
  return workerPromise;
};

export const warmupWeighBillOcr = () => {
  void getWorker().catch(() => {});
};

const rememberOcr = (hash: string, result: WeighBillOcrResult) => {
  if (!result.text) return;
  if (ocrCache.size >= OCR_CACHE_LIMIT) {
    const first = ocrCache.keys().next().value;
    if (first) ocrCache.delete(first);
  }
  ocrCache.set(hash, result);
};

const loadJimp = () => {
  try {
    return require('jimp').Jimp as any;
  } catch {
    console.warn('jimp is not installed — weigh bill photos are read without rotation or cleanup.');
    return null;
  }
};

/**
 * Local-mean (Bradley) threshold on the green channel. Green removes the green form ink and
 * watermarks; the local mean keeps faint dot-matrix print and survives uneven lighting.
 */
const adaptiveThreshold = (img: any, windowFrac: number, sensitivity: number) => {
  const { width: w, height: h, data: d } = img.bitmap;
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; p < w * h; i += 4, p++) gray[p] = d[i + 1];
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 1; y <= h; y++) {
    let row = 0;
    for (let x = 1; x <= w; x++) {
      row += gray[(y - 1) * w + x - 1];
      integral[y * stride + x] = integral[(y - 1) * stride + x] + row;
    }
  }
  const half = Math.max(8, Math.round(w * windowFrac)) >> 1;
  for (let y = 0; y < h; y++) {
    const y1 = Math.max(0, y - half);
    const y2 = Math.min(h, y + half + 1);
    for (let x = 0; x < w; x++) {
      const x1 = Math.max(0, x - half);
      const x2 = Math.min(w, x + half + 1);
      const sum = integral[y2 * stride + x2] - integral[y1 * stride + x2] - integral[y2 * stride + x1] + integral[y1 * stride + x1];
      const v = gray[y * w + x] * (x2 - x1) * (y2 - y1) < sum * (1 - sensitivity) ? 0 : 255;
      const i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }
  return img;
};

const greyNormalized = (img: any) => {
  const d = img.bitmap.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i + 1];
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  img.normalize();
  return img;
};

type Variant = { psm: string; prep: (img: any) => any };

/** First variant decides the orientation; the rest are extra reads on the chosen orientation. */
const VARIANTS: Variant[] = [
  { psm: '6', prep: (img) => adaptiveThreshold(img, 1 / 24, 0.08) },
  { psm: '11', prep: (img) => adaptiveThreshold(img, 1 / 16, 0.12) },
  { psm: '4', prep: greyNormalized },
  { psm: '11', prep: (img) => adaptiveThreshold(img, 1 / 24, 0.08) },
  { psm: '6', prep: greyNormalized },
];

const KEYWORDS = /GROSS|TARE|NETT?|WEIGHT|QTY|QUANTITY|ACCEPTED|RECEIVED|TRUCK|VEHICLE|DATE|BILL|SLIP|MATERIAL|PARTY|SUPPLIER/gi;

export type WeighBillExpect = {
  vehicleNo?: string | null;
  partyName?: string | null;
  /** Every truck in the fleet; a faint plate is accepted only if it is closest to the selected one. */
  knownTrucks?: string[];
  /** Every party; a faint party name is accepted only if it is closest to the selected one. */
  knownParties?: string[];
};
type Expect = WeighBillExpect;
type Fields = { truckReads: string[]; partyReads: string[] };
type Read = { weight: boolean; truck: boolean; party: boolean; core: boolean; complete: boolean; score: number };

const judge = (text: string, expect: Expect, fields: Fields = { truckReads: [], partyReads: [] }): Read => {
  const parsed = parseWeighBillText(text, expect.vehicleNo || null);
  const weight = !!parsed.goods_weight;
  const truck =
    (!!parsed.vehicle_no && (!expect.vehicleNo || vehicleNosMatch(parsed.vehicle_no, expect.vehicleNo))) ||
    (!!expect.vehicleNo && truckMatchesFieldReads(expect.vehicleNo, fields.truckReads, expect.knownTrucks));
  const party =
    !expect.partyName ||
    nameAppearsOnBill(expect.partyName, [text]) ||
    partyMatchesFieldReads(expect.partyName, fields.partyReads, expect.knownParties);
  const keywords = (text.match(KEYWORDS) || []).length;
  // Weight, truck and party decide the trip. Slip no is a bonus (duplicates are also caught by the photo hash).
  const core = weight && truck && party;
  const complete = core && !!parsed.slip_no;
  return { weight, truck, party, core, complete, score: keywords + (weight ? 20 : 0) + (truck ? 10 : 0) };
};

type Word = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } };
type Pass = { text: string; words: Word[] };

const recognize = async (worker: any, image: Buffer, psm: string): Promise<Pass> => {
  await worker.setParameters({ tessedit_pageseg_mode: psm });
  const data = (await worker.recognize(image, {}, { text: true, blocks: true })).data || {};
  return { text: String(data.text || ''), words: Array.isArray(data.words) ? data.words : [] };
};

const emptyResult = (text = ''): WeighBillOcrResult => ({ text, partyReads: [], truckReads: [] });

/** Plain read, used when the photo cannot be decoded for cleanup. */
const ocrPlain = async (worker: any, buffer: Buffer, expect: Expect): Promise<WeighBillOcrResult> => {
  const first = (await recognize(worker, buffer, '6')).text;
  if (judge(first, expect).weight) return emptyResult(first);
  const second = (await recognize(worker, buffer, '4')).text;
  return emptyResult([first, second].join(OCR_PASS_SEPARATOR).trim());
};

const PARTY_LABEL = /^(PARTY|CUSTOMER|CONSIGNEE)/i;
const VEHICLE_LABEL = /^(VEHICLE|VECHILE|VEHICAL|VAHICLE|VEH|TRUCK|LORRY)/i;

/** Crops that read just the value printed to the right of a label (for faint dot-matrix values). */
const FIELD_VARIANTS: Variant[] = [
  { psm: '7', prep: greyNormalized },
  { psm: '6', prep: greyNormalized },
  {
    psm: '6',
    prep: (img) => {
      greyNormalized(img);
      const d = img.bitmap.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = d[i] < 130 ? 0 : 255;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      return img;
    },
  },
  { psm: '6', prep: (img) => adaptiveThreshold(img, 1 / 6, 0.1) },
];

/**
 * Reads the box to the right of a label. Label positions come from the page pass;
 * the box is cut from the sharpest copy of the photo (`source`, `scale` times the page image).
 */
const readFieldBeside = async (
  worker: any,
  source: any,
  scale: number,
  words: Word[],
  label: RegExp,
  outOfTime: () => boolean
) => {
  const W = source.bitmap.width;
  const H = source.bitmap.height;
  const found: Word[] = [];
  for (const w of words) {
    if (!label.test(String(w.text || '').trim())) continue;
    const cy = (w.bbox.y0 + w.bbox.y1) / 2;
    if (found.some((f) => Math.abs((f.bbox.y0 + f.bbox.y1) / 2 - cy) < (f.bbox.y1 - f.bbox.y0))) continue;
    found.push(w);
    if (found.length >= 2) break;
  }
  const reads: string[] = [];
  for (const lab of found) {
    const h = Math.max(12, lab.bbox.y1 - lab.bbox.y0);
    const cy = (lab.bbox.y0 + lab.bbox.y1) / 2;
    const nameWord = words.find(
      (w) =>
        w !== lab &&
        /^(NAME|NO\.?,?|NUMBER)/i.test(String(w.text || '').trim()) &&
        Math.abs((w.bbox.y0 + w.bbox.y1) / 2 - cy) < h &&
        w.bbox.x0 >= lab.bbox.x1 &&
        w.bbox.x0 - lab.bbox.x1 < h * 3
    );
    const x = Math.round(((nameWord ? nameWord.bbox.x1 : lab.bbox.x1) + h * 0.5) * scale);
    const y = Math.max(0, Math.round((cy - h * 1.3) * scale));
    const cw = W - x;
    const ch = Math.min(H, Math.round((cy + h * 1.3) * scale)) - y;
    if (cw < h * 2 * scale || ch < 8) continue;
    // Enlarge so the faint print is about 3x its photo size; tesseract reads big, clean glyphs best.
    const zoom = Math.min(4, Math.max(1, 500 / ch));
    for (const variant of FIELD_VARIANTS) {
      if (outOfTime()) return reads;
      const crop = source.clone().crop({ x, y, w: cw, h: ch });
      if (zoom > 1) crop.scale(zoom);
      const text = (await recognize(worker, (await variant.prep(crop).getBuffer('image/png')) as Buffer, variant.psm)).text;
      const clean = text.replace(/[ \t]+/g, ' ').trim();
      if (clean) reads.push(clean);
    }
  }
  return reads;
};

const ocrCleaned = async (worker: any, Jimp: any, buffer: Buffer, expect: Expect): Promise<WeighBillOcrResult> => {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > OCR_TIME_BUDGET_MS;
  const full = await Jimp.read(buffer);
  const long = Math.max(full.bitmap.width, full.bitmap.height);
  const base = full.clone();
  if (long !== OCR_LONG_SIDE) base.scale(OCR_LONG_SIDE / long);

  const rotated = (img: any, rotation: number) => {
    const out = img.clone();
    if (rotation) out.rotate(rotation);
    return out;
  };
  const passImage = async (rotation: number, variant: Variant) =>
    (await variant.prep(rotated(base, rotation)).getBuffer('image/png')) as Buffer;

  // 1. Find the upright orientation: the first one whose weight can be read wins.
  let best = { rotation: 0, pass: { text: '', words: [] } as Pass, read: { score: -1 } as Read };
  for (const rotation of ROTATIONS) {
    const pass = await recognize(worker, await passImage(rotation, VARIANTS[0]), VARIANTS[0].psm);
    const read = judge(pass.text, expect);
    if (read.weight || read.score > best.read.score) best = { rotation, pass, read };
    if (read.complete) return emptyResult(pass.text);
    if (read.weight || outOfTime()) break;
  }

  // Boxes are cut from the full-size photo when it is sharper than the page image.
  const sharper = long > OCR_LONG_SIDE;
  const fieldSource = rotated(sharper ? full : base, best.rotation);
  const fieldScale = sharper ? long / OCR_LONG_SIDE : 1;

  const passes = [best.pass];
  const fields: Fields = { truckReads: [], partyReads: [] };
  const merged = () => passes.map((p) => p.text).join(OCR_PASS_SEPARATOR);
  let read = best.read;

  // 2. Truck or party missing: read just the box beside its label (fast, and reads faint print best).
  const readFields = async () => {
    const words = passes[passes.length - 1].words;
    if (!read.truck && expect.vehicleNo) {
      fields.truckReads.push(...(await readFieldBeside(worker, fieldSource, fieldScale, words, VEHICLE_LABEL, outOfTime)));
    }
    if (!read.party && expect.partyName) {
      fields.partyReads.push(...(await readFieldBeside(worker, fieldSource, fieldScale, words, PARTY_LABEL, outOfTime)));
    }
    read = judge(merged(), expect, fields);
  };
  if (read.weight) await readFields();

  // 3. Extra full-page reads with other cleanups until weight, truck and party are confirmed.
  for (const variant of VARIANTS.slice(1)) {
    if (read.core || outOfTime()) break;
    passes.push(await recognize(worker, await passImage(best.rotation, variant), variant.psm));
    read = judge(merged(), expect, fields);
    if (!read.core) await readFields();
  }
  return { text: merged().trim(), ...fields };
};

export async function ocrWeighBill(buffer: Buffer, expect: WeighBillExpect = {}): Promise<WeighBillOcrResult> {
  const hash = hashBillImage(buffer);
  const cached = ocrCache.get(hash);
  if (cached) return cached;

  let unlock = () => {};
  const previous = workerQueue;
  workerQueue = new Promise<void>((resolve) => {
    unlock = resolve;
  });
  await previous;
  try {
    const worker = await getWorker();
    if (!worker) return emptyResult();
    const Jimp = loadJimp();
    let result: WeighBillOcrResult = emptyResult();
    if (Jimp) {
      try {
        result = await ocrCleaned(worker, Jimp, buffer, expect);
      } catch (err) {
        console.warn('Weigh bill cleanup failed, reading the photo as is:', (err as Error)?.message);
      }
    }
    if (!result.text) result = await ocrPlain(worker, buffer, expect);
    rememberOcr(hash, result);
    return result;
  } finally {
    unlock();
  }
}
