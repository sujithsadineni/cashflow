import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlace, zipPoint } from './parse-place.js';

// Description shapes from real statements, merchants made up (D446).
const at = (d) => { const p = parsePlace(d); return p ? `${p.city}, ${p.state}` : null; };

test('the town and state at the end of a description, however it is glued', () => {
  assert.equal(at('LEAFY GREENS 1652 NORCROSS GA'), 'Norcross, GA');
  assert.equal(at('MEGAMART #5416 GARLAND TXUSA'), 'Garland, TX');
  assert.equal(at('PLAZA SHOP 00027854 HOLLY SPRINGSNCUSA'), 'Holly Springs, NC');
  assert.equal(at('OUTLET US 7622   GRAND PRAIRIETX'), 'Grand Prairie, TX');
  assert.equal(at('CHICKEN SHACK #1338 FORESTFOREST HILL TX'), 'Forest Hill, TX', 'a word glued to the town');
  assert.equal(at('CIDER BAR FORT WORTH Fort Worth TX'), 'Fort Worth, TX');
  assert.equal(at('AplPay SPICE BAZAAR VALLEY RANC IRVING TX'), 'Irving, TX', 'the longest town that ends the text');
});

test('a ZIP before the state, and words after it', () => {
  assert.equal(at('NOODLE HOUSE 1200 MAPLE RD ROSWELL 30075 GA USA'), 'Roswell, GA');
  assert.equal(at('BOUTIQUE 058711350 OAK HOLLOW ROAD MARIETTA30060 GA USA'), 'Marietta, GA');
  const zip = parsePlace('LAMP SHOP 9155 Archibald Ave RANCHO CUCAMO91730 CA USA');
  assert.equal(zip.how, 'zip', 'a cut-off town falls back to its ZIP');
  assert.equal(zip.city, 'Rancho Cucamonga', 'and takes its full name');
  assert.deepEqual([zip.lat_e6, zip.lng_e6], [zipPoint('91730').lat_e6, zipPoint('91730').lng_e6]);
  assert.equal(at('AplPay CORNER MARKET TUCKER GA GROCERY STORE'), 'Tucker, GA');
  assert.equal(at('AplPay BURGER BARN 945 PANTEGO TX FAST FOOD RESTAURANT'), 'Pantego, TX');
});

test('online merchants and a store number that only looks like a phone', () => {
  assert.equal(at('RIDES   TRIP   HELP.RIDES.COMCA'), null);
  assert.equal(at('COFFEE CO 8007827282 800-782-7282 WA'), null);
  assert.equal(at('MARKETPLACE NA PA AMZN.COM/BILL WA'), null);
  assert.equal(at('APPLE CASH SENT M 8772338552 CA'), null, 'a phone number is not a ZIP');
  assert.equal(at('TACO SPOT 735428 7354 GARLAND TX'), 'Garland, TX');
  assert.equal(at('TACO SPOT 0023230938 36400230938 FOREST HILL TX'), 'Forest Hill, TX');
  assert.equal(at('PAYMENT THANK YOU'), null);
  assert.equal(at('WINGS PLACE ECOM [redacted] GA'), null, 'online ordering');
  assert.equal(at('BOOKSHOP Bangalore 560055 IND'), null, 'outside the US');
});
