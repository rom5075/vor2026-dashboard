import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const source = read('dashboard.js');
const html = read('VOR2026_team_map_v14_3.html');
const data = JSON.parse(html.match(/const DATA = (\{.*\})/)[1]);
const model = vm.createContext({DATA:data,Date});
vm.runInContext(source.slice(0,source.indexOf('// ---- tabs ----')),model);
vm.runInContext(read('weekly.js'),model);

test('the last planned date includes the full local day and never goes negative',()=>{
  const finish = new Date(2026,11,24);
  for (const [now,days,clock,elapsed] of [
    [new Date(2026,11,14,5,30),10,'18:30:00',false],
    [new Date(2026,11,24),1,'00:00:00',false],
    [new Date(2026,11,24,23,59,59,999),0,'00:00:01',false],
    [new Date(2026,11,25),0,'00:00:00',true],
    [new Date(2027,0,1),0,'00:00:00',true]
  ]){
    const value=model.deadlineParts(finish,now);
    assert.deepEqual({...value},{days,clock,elapsed});
  }
  assert.equal(finish.getDate(),24);
  assert.equal(vm.runInContext('PROJECT_FINISH',model),data.tasks.map(t=>t.finish).sort().at(-1));
});

test('both calendar arrangements include every task once, even without an assignee',()=>{
  const ids = data.tasks.map(t=>t.wbs).sort();
  const byCrew = model.crewRows(data.tasks);
  const byProject = model.projectRows(data.tasks);
  for(const rows of [byCrew,byProject]){
    const tasks = Array.from(rows).flatMap(row=>row.tasks);
    assert.deepEqual(tasks.map(t=>t.wbs).sort(),ids);
    assert.equal(tasks.reduce((total,t)=>total+t.work,0),2323);
  }
  assert.equal(byCrew.find(r=>!r.target).tasks.length,5);
  assert.equal(byProject.length,5);
});

test('each map connection has an assigned task',()=>{
  let links=0;
  for(const [role,p] of Object.entries(data.people)){
    const blocks=new Set(data.tasks.filter(t=>t._role===role).map(t=>t.block));
    assert.deepEqual(new Set(p.blocks),blocks);
    links+=blocks.size;
  }
  assert.equal(links,23);
});

test('weekly schedule keeps today separate from starts and uses the existing role filter',()=>{
  const week=model.weeklyPlan(new Date(2026,11,14));
  assert.equal(week.days.length,8);
  assert.deepEqual([week.active.length,week.starting.length,week.previous.length,week.lines.length],[1,1,59,4]);
  for(const t of [...week.active,...week.starting,...week.previous]){
    assert.ok(!t._role?.startsWith('Analyst'));
  }
  for(const {from,to} of week.lines){
    assert.notEqual(from._fio,to._fio);
    assert.ok(to.preds.some(([wbs])=>wbs===from.wbs));
  }
});
