import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../src/types.ts';
import {quarterKey,quarterKeysForRange} from '../src/quarters.ts';
import {MigrationRequiredError,inspectDriveStorage,syncWithDrive} from '../src/drive.ts';

const entry=(id,startAt)=>({id,startAt,endAt:new Date(Date.parse(startAt)+3600000).toISOString(),activityId:'work.deep',ratings:{importance:null,urgency:null,valueAlignment:null},revision:1,deletedAt:null,updatedAt:startAt,customText:'',captureMode:'manual',goalIds:[]});

function mockDrive(seed){
  const files=new Map();let next=1;const reads=[];const writes=[];const moves=[];
  for(const [name,data] of Object.entries(seed))files.set(name,{id:`seed-${next++}`,data,parent:'root'});
  const original=globalThis.fetch;
  globalThis.fetch=async(input,init={})=>{
    const url=new URL(String(input)),q=url.searchParams.get('q')??'',method=init.method??'GET';
    if(url.pathname==='/drive/v3/files'&&method==='GET'){
      const match=q.match(/name = '([^']+)'/);
      if(match){const name=match[1];if(name==='Time Audit')return Response.json({files:[{id:'root',name}]});const item=files.get(name);return Response.json({files:item?[{id:item.id,name}]:[]});}
      const parent=q.match(/'([^']+)' in parents/)?.[1];return Response.json({files:[...files].filter(([,v])=>v.parent===parent).map(([name,v])=>({id:v.id,name}))});
    }
    if(url.pathname==='/drive/v3/files'&&method==='POST'){
      const data=JSON.parse(init.body);const id=`folder-${next++}`;files.set(data.name,{id,data:{},parent:data.parents?.[0]??''});return Response.json({id,name:data.name});
    }
    if(url.pathname.startsWith('/drive/v3/files/')&&method==='GET'){
      const id=url.pathname.split('/').at(-1),record=[...files].find(([,v])=>v.id===id);assert.ok(record,`missing ${id}`);reads.push(record[0]);return Response.json(record[1].data);
    }
    if(url.pathname.startsWith('/drive/v3/files/')&&method==='PATCH'){
      const id=url.pathname.split('/').at(-1),record=[...files].find(([,v])=>v.id===id);assert.ok(record);record[1].parent=url.searchParams.get('addParents');moves.push(record[0]);return Response.json({id});
    }
    if(url.pathname==='/upload/drive/v3/files'&&method==='POST'){
      const body=String(init.body),parts=[...body.matchAll(/\r\n\r\n([^\r]+)\r\n--/g)].map(x=>x[1]);
      const meta=JSON.parse(parts[0]),data=JSON.parse(parts[1]);const id=`file-${next++}`;files.set(meta.name,{id,data,parent:meta.parents[0]});writes.push(meta.name);return Response.json({id,name:meta.name});
    }
    if(url.pathname.startsWith('/upload/drive/v3/files/')&&method==='PATCH'){
      const id=url.pathname.split('/').at(-1),record=[...files].find(([,v])=>v.id===id);assert.ok(record);record[1].data=JSON.parse(init.body);writes.push(record[0]);return Response.json({id});
    }
    throw new Error(`Unexpected ${method} ${url}`);
  };
  return {files,reads,writes,moves,restore:()=>{globalThis.fetch=original;}};
}

test('quarter labels and a period crossing a boundary include both quarters',()=>{
  assert.equal(quarterKey('2026-10-01T00:00:00Z'),'2026-Q4');
  assert.deepEqual(quarterKeysForRange(Date.parse('2026-10-01T00:00:00Z'),Date.parse('2026-10-02T00:00:00Z')),['2026-Q3','2026-Q4']);
});

test('legacy month requires explicit upgrade; upgrade backs up and verifies before archiving',async()=>{
  const old=entry('old','2026-03-20T10:00:00Z');
  const drive=mockDrive({'entries-2026-03.json':{entries:[old]}});
  try{
    assert.equal((await inspectDriveStorage('token')).requiresUpgrade,true);
    await assert.rejects(syncWithDrive(initialState(),'token'),MigrationRequiredError);
    const result=await syncWithDrive(initialState(),'token',undefined,{allowMigration:true});
    assert.deepEqual(result.state.entries.map(x=>x.id),['old']);
    assert.ok(drive.writes.some(name=>name.startsWith('before-quarter-migration-')));
    assert.ok(drive.writes.includes('entries-2026-Q1.json'));
    assert.ok(drive.reads.includes('entries-2026-Q1.json'));
    assert.ok(drive.moves.includes('entries-2026-03.json'));
    assert.equal((await inspectDriveStorage('token')).requiresUpgrade,false);
  }finally{drive.restore();}
});

test('normal sync reads requested quarter only and leaves distant quarter untouched',async()=>{
  const older=entry('older','2025-02-20T10:00:00Z'),newer=entry('newer','2024-10-20T10:00:00Z');
  const drive=mockDrive({'entries-2025-Q1.json':{entries:[older]},'entries-2024-Q4.json':{entries:[newer]},'entries-layout.json':{format:'time-audit-quarterly',version:2}});
  try{
    const result=await syncWithDrive(initialState(),'token',undefined,{requestedQuarters:['2025-Q1']});
    assert.ok(result.state.entries.some(x=>x.id==='older'));
    assert.equal(drive.reads.includes('entries-2025-Q1.json'),true);
    assert.equal(drive.reads.includes('entries-2024-Q4.json'),false);
    assert.equal(drive.writes.includes('entries-2024-Q4.json'),false);
  }finally{drive.restore();}
});
