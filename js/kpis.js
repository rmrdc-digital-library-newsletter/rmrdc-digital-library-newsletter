
(function(){
function animate(id,target){
 const el=document.getElementById(id);
 if(!el)return;
 if(String(target).includes('K')){el.textContent=target;return;}
 let start=0,end=Number(target)||0,dur=1200,startTime=null;
 function step(ts){
   if(!startTime)startTime=ts;
   const p=Math.min((ts-startTime)/dur,1);
   el.textContent=Math.floor(p*end).toLocaleString();
   if(p<1)requestAnimationFrame(step);
 }
 requestAnimationFrame(step);
}
async function loadKPIs(){
 const knowledgeCount=document.getElementById('knowledgeBasePublicationCount');
 if(!window.db){
   if(knowledgeCount)knowledgeCount.textContent='Unavailable';
   return;
 }
 try{
   const p=await window.db.from('publications').select('id',{count:'exact',head:true});
   if(p.error)throw p.error;
   if(p.count===null)throw new Error('Publication count was not returned.');
   animate('kpiPublications',p.count);
   animate('knowledgeBasePublicationCount',p.count);
 }catch(e){
   console.warn('Could not load Knowledge Base publication count:',e);
   if(knowledgeCount)knowledgeCount.textContent='Unavailable';
 }
 try{
   const u=await window.db.from('profiles').select('*',{count:'exact',head:true});
   if(u.error)throw u.error;
   animate('kpiReaders',u.count||0);
 }catch(e){console.warn('Could not load reader KPI:',e);}
 animate('kpiDownloads','1.2K');
 animate('kpiMostRead',850);
}
document.addEventListener('DOMContentLoaded',loadKPIs);
})();
