import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const data = JSON.parse(read('VOR2026_team_map_v14_3.html').match(/const DATA = (\{.*\})/)[1]);
const model = vm.createContext({DATA:data, Date});
vm.runInContext(read('dashboard.js').split('// ---- tabs ----')[0], model);
vm.runInContext(read('playback.js').split('(() => {')[0], model);

test('the playback ruler covers the entire plan, including days beyond the final task', () => {
  const scale = model.playbackDays(data.meta.project_start, data.meta.project_finish);
  assert.equal(scale.iso(0), '2026-07-01');
  assert.equal(scale.iso(scale.length), '2027-02-26');
  for (let i=0; i<=scale.length; i++) assert.equal(scale.offset(scale.iso(i)), i);
  const last = model.playbackDay(scale.iso(scale.length));
  assert.equal(last.active.length, 0);
  assert.equal(last.transfers.length, 0);
});

test('the three D3 handoffs illuminate their actual sender and receiver once at UAT start', () => {
  const start = model.playbackDay('2026-12-14');
  assert.deepEqual([...start.blocks], ['B3']);
  assert.deepEqual([...start.people], ['Systems Engineer']);
  assert.deepEqual([...start.transfers].map(({from})=>from.wbs).sort(), ['1.3.1.4','1.3.2.2','1.3.3.3']);
  assert.ok(start.transfers.every(({to})=>to.wbs === '1.3.4.1'));
  const next = model.playbackDay('2026-12-15');
  assert.equal(next.transfers.length, 0);
  assert.equal(next.active.length, 1);
});

test('unassigned tasks illuminate only their block and never fabricate personnel or handoffs', () => {
  const frame = model.playbackDay('2026-12-16');
  assert.equal(frame.unassigned, 1);
  assert.deepEqual([...frame.blocks], ['B3']);
  assert.equal(frame.people.size, 0);
  assert.equal(frame.transfers.length, 0);
  assert.equal(model.playbackDay('2026-12-23').transfers.length, 0);
});

test('playing every date preserves the input and includes both ends of all task intervals', () => {
  const before = JSON.stringify(data);
  const scale = model.playbackDays(data.meta.project_start, data.meta.project_finish);
  const counts = new Map();
  for (let i=0; i<=scale.length; i++) {
    const frame = model.playbackDay(scale.iso(i));
    for (const task of frame.active) counts.set(task.wbs, (counts.get(task.wbs) || 0) + 1);
    for (const {from,to} of frame.transfers) {
      assert.notEqual(from._role, to._role);
      assert.ok(to.preds.some(([id]) => id===from.wbs));
      assert.ok(data.people[from._role].blocks.includes(from.block));
      assert.ok(data.people[to._role].blocks.includes(to.block));
    }
  }
  for (const task of data.tasks) {
    assert.equal(counts.get(task.wbs), scale.offset(task.finish)-scale.offset(task.start)+1);
  }
  assert.equal(JSON.stringify(data), before);
});
