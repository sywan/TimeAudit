import {Document,HeadingLevel,ImageRun,Packer,Paragraph,TextRun} from 'docx';
import {activeEntries,categoryOf,type AuditState,type Entry} from './types.ts';
import {activityLabel,categories,translate,type Locale} from './i18n.ts';

export interface ExportDay {day:string;entries:Entry[];}
export function entriesForExport(entries:Entry[],start:string,end:string):ExportDay[]{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>end)throw new Error('Choose a valid date range.');
  const days:ExportDay[]=[];
  for(let day=new Date(`${start}T12:00:00`);day<=new Date(`${end}T12:00:00`);day.setDate(day.getDate()+1)){
    const key=`${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`;
    const a=new Date(`${key}T00:00:00`).getTime();const b=new Date(day.getFullYear(),day.getMonth(),day.getDate()+1).getTime();
    days.push({day:key,entries:activeEntries(entries).filter(e=>Date.parse(e.startAt)<b&&Date.parse(e.endAt)>a).sort((x,y)=>x.startAt.localeCompare(y.startAt))});
  }
  return days;
}

export async function buildActivitiesDocx(days:ExportDay[],audit:AuditState,locale:Locale,loadPhoto:(id:string)=>Promise<Blob>):Promise<Blob>{
  const zh=locale==='zh-TW';
  const font='Arial';
  const children:Paragraph[]=[new Paragraph({children:[new TextRun({text:'Time Audit · 時光羅盤',font})],heading:HeadingLevel.TITLE,spacing:{after:100}}),new Paragraph({children:[new TextRun({text:`${days[0]?.day??''}${days.length>1?` — ${days.at(-1)?.day}`:''}`,color:'51738B',font})],spacing:{after:320}})];
  const formatTime=(stamp:number)=>new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit'}).format(new Date(stamp));
  for(const {day,entries} of days){
    children.push(new Paragraph({children:[new TextRun({text:new Intl.DateTimeFormat(locale,{dateStyle:'full'}).format(new Date(`${day}T12:00:00`)),font})],heading:HeadingLevel.HEADING_1,spacing:{before:260,after:120}}));
    if(!entries.length){children.push(new Paragraph({children:[new TextRun({text:zh?'沒有活動紀錄。':'No activities recorded.',font})],spacing:{after:120}}));continue;}
    const a=new Date(`${day}T00:00:00`).getTime(),d=new Date(`${day}T12:00:00`),b=new Date(d.getFullYear(),d.getMonth(),d.getDate()+1).getTime();
    for(const entry of entries){
      const from=Math.max(a,Date.parse(entry.startAt)),to=Math.min(b,Date.parse(entry.endAt));
      const category=categories.find(item=>item.id===categoryOf(entry.activityId,audit.categoryOverrides));
      const label=activityLabel(locale,entry.activityId,audit.customActivities);
      children.push(new Paragraph({children:[new TextRun({text:`${formatTime(from)}–${formatTime(to)}  `,bold:true,color:'3D7197',font}),new TextRun({text:label,bold:true,font}),new TextRun({text:`  ·  ${category?translate(locale,category.key):''}  ·  ${Math.round((to-from)/60000)} ${zh?'分鐘':'min'}`,color:'6C8190',font})],spacing:{before:140,after:40},keepNext:Boolean(entry.customText||entry.photos?.length)}));
      if(entry.focus)children.push(new Paragraph({children:[new TextRun({text:zh?`專注計時 · ${entry.focus.mode==='quiet'?'安靜陪伴':'專注挑戰'} · ${entry.focus.outcome==='completed'?'完成':'提前結束'} · 預計 ${entry.focus.plannedMinutes} 分鐘`:`Focus timer · ${entry.focus.mode==='quiet'?'Quiet':'Challenge'} · ${entry.focus.outcome==='completed'?'Completed':'Ended early'} · Planned ${entry.focus.plannedMinutes} min`,font,color:'5F8398'})],indent:{left:240},spacing:{after:55}}));
      if(entry.customText&&entry.activityId!=='other.custom')children.push(new Paragraph({children:[new TextRun({text:entry.customText,font})],spacing:{after:70},indent:{left:240}}));
      for(const photo of entry.photos??[]){
        const blob=await loadPhoto(photo.id);
        const data=new Uint8Array(await blob.arrayBuffer());
        const scale=Math.min(430/photo.width,300/photo.height,1);
        children.push(new Paragraph({children:[new ImageRun({type:'jpg',data,transformation:{width:Math.max(1,Math.round(photo.width*scale)),height:Math.max(1,Math.round(photo.height*scale))},altText:{title:photo.name,description:photo.name,name:photo.name}})],indent:{left:240},spacing:{before:80,after:40}}));
        children.push(new Paragraph({children:[new TextRun({text:photo.name,color:'738A99',font})],indent:{left:240},spacing:{after:100}}));
      }
    }
  }
  const doc=new Document({styles:{default:{document:{run:{font,size:21},paragraph:{spacing:{after:100}}}}},sections:[{properties:{page:{margin:{top:900,bottom:900,left:900,right:900}}},children}]});
  return Packer.toBlob(doc);
}
