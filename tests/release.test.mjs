import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const data = JSON.parse(read('VOR2026_team_map_v14_3.html').match(/const DATA = (\{.*\})/)[1]);
const snapshot = JSON.stringify(data);
const context = vm.createContext({DATA:data,window:{}});
vm.runInContext(read('release.js'),context);
const build = context.buildRelease;
const plan = build(data.tasks);

test('all paths start at PROD, include cross-block dependencies once and retain detached work',()=>{
  for (const [block,root] of plan.roots) {
    const {layers,levels,detached} = plan.path(block);
    assert.equal(layers[0][0].wbs,root.wbs);
    assert.equal(layers.flat().length,levels.size);
    for (const [wbs,rank] of levels) {
      for (const {id} of plan.inputs.get(wbs)) assert.ok(levels.get(id)>rank);
    }
    const local = [...levels.keys()].filter(wbs=>plan.index.get(wbs).block===block);
    assert.equal(local.length+detached.length,data.tasks.filter(t=>t.block===block).length);
  }
  assert.equal(plan.roots.size,5);
  assert.equal(plan.path('B2').detached.length,4);
  assert.equal(plan.path('B3').levels.size,50);
  assert.ok(plan.path('B3').levels.has('1.1.1.11'));
});

test('scenario preserves the baseline, skips weekends and never rewrites the project date',()=>{
  const base = plan.simulate(null,0);
  for (const t of data.tasks) {
    assert.equal(base.get(t.wbs).start,t.start);
    assert.equal(base.get(t.wbs).finish,t.finish);
  }
  const delayed = plan.simulate('1.1.4.1',5);
  assert.equal(delayed.get('1.1.4.3').finish,'2026-11-05');
  assert.equal(delayed.get('1.1.4.3').wave,2);
  assert.equal(plan.move('2026-12-25',1),'2026-12-28');
  assert.equal(plan.move('2026-12-31',1),'2027-01-01');
  assert.equal(JSON.stringify(data),snapshot);
});

test('parallel branches only propagate delays beyond slack, including between releases',()=>{
  assert.equal(plan.simulate('1.3.1.4',5).get('1.3.4.3').shift,0);
  assert.equal(plan.simulate('1.3.2.2',5).get('1.3.4.3').shift,5);
  const external = plan.simulate('1.4.4.3',2);
  assert.equal(external.get('1.5.3.3').shift,2);
  const sameDay = plan.simulate('1.1.1.1',1);
  assert.equal(sameDay.get('1.1.1.2').start,'2026-07-13');
  assert.equal(sameDay.get('1.1.1.3').shift,0);
});

test('start-to-start uses the start date and rejects cycles or unsupported links',()=>{
  const t = {wbs:'A',start:'2026-10-19',finish:'2026-10-30'};
  const s = {wbs:'B',start:'2026-10-20',finish:'2026-10-21',preds:[['A','3']]};
  const p = build([s,t]);
  assert.equal(p.simulate('A',1).get('B').shift,0);
  assert.equal(p.simulate('A',2).get('B').shift,1);
  assert.throws(()=>build([s,{...t,preds:[['B','1']]}]),/Цикл/);
  assert.throws(()=>build([s]),/связь/);
  assert.throws(()=>build([t,{...s,preds:[['A','2']]}]),/связь/);
});

test('every selectable task preserves duration and only moves causal successors',()=>{
  for (const source of data.tasks) {
    const scenario = plan.simulate(source.wbs,80);
    assert.equal(scenario.get(source.wbs).shift,80);
    for (const task of data.tasks) {
      const state = scenario.get(task.wbs);
      assert.equal(plan.work(state.finish)-plan.work(state.start),
        plan.work(task.finish)-plan.work(task.start));
      assert.ok(state.shift>=0 && state.shift<=80);
      assert.equal(state.causes.length>0,task!==source && state.shift>0);
      for (const id of state.causes) assert.ok(scenario.get(id).wave<state.wave);
      for (const date of [state.start,state.finish]) {
        assert.ok(![0,6].includes(new Date(date).getUTCDay()));
      }
    }
  }
  assert.equal(JSON.stringify(data),snapshot);
});
