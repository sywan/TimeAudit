import test from 'node:test';
import assert from 'node:assert/strict';
import {entriesForExport,buildActivitiesDocx} from '../src/exportDocx.ts';
import {initialState} from '../src/types.ts';

const entry={id:'overnight',startAt:'2026-10-20T23:30:00',endAt:'2026-10-21T01:00:00',activityId:'rest.night',customText:'',ratings:{importance:null,urgency:null,valueAlignment:null},ratingStatus:{importance:'not_applicable',urgency:'not_applicable',valueAlignment:'not_applicable'},valueIds:[],goalIds:[],captureMode:'manual',recallConfidence:null,createdAt:'2026-10-20T23:30:00',updatedAt:'2026-10-20T23:30:00',revision:1,deletedAt:null};

test('DOCX date selection includes overnight activities on both dates and excludes deleted records',async()=>{
  const days=entriesForExport([entry,{...entry,id:'deleted',deletedAt:'2026-10-22'}],'2026-10-20','2026-10-21');
  assert.deepEqual(days.map(day=>day.entries.map(item=>item.id)),[['overnight'],['overnight']]);
  assert.throws(()=>entriesForExport([],'2026-10-22','2026-10-20'));
  const document=await buildActivitiesDocx(days,initialState(),'en',async()=>{throw new Error('No photos expected');});
  assert.equal(document.type,'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.ok(document.size>1000);
});
