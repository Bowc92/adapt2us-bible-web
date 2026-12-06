// Device-local notifications through the open-source Capacitor plugin.
import {occurrences,localDate,shiftDate} from './calendar.js';
const NATIVE_ID_MIN=1700000000,NATIVE_ID_MAX=1700000063;
export function nativeNotificationPlugin(){const c=globalThis.Capacitor;return c?.isNativePlatform?.()&&c?.Plugins?.LocalNotifications||null;}
export function reminderPlan(events,prayer,quietStart='22:00',quietEnd='07:00',now=new Date()){
 const validTime=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
 if(!validTime(quietStart)||!validTime(quietEnd))throw Error('Invalid quiet hours');
 const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 const start=minutes(quietStart),end=minutes(quietEnd);
 const quiet=t=>start===end?false:start<end?t>=start&&t<end:t>=start||t<end;
 const entries=[];
 function add(date,time,kind){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!validTime(time)||quiet(minutes(time)))return;
  const at=new Date(date+'T'+time+':00');
  if(!Number.isFinite(at.getTime())||at<=now||at.getHours()!==Number(time.slice(0,2))||at.getMinutes()!==Number(time.slice(3)))return;
  entries.push({at,kind});
 }
 for(const event of occurrences(events??[],localDate(now),shiftDate(localDate(now),365)))if(event.remind)add(event.date,event.time,'calendar');
 if(prayer?.remind&&validTime(prayer.time)){
  for(let i=0;i<30;i++){const date=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i,12);const local=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');add(local,prayer.time,'prayer');}
 }
 entries.sort((a,b)=>a.at-b.at);
 return entries.slice(0,60).map((e,i)=>({id:NATIVE_ID_MIN+i,title:'ADAPT2US Bible',body:e.kind==='prayer'?'It is time for your prayer rhythm.':'You have a scheduled Bible activity.',schedule:{at:e.at},extra:{kind:e.kind}}));
}
export async function clearNativeReminders(){
 const plugin=nativeNotificationPlugin();if(!plugin)return false;
 const pending=await plugin.getPending();const owned=(pending.notifications??[]).filter(n=>n.id>=NATIVE_ID_MIN&&n.id<=NATIVE_ID_MAX).map(n=>({id:n.id}));
 if(owned.length)await plugin.cancel({notifications:owned});return true;
}
export async function scheduleNativeReminders(events,prayer,quietStart,quietEnd){
 const plugin=nativeNotificationPlugin();if(!plugin)throw Error('Device notifications need the native Android or iOS build.');
 const permission=await plugin.requestPermissions();if(permission.display!=='granted')throw Error('Notification permission was not granted.');
 const notifications=reminderPlan(events,prayer,quietStart,quietEnd);
 await clearNativeReminders();
 if(notifications.length)await plugin.schedule({notifications});
 return notifications.length;
}
