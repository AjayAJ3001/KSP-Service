/**
 * Weighment bill parser checks on OCR-style text (made-up numbers, real layouts).
 * Run: npm run test:weighbill
 */
import {
  OCR_PASS_SEPARATOR,
  matchWeighBillToTrip,
  nameAppearsOnBill,
  parseWeighBillText,
  partyMatchesFieldReads,
  pickVehicleNo,
  truckMatchesFieldReads,
} from '../src/utils/parseWeighBill';

let passed = 0;
let failed = 0;
const check = (name: string, actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) {
    passed++;
  } else {
    failed++;
    console.log(`FAIL ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

// 1. Material Receipt Note (Accepted Qty in MT), read after rotation, psm 6 rows.
const receipt = [
  'KRISH! NUTRITION COMPANY PRIVATE LIMITED',
  'Material Receipt Note',
  'Gate Entry No : 1000123456 05.10.2025 05.10.2025',
  'Purchase Order No : 4600000999 30.09.2025 IN TIME OUT TIME',
  'Supplier Name : SAMPLE AGRO PRODUCTS',
  'Material : MAIZE',
  'Bill No : 12/3456 01.10.2025',
  'Bill Qty : 26.410 MT Excess / Shortage(KG)',
  'Received Qty : 26.410 MT 0.000',
  'Accepted Qty : 26.380 MT',
  'Rejected Qty : 0.030 MT',
  'Truck No TN33AB1234',
].join('\n');
const r1 = parseWeighBillText(receipt, 'TN33AB1234', 'KRISHI NUTRITION COMPANY');
check('receipt weight', r1.goods_weight, 26.38);
check('receipt source', r1.weight_source, 'ACCEPTED');
check('receipt truck', r1.vehicle_no, 'TN33AB1234');
check('receipt slip', r1.slip_no, '1000123456');
check('receipt party', r1.party_name, 'KRISHI NUTRITION COMPANY');

// 2. Column slip: labels in boxes, values printed above the NETT WEIGHT label (sparse OCR).
const columnSlip = [
  'R.G. SAMPLE & CO',
  'WEIGHING SLIP',
  'Sl. No.',
  'RGS.25001234',
  'Date',
  '11-Sep-2025',
  'VEHICLE No.',
  'TN52D1234',
  'Gross Weight',
  'Tare Weight',
  '10.220',
  '09:21:40 AM',
  '31.130',
  'NETT: WEIGHT',
].join('\n');
const r2 = parseWeighBillText(columnSlip, 'TN52D1234');
check('column net', r2.goods_weight, 31.13);
check('column source', r2.weight_source, 'NET');
check('column slip', r2.slip_no, 'RGS.25001234');
check('column date', r2.bill_date, '11-09-2025');
check('column truck', r2.vehicle_no, 'TN52D1234');

// 3. Gross − Tare = Net, all three read in comma kg format.
const triangle = ['WEIGHING SLIP', 'Gross Weight', 'Tare Weight', 'NETT WEIGHT', '41,350', '10,220', '31,130'].join('\n');
check('triangle net', parseWeighBillText(triangle).goods_weight, 31.13);

// 4. Gross and tare only, net not read: must not guess.
const noNet = ['WEIGHING SLIP', 'Gross Weight', 'Tare Weight', 'NETT WEIGHT', '43,200', '10,560'].join('\n');
check('no net read -> null', parseWeighBillText(noNet).goods_weight, null);

// 5. Passes that disagree on the column value: no answer.
const conflict = [
  ['Tare Weight', '10.220', '31.130', 'NETT WEIGHT'].join('\n'),
  ['Tare Weight', '10.220', '29.870', 'NETT WEIGHT'].join('\n'),
].join(OCR_PASS_SEPARATOR);
check('conflicting passes -> null', parseWeighBillText(conflict).goods_weight, null);

// 6. Same-line labelled net.
const labelled = ['WEIGHMENT SLIP', 'Gross Weight : 38,420 Kg', 'Tare Weight : 12,070 Kg', 'Net Weight : 26,350 Kg'].join('\n');
check('labelled net', parseWeighBillText(labelled).goods_weight, 26.35);

// 7. App screenshot / non-bill text must give no weight (BILL is a word, not 8111).
const screenshot = [
  'New Trip Entry',
  'Bill Not Readable',
  'Weight could not be read. Capture Net Weight,',
  'Nett Weight, or Accepted Qty and try again.',
  'Upload Another Bill',
  'Close',
  '0 Tons x 300.00',
].join('\n');
check('screenshot -> null', parseWeighBillText(screenshot).goods_weight, null);

// 8. Sideways garbage with random large numbers must not produce a weight.
const garbage = ['1A 0SL°L2 + AD pan@23ay', '25352 18 44120', '(On)38e10US [ SSX] IN 0SLLT'].join('\n');
check('garbage -> null', parseWeighBillText(garbage).goods_weight, null);

// 9. Party names with OCR slips (KRISH] for KRISHI) still match; a different company does not.
const krishiOcr = 'TO KRISH] NUTRITION COMPANY PRIVATE LIMITED';
check('KRISH] matches KRISHI', nameAppearsOnBill('KRISHI NUTRITION COMPANY', [krishiOcr]), true);
check('KR1SHI matches KRISHI', nameAppearsOnBill('KRISHI NUTRITION COMPANY', ['KR1SHI NUTRITION COMPANY']), true);
check('KRISHL (one slip) matches KRISHI', nameAppearsOnBill('KRISHI NUTRITION COMPANY', ['KRISHL NUTRITION CO']), true);
check('other company does not match', nameAppearsOnBill('SUGUNA FOODS', [krishiOcr]), false);
check('bill match ok with KRISH]', matchWeighBillToTrip({
  selectedTruck: 'TN33AB1234', selectedParty: 'KRISHI NUTRITION COMPANY', selectedUnit: 'PERUNDURAI',
  billTruck: 'TN33AB1234', billParty: krishiOcr, billUnit: null, billHeading: krishiOcr,
  billOcr: `${krishiOcr}\nPerundurai,Erode-Dist`,
}).ok, true);

// 10. Faint party box read on its own ("Knish" for Krishi): closest known party wins, or no answer.
const parties = ['KRISHI NUTRITION COMPANY', 'KRISHNA FEEDS', 'SUGUNA FOODS'];
check('Knish -> Krishi', partyMatchesFieldReads('KRISHI NUTRITION COMPANY', ['| Knish ; ;', 'Fonshi'], parties), true);
check('Knish is not Suguna', partyMatchesFieldReads('SUGUNA FOODS', ['Knish'], parties), false);
check('Krishna read is not Krishi', partyMatchesFieldReads('KRISHI NUTRITION COMPANY', ['Krishna'], parties), false);
check('nothing read -> no', partyMatchesFieldReads('KRISHI NUTRITION COMPANY', [], parties), false);
check('garbage read -> no', partyMatchesFieldReads('KRISHI NUTRITION COMPANY', ['~ ] ‘9M MY'], parties), false);

// 11. Unit / "to" not on the bill: the selected unit is accepted; party still required.
const slipNoUnit = { selectedTruck: 'TN52D1234', selectedParty: 'KRISHI NUTRITION COMPANY', selectedUnit: 'NAMAKKAL',
  billTruck: 'TN52D1234', billParty: null, billUnit: null, billHeading: 'R.G. SAMPLE & CO', billOcr: 'WEIGHING SLIP' };
check('unit not on bill, party verified -> ok', matchWeighBillToTrip({ ...slipNoUnit, partyVerified: true }).ok, true);
check('party not found -> mismatch', matchWeighBillToTrip(slipNoUnit).title, 'Party Name Mismatch');
check('truck differs -> mismatch', matchWeighBillToTrip({ ...slipNoUnit, billTruck: 'TN33AB9999', partyVerified: true }).title, 'Truck Number Mismatch');

// 12. Truck number: certificate / address text never becomes a plate; Truck No and Vehicle No both work.
check('ISO 22000 is not a plate', pickVehicleNo('AN ISO 22000 GMP & HACCP\nAN 1SO 22000', 'TN33AW7171'), null);
check('stray address plate is not a mismatch', pickVehicleNo('PERUNDLIRAI- 638 052', 'TN33AW7171'), null);
check('ANISO22000 (no spaces) is not a plate', pickVehicleNo('R.G.SUNDAR & CO\nANISO22000 GMP & HACCP\nVEHICLE No.', 'TN33AW7171'), null);
check('AN1SO2200 is not a plate', pickVehicleNo('AN1SO2200 GMP & HACCP Certified Company\nVEHICLE No.\nMATERIAL MAIZE', 'TN33AW7171'), null);
check('Regd office is not a truck label', pickVehicleNo('Regd.office :Plot No. KK8 TN 2024 AB 1234', 'TN33AW7171'), null);
check('real plate with 1SO kept', pickVehicleNo('Truck No TN01SO1234', 'TN33AW7171'), 'TN01SO1234');
check('value on the line under the label', pickVehicleNo('VEHICLE No.\nTN28BK1122\nMaterial MAIZE', 'TN33AW7171'), 'TN28BK1122');
check('Truck No read', pickVehicleNo('Truck No TN33AL4720', 'TN33AL4720'), 'TN33AL4720');
check('Vehicle No read', pickVehicleNo('VEHICLE No. TN52D3441', 'TN52D3441'), 'TN52D3441');
check('VECHILE No read', pickVehicleNo('VECHILE NO : TN 33 AW 7171', 'TN33AW7171'), 'TN33AW7171');
check('labelled other truck is a mismatch', pickVehicleNo('Truck No TN28BK1122', 'TN33AW7171'), 'TN28BK1122');

// 13. Faint plate read from the Vehicle No box: closest fleet truck only.
const fleet = ['TN52D3441', 'TN33AW7171', 'TN33AL4720'];
check('TNS2D 3441 -> TN52D3441', truckMatchesFieldReads('TN52D3441', ['| TNS2D 3441 | ‘Supper Name'], fleet), true);
check('look-alike fleet truck -> no', truckMatchesFieldReads('TN33AW7171', ['TN33AW717'], [...fleet, 'TN33AW7172']), false);
check('wrong truck read -> no', truckMatchesFieldReads('TN33AW7171', ['| TNS2D 3441 |'], fleet), false);
check('nothing usable -> no', truckMatchesFieldReads('TN33AW7171', ['| |', 'Ty'], fleet), false);

console.log(`weigh bill parser: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
