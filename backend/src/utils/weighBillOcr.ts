import crypto from 'crypto';
import os from 'os';
import {
  OCR_PASS_SEPARATOR,
  nameAppearsOnBill,
  normalizeVehicleNo,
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
const OCR_LONG_SIDE = Number(process.env.WEIGH_BILL_OCR_LONG_SIDE) || 2400;
/** Orientations tried together first (bills are often photographed sideways); 180 only if none reads. */
const FIRST_ROTATIONS = [0, 90, 270];
/** No new OCR pass starts after this; keeps the request well inside proxy and app timeouts. */
const OCR_TIME_BUDGET_MS = Number(process.env.WEIGH_BILL_OCR_BUDGET_MS) || 40000;
/** OCR workers reading in parallel (one CPU core each). */
const OCR_WORKERS = Math.max(1, Number(process.env.WEIGH_BILL_OCR_WORKERS) || Math.min(4, os.cpus().length - 1));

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

// A small pool of tesseract workers: one bill's reads (orientations, label boxes) run in parallel.
let poolPromise: Promise<any[]> | null = null;
const idleWorkers: any[] = [];
const waitingForWorker: Array<(w: any) => void> = [];

const ensurePool = () => {
  if (!poolPromise) {
    poolPromise = (async () => {
      let createWorker: any;
      try {
        ({ createWorker } = require('tesseract.js'));
      } catch {
        console.warn('tesseract.js is not installed — weigh bill OCR skipped.');
        return [];
      }
      const workers = await Promise.all(
        Array.from({ length: OCR_WORKERS }, () => createWorker('eng', 1, { logger: () => {} }))
      );
      idleWorkers.push(...workers);
      return workers;
    })();
    poolPromise.catch(() => {
      poolPromise = null;
    });
  }
  return poolPromise;
};

const withWorker = async <T>(job: (worker: any) => Promise<T>): Promise<T> => {
  await ensurePool();
  const worker = idleWorkers.pop() ?? (await new Promise<any>((resolve) => waitingForWorker.push(resolve)));
  try {
    return await job(worker);
  } finally {
    const next = waitingForWorker.shift();
    if (next) next(worker);
    else idleWorkers.push(worker);
  }
};

/** Start the OCR workers when the server starts, so the first bill does not wait for them. */
export const warmupWeighBillOcr = () => {
  void ensurePool().catch(() => {});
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

/** Fast read: plain grey, block mode. Reads most bills in 1-2 s and rejects a wrong orientation in under 1 s. */
const FAST: Variant = { psm: '4', prep: greyNormalized };
/** Strong read: local-mean threshold, for faint or uneven print (slower on busy backgrounds). */
const STRONG: Variant = { psm: '6', prep: (img) => adaptiveThreshold(img, 1 / 24, 0.08) };
/** Extra reads, all at once, only when no weight has been read yet. */
const EXTRA_VARIANTS: Variant[] = [
  { psm: '11', prep: (img) => adaptiveThreshold(img, 1 / 16, 0.12) },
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

const recognize = (image: Buffer, psm: string): Promise<Pass> =>
  withWorker(async (worker) => {
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const data = (await worker.recognize(image, {}, { text: true, blocks: true })).data || {};
    return { text: String(data.text || ''), words: Array.isArray(data.words) ? data.words : [] };
  });

const emptyResult = (text = ''): WeighBillOcrResult => ({ text, partyReads: [], truckReads: [] });

/** Plain read, used when the photo cannot be decoded for cleanup. */
const ocrPlain = async (buffer: Buffer, expect: Expect): Promise<WeighBillOcrResult> => {
  const first = (await recognize(buffer, '6')).text;
  if (judge(first, expect).weight) return emptyResult(first);
  const second = (await recognize(buffer, '4')).text;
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
 * Reads the box to the right of a label. Label positions come from the page passes;
 * the box is cut from the sharpest copy of the photo (`source`, `scale` times the page image).
 * All crops of all found labels are read in parallel.
 */
const readFieldBeside = async (source: any, scale: number, words: Word[], label: RegExp) => {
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
  const jobs: Array<Promise<string>> = [];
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
      const crop = source.clone().crop({ x, y, w: cw, h: ch });
      if (zoom > 1) crop.scale(zoom);
      const png = (await variant.prep(crop).getBuffer('image/png')) as Buffer;
      jobs.push(recognize(png, variant.psm).then((p) => p.text.replace(/[ \t]+/g, ' ').trim()));
    }
  }
  return (await Promise.all(jobs)).filter(Boolean);
};

const ocrCleaned = async (Jimp: any, buffer: Buffer, expect: Expect): Promise<WeighBillOcrResult> => {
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
  const readAt = async (rotation: number, variant: Variant) => {
    const image = await passImage(rotation, variant);
    return recognize(image, variant.psm);
  };

  type Try = { rotation: number; pass: Pass; read: Read };
  const tryAt = async (rotation: number, variant: Variant): Promise<Try> => {
    const pass = await readAt(rotation, variant);
    return { rotation, pass, read: judge(pass.text, expect) };
  };
  const pick = (tries: Try[]) =>
    tries.find((t) => t.read.weight) || tries.reduce((a, b) => (b.read.score > a.read.score ? b : a));

  // 1. Fast read of upright, 90 and 270 at the same time. The first (in that order) whose
  //    weight reads is the upright photo; a wrong orientation comes back almost empty.
  let tries = await Promise.all(FIRST_ROTATIONS.map((r) => tryAt(r, FAST)));
  let best = pick(tries);
  const passes: Pass[] = [best.pass];
  if (!best.read.weight && !outOfTime()) {
    // Faint print: strong cleanup on the two most likely orientations, together.
    const likely = [...tries].sort((a, b) => b.read.score - a.read.score).slice(0, 2);
    const strong = await Promise.all(likely.map((t) => tryAt(t.rotation, STRONG)));
    tries = [...tries, ...strong];
    if (!strong.some((t) => t.read.weight) && !outOfTime()) {
      tries = [...tries, ...(await Promise.all([tryAt(180, FAST), tryAt(180, STRONG)]))];
    }
    best = pick(tries);
    passes.splice(0, passes.length, ...tries.filter((t) => t.rotation === best.rotation).map((t) => t.pass));
  }
  if (best.read.complete) return emptyResult(best.pass.text);

  // Boxes are cut from the full-size photo when it is sharper than the page image.
  const sharper = long > OCR_LONG_SIDE;
  const fieldSource = rotated(sharper ? full : base, best.rotation);
  const fieldScale = sharper ? long / OCR_LONG_SIDE : 1;

  const fields: Fields = { truckReads: [], partyReads: [] };
  const merged = () => passes.map((p) => p.text).join(OCR_PASS_SEPARATOR);
  let read = judge(passes.map((p) => p.text).join(OCR_PASS_SEPARATOR), expect);

  // 2. Truck or party missing: read just the boxes beside their labels (fast, and reads faint print best).
  const readFields = async () => {
    const words = passes.flatMap((p) => p.words);
    const [truckReads, partyReads] = await Promise.all([
      !read.truck && expect.vehicleNo && !fields.truckReads.length
        ? readFieldBeside(fieldSource, fieldScale, words, VEHICLE_LABEL)
        : Promise.resolve([] as string[]),
      !read.party && expect.partyName && !fields.partyReads.length
        ? readFieldBeside(fieldSource, fieldScale, words, PARTY_LABEL)
        : Promise.resolve([] as string[]),
    ]);
    fields.truckReads.push(...truckReads);
    fields.partyReads.push(...partyReads);
    read = judge(merged(), expect, fields);
  };
  if (read.weight) await readFields();

  // 3. No weight yet: the other cleanups all at once, then the label boxes.
  //    A plate or party that is still unreadable is left to the manager's selection, so no
  //    more full-page reads are spent on it.
  if (!read.weight && !outOfTime()) {
    passes.push(...(await Promise.all(EXTRA_VARIANTS.map((variant) => readAt(best.rotation, variant)))));
    read = judge(merged(), expect, fields);
    if (read.weight && !read.core && !outOfTime()) await readFields();
  }
  return { text: merged().trim(), ...fields };
};

export async function ocrWeighBill(buffer: Buffer, expect: WeighBillExpect = {}): Promise<WeighBillOcrResult> {
  // Which label boxes are read depends on the selected truck / party, so they are part of the key.
  const hash = `${hashBillImage(buffer)}|${normalizeVehicleNo(expect.vehicleNo)}|${String(expect.partyName || '').toUpperCase()}`;
  const cached = ocrCache.get(hash);
  if (cached) return cached;

  const workers = await ensurePool();
  if (!workers.length) return emptyResult();
  const Jimp = loadJimp();
  let result: WeighBillOcrResult = emptyResult();
  if (Jimp) {
    try {
      result = await ocrCleaned(Jimp, buffer, expect);
    } catch (err) {
      console.warn('Weigh bill cleanup failed, reading the photo as is:', (err as Error)?.message);
    }
  }
  if (!result.text) result = await ocrPlain(buffer, expect);
  rememberOcr(hash, result);
  return result;
}
