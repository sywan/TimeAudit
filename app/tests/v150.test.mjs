import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultFocusTimer,completeTimer,monotonicRemaining,nextBreak,timeRemaining,visibleSeconds} from '../src/focusTimer.ts';
import {soundLength,tonePulses} from '../src/focusSound.ts';
import {entriesForExport} from '../src/exportDocx.ts';
import {buildActivitiesCsv} from '../src/exportCsv.ts';
import {initialState} from '../src/types.ts';
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';

test('focus deadline uses wall time and review precedes any saved activity',()=>{
  const start=Date.now();const running={...defaultFocusTimer(),status:'running',startedAt:start,deadline:start+25*60_000};
  assert.equal(timeRemaining(running,start+90_000),23.5*60_000);
  const reviewed=completeTimer(running,start+25*60_000);
  assert.equal(reviewed.status,'review');
  assert.equal(reviewed.outcome,'completed');
  assert.equal(nextBreak({...reviewed,mode:'challenge',round:4}).phase,'longBreak');
  const breakEnd=completeTimer({...running,phase:'shortBreak',round:2},start+30*60_000);
  assert.equal(breakEnd.round,3);
  assert.deepEqual(breakEnd.lastBreak,{startAt:start,endAt:start+30*60_000});
});

test('live countdown follows monotonic elapsed time and never displays zero early',()=>{
  const monotonicDeadline=10_000+25*60_000;
  assert.equal(monotonicRemaining(monotonicDeadline,10_000+90_000),23.5*60_000);
  assert.equal(monotonicRemaining(monotonicDeadline,monotonicDeadline+30_000),0);
  assert.equal(visibleSeconds(499),1);
  assert.equal(visibleSeconds(0),0);
});

test('attention ringtone repeats for its chosen duration and clips the last pulse',()=>{
  assert.equal(soundLength(99),12);
  assert.equal(soundLength(0),0.5);
  const short=tonePulses('end','attention',0.5);
  const long=tonePulses('end','attention',8);
  assert.ok(long.length>short.length);
  assert.ok(long.every(pulse=>pulse.at+pulse.length<=8));
  assert.ok(short.every(pulse=>pulse.at+pulse.length<=0.5));
  assert.equal(defaultFocusTimer().endSoundSeconds,2.5);
});

test('range CSV clips overnight minutes and keeps original timestamps',()=>{
  const state=initialState();const entry={id:'overnight',startAt:'2026-10-20T23:30:00',endAt:'2026-10-21T01:00:00',activityId:'work.deep',customText:'a "quoted" note',ratings:{importance:null,urgency:null,valueAlignment:null},valueIds:[],goalIds:[],captureMode:'manual',recallConfidence:null,revision:1,deletedAt:null};
  const days=entriesForExport([entry],'2026-10-20','2026-10-21');
  const csv=buildActivitiesCsv(days,state,'en');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.equal(csv.split('\r\n').length,4);
  assert.match(csv,/a ""quoted"" note/);
  assert.match(csv,/"30"/);
  assert.match(csv,/"60"/);
  assert.equal((csv.match(/"overnight"/g)??[]).length,2);
  const files=unzipSync(zipSync({'time-audit.docx':new Uint8Array([80,75]),'time-audit.csv':strToU8(csv)}));
  assert.equal(strFromU8(files['time-audit.csv']),csv.slice(1)); // fflate decodes away the UTF-8 BOM.
  assert.deepEqual([...files['time-audit.docx']],[80,75]);
});
