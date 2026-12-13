import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const script = fs.readFileSync(new URL('../command.js',import.meta.url),'utf8');
const key = 'vor_confirmed_v1';

// Use the deadlines page surface, which shares the controls with the map.
function controls(raw, denied=false) {
  const window = new EventTarget();
  const element = () => ({
    dataset:{},classList:{toggle(){}},insertAdjacentHTML(){},focus(){},showModal(){}
  });
  const nodes = {mainContent:null};
  const byId = id => Object.hasOwn(nodes,id) ? nodes[id] : (nodes[id]=element());
  const document = {
    body:element(),documentElement:element(),getElementById:byId,
    querySelector:sel => sel.startsWith('#mxKeys') ? {dataset:{key:'D3'}} : element(),
    querySelectorAll:sel => sel==='.alarm-band' ? [byId('alarmBand')] : []
  };
  const values = new Map([[key,raw]]);
  const localStorage = {
    getItem(name) { if (denied) throw Error(); return values.get(name); },
    setItem(name,value) { if (denied) throw Error(); values.set(name,value); }
  };
  vm.runInNewContext(script,{window,document,localStorage,matchMedia:()=>new EventTarget()});
  const submit = () => nodes.alertForm.onsubmit({preventDefault(){}});
  const sync = () => window.dispatchEvent(Object.assign(new Event('storage'),{key}));
  return {nodes,values,submit,sync};
}

test('only known blocks and confirmed reasons can raise an alarm',()=>{
  const {nodes,values,sync} = controls('invalid');
  assert.ok(nodes.alarmBand.hidden);
  values.set(key,JSON.stringify({B1:'<img>',B2:'Сбой приёмки',B6:'Срок сорван'}));
  sync();
  assert.match(nodes.alarmBand.textContent,/Д2 · Сбой приёмки/);
  assert.doesNotMatch(nodes.confirmedList.innerHTML,/Д1|Д6|<img>/);
  values.delete(key);
  sync();
  assert.ok(nodes.alarmBand.hidden);
});

test('opening the control panel does not signal an alarm, confirming and clearing do',()=>{
  const {nodes,values,submit} = controls();
  nodes.controlBtn.onclick();
  assert.equal(nodes.alertBlock.value,'B3');
  assert.ok(nodes.alarmBand.hidden);
  nodes.alertReason.value = 'Неизвестно';
  submit();
  assert.ok(nodes.alarmBand.hidden);
  nodes.alertReason.value = 'Срок сорван';
  submit();
  assert.deepEqual(JSON.parse(values.get(key)),{B3:'Срок сорван'});
  assert.equal(nodes.alarmBand.hidden,false);
  nodes.confirmedList.onclick({target:{dataset:{clear:'B3'}}});
  assert.ok(nodes.alarmBand.hidden);
  assert.equal(values.get(key),'{}');
});

test('blocked browser storage leaves a visible session-only confirmation',()=>{
  const {nodes,submit} = controls(null,true);
  nodes.controlBtn.onclick();
  submit();
  assert.equal(nodes.alarmBand.hidden,false);
  assert.match(nodes.ctrlStatus.textContent,/до перезагрузки/);
});
