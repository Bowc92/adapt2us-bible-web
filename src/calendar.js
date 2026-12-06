// Local-calendar recurrence. Date arithmetic uses UTC civil dates, not elapsed local milliseconds.
export const RECURRENCES=['none','daily','weekly','monthly'];
export function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
export function validTime(s){return typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);}
export function shiftDate(s,days){const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function localDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
export function normalizeSchedule(e){
 const repeat=RECURRENCES.includes(e.repeat)?e.repeat:'none';
 const until=validDate(e.until)&&e.until>=e.date?e.until:'';
 const duration=Number.isInteger(e.duration)&&e.duration>=0&&e.duration<=1440?e.duration:0;
 return {repeat,until,duration};
}
export function occursOn(e,date){
 if(!validDate(e.date)||!validDate(date)||date<e.date)return false;
 const {repeat,until}=normalizeSchedule(e);
 if(until&&date>until)return false;
 if(date===e.date)return true;
 const days=(Date.parse(date+'T00:00:00Z')-Date.parse(e.date+'T00:00:00Z'))/86400000;
 return repeat==='daily'||(repeat==='weekly'&&days%7===0)||(repeat==='monthly'&&date.slice(8)===e.date.slice(8));
}
export function occurrences(events,start,end,limit=10000){
 if(!validDate(start)||!validDate(end)||end<start)return [];
 const out=[];
 // Limit each requested range to 366 days; cap result size to protect devices.
 for(let d=start,n=0;d<=end&&n<366;n++,d=shiftDate(d,1)){
  for(const e of events){if(occursOn(e,d)){out.push({...e,date:d,seriesDate:e.date});if(out.length>=limit)return out;}}
 }
 return out.sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
}
