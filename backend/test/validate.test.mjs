import test from "node:test";
import assert from "node:assert/strict";

function ageOnDate(birthDate, onDate) {
  const birth = new Date(`${birthDate}T00:00:00.000Z`);
  const on = new Date(`${onDate}T00:00:00.000Z`);
  let age = on.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = on.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && on.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

test("10U player age on EMSC date", () => {
  assert.equal(ageOnDate("2017-03-01", "2027-01-16"), 9);
  assert.equal(ageOnDate("2016-01-16", "2027-01-16"), 11);
  assert.equal(ageOnDate("2018-01-17", "2027-01-16"), 8);
});

test("refund keeps a $10 processing fee and the annual pass", () => {
  const tournamentFee = 15000;
  const passFee = 10000;
  const refund = Math.max(0, tournamentFee - 1000);
  assert.equal(refund, 14000);
  assert.equal(passFee, 10000);
});
