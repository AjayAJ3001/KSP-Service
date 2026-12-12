import crypto from 'crypto';
import { OCR_PASS_SEPARATOR, parseWeighBillText, vehicleNosMatch } from './parseWeighBill';

const ocrCache = new Map<string, string>();
const OCR_CACHE_LIMIT = 40;

/** Long side the photo is scaled to before OCR. Small print stays readable, speed stays steady. */
const OCR_LONG_SIDE = 3000;
/** Orientations tried in order. Bills are often photographed sideways. */
const ROTATIONS = [0, 90, 270, 180];
/** No new OCR pass starts after this; keeps the request well inside proxy and app timeouts. */
const OCR_TIME_BUDGET_MS = 40000;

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

const rememberOcr = (hash: string, text: string) => {
  if (!text) return;
  if (ocrCache.size >= OCR_CACHE_LIMIT) {
    const first = ocrCache.keys().next().value;
    if (first) ocrCache.delete(first);
  }
  ocrCache.set(hash, text);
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

type Read = { weight: boolean; truck: boolean; complete: boolean; score: number };

const judge = (text: string, expectedVehicleNo?: string | null): Read => {
  const parsed = parseWeighBillText(text, expectedVehicleNo || null);
  const weight = !!parsed.goods_weight;
  const truck = !!parsed.vehicle_no && (!expectedVehicleNo || vehicleNosMatch(parsed.vehicle_no, expectedVehicleNo));
  const keywords = (text.match(KEYWORDS) || []).length;
  // Date is not required: a fallback date must not decide when reading stops.
  const complete = weight && truck && !!parsed.slip_no;
  return { weight, truck, complete, score: keywords + (weight ? 20 : 0) + (truck ? 10 : 0) };
};

const recognize = async (worker: any, image: Buffer, psm: string) => {
  await worker.setParameters({ tessedit_pageseg_mode: psm });
  return String((await worker.recognize(image)).data?.text || '');
};

/** Plain read, used when the photo cannot be decoded for cleanup. */
const ocrPlain = async (worker: any, buffer: Buffer, expectedVehicleNo?: string | null) => {
  const first = await recognize(worker, buffer, '6');
  if (judge(first, expectedVehicleNo).weight) return first;
  const second = await recognize(worker, buffer, '4');
  return [first, second].join(OCR_PASS_SEPARATOR).trim();
};

const ocrCleaned = async (worker: any, Jimp: any, buffer: Buffer, expectedVehicleNo?: string | null) => {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > OCR_TIME_BUDGET_MS;
  const base = await Jimp.read(buffer);
  const long = Math.max(base.bitmap.width, base.bitmap.height);
  if (long !== OCR_LONG_SIDE) base.scale(OCR_LONG_SIDE / long);

  const passImage = async (rotation: number, variant: Variant) => {
    const img = base.clone();
    if (rotation) img.rotate(rotation);
    return (await variant.prep(img).getBuffer('image/png')) as Buffer;
  };

  // 1. Find the upright orientation: the first one whose weight can be read wins.
  let best = { rotation: 0, text: '', read: { weight: false, truck: false, complete: false, score: -1 } as Read };
  for (const rotation of ROTATIONS) {
    const text = await recognize(worker, await passImage(rotation, VARIANTS[0]), VARIANTS[0].psm);
    const read = judge(text, expectedVehicleNo);
    if (read.weight || read.score > best.read.score) best = { rotation, text, read };
    if (read.complete) return text;
    if (read.weight || outOfTime()) break;
  }

  // 2. Extra reads of the upright photo with other cleanups, merged, until weight, truck and slip no are found.
  const texts = [best.text];
  for (const variant of VARIANTS.slice(1)) {
    if (outOfTime()) break;
    texts.push(await recognize(worker, await passImage(best.rotation, variant), variant.psm));
    const merged = texts.join(OCR_PASS_SEPARATOR);
    const read = judge(merged, expectedVehicleNo);
    if (read.complete) break;
  }
  return texts.join(OCR_PASS_SEPARATOR).trim();
};

export async function ocrWeighBill(buffer: Buffer, expectedVehicleNo?: string | null): Promise<string> {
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
    if (!worker) return '';
    const Jimp = loadJimp();
    let text = '';
    if (Jimp) {
      try {
        text = await ocrCleaned(worker, Jimp, buffer, expectedVehicleNo);
      } catch (err) {
        console.warn('Weigh bill cleanup failed, reading the photo as is:', (err as Error)?.message);
        text = '';
      }
    }
    if (!text) text = await ocrPlain(worker, buffer, expectedVehicleNo);
    rememberOcr(hash, text);
    return text;
  } finally {
    unlock();
  }
}
