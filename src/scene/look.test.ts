import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIGHTING } from '../design/types.ts';
import { LIGHT, between, lightAt, type Place } from './look.ts';

const times = ['day', 'evening', 'night'] as const, places: Place[] = ['model', 'drawing', 'room', 'yard'];

test('a design whose light nobody has touched looks exactly like the numbers here', () => {
  for (const time of times) for (const place of places) assert.deepEqual(lightAt({ ...LIGHTING[time] }, place), LIGHT[time][place]);
});

test('the sun of the model stands where the design says, so nobody reads "south-west" while the light comes from the east', () => {
  for (const time of times) for (const [compass, fromSouth] of [[180, 0], [90, 90], [270, -90], [0, 180]]) {
    const { from, height } = lightAt({ ...LIGHTING[time], sunFrom: compass, sunElevation: 20 }, 'model');
    assert.deepEqual([from, height], [fromSouth, 20], `${time}, ${compass}`);
  }
});

test('every light setting of a design counts, at every time of day', () => {
  for (const time of times) for (const place of places) {
    const usual = LIGHTING[time], look = LIGHT[time][place], where = `${time} ${place}`;
    assert.equal(lightAt({ ...usual, sunIntensity: 0 }, place).power, 0, `${where}: no sun`);
    assert.equal(lightAt({ ...usual, skyIntensity: 0 }, place).sky, 0, `${where}: no sky`);
    let before = lightAt({ ...usual, sunIntensity: 0, skyIntensity: 0 }, place);
    for (const k of [0.05, 0.2, 1, 2, 4]) {
      const now = lightAt({ ...usual, sunIntensity: 2 * k, skyIntensity: k }, place);
      assert.ok(now.power > before.power && now.sky > before.sky, `${where}: more is brighter`);
      before = now;
    }
    // the compass turns the other way round than the angle here: 90 on the compass is the east, too
    assert.equal(lightAt({ ...usual, sunFrom: usual.sunFrom + 30 }, place).from, look.from - 30, where);
    assert.equal(lightAt({ ...usual, sunElevation: usual.sunElevation + 10 }, place).height, look.height + 10, where);
    assert.equal(lightAt({ ...usual, exposure: usual.exposure * 2 }, place).exposure, look.exposure * 2, where);
  }
});

test('from a room into the courtyard the light changes step by step', () => {
  const { room, yard } = LIGHT.day, half = between(room, yard, 0.5);
  assert.deepEqual([between(room, yard, 0), between(room, yard, 1)], [room, yard]);
  const { model, drawing } = LIGHT.day;
  assert.equal(between({ ...model, sun: '#000000' }, { ...drawing, sun: '#ff8000' }, 0.5).sun, '#804000', 'colours change in small steps as well');
  assert.ok(Math.abs(half.sky - (room.sky + yard.sky) / 2) < 1e-9);
  assert.ok(half.exposure < room.exposure && half.exposure > yard.exposure);
});
