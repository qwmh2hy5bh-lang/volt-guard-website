// Set to '/.netlify/functions/volt-chat' only after deploying a same-origin classifier.
// An empty endpoint keeps all conversations on the visitor's device.
const VOLT_API_ENDPOINT = window.VOLT_API_ENDPOINT || '';
const panel = document.querySelector('#volt-panel');
const open = document.querySelector('#open-volt');
const welcome = document.querySelector('#volt-welcome');
const ask = document.querySelector('#ask-volt');
const log = panel.querySelector('[role=log]');
const messages = panel.querySelector('.conversation');
const input = ask.elements.question;
const marker = 'voltguard.volt.greeting';
let timer, expire, checking=false, done=false;
const now=Date.now();
function read(){
  try {return sessionStorage.getItem(marker)} catch {return 'seen'}
}
function remember(value){
  try {sessionStorage.setItem(marker,value)} catch {done=true}
}
function dismiss(){
  clearTimeout(timer);clearTimeout(expire);
  welcome.hidden=true;done=true;
  remember('seen');
}
// Do not let a greeting obscure a field or action while the visitor scrolls.
const protectedControls=[...document.querySelectorAll('main input, main select, main textarea, main form button, #price-link, .save')];
function avoidControls(){
  if(welcome.hidden)return;
  const box=welcome.getBoundingClientRect();
  if(protectedControls.some(el=>{
    const rect=el.getBoundingClientRect();
    return rect.width && rect.bottom>box.top && rect.top<box.bottom && rect.left<box.right && rect.right>box.left;
  }))dismiss();
}
addEventListener('scroll',avoidControls,{passive:true});
addEventListener('resize',avoidControls);
function greet(){
  if (done || read()==='seen')return;
  if (document.hidden || document.querySelector('dialog[open]') ||
      document.activeElement?.matches('input,select,textarea,[contenteditable=true]')) {
    timer=setTimeout(greet,1600);
    return;
  }
  remember('seen');
  welcome.hidden=false;
  avoidControls();
  if(!done)expire=setTimeout(dismiss,16000);
}
const entry=read();
if(entry!=='seen'){
  if(!entry) remember(String(now));
  timer=setTimeout(greet,Math.max(0,5000-(now-Number(entry||now))));
}
window.addEventListener('pagehide',()=>{if(!welcome.hidden)dismiss()});
window.addEventListener('pageshow',()=>{if(read()==='seen'&&welcome.hidden)clearTimeout(timer)});
document.addEventListener('focusin',e=>{
  if(!welcome.hidden && e.target.matches('input,select,textarea,dialog *'))dismiss();
});
const engine=()=>import('./volt-answers.js');
function show(){
  dismiss();
  if(!panel.open)panel.showModal();
  open.setAttribute('aria-expanded','true');
  engine().catch(()=>{});
}
open.hidden=false;
open.onclick=welcome.querySelector('.welcome-text').onclick=show;
document.querySelector('#dismiss-volt').onclick=()=>{dismiss();open.focus({preventScroll:true})};
document.querySelector('#close-volt').onclick=()=>panel.close();
panel.addEventListener('close',()=>open.setAttribute('aria-expanded','false'));
panel.onclick=e=>{
  if(e.target.closest('a'))panel.close();
  else if(e.target===panel){
    const bounds=panel.getBoundingClientRect();
    if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)panel.close();
  }
};
function add(text,cls,label,url){
  const row=document.createElement('div');
  row.className=cls;row.textContent=text;
  if(url) {
    const link=document.createElement('a');
    link.textContent=label;link.href=url;row.append(link);
  }
  log.append(row);
  while(log.children.length>26)log.firstElementChild.remove();
  messages.scrollTop=messages.scrollHeight;
  if(cls==='reply' && row.getBoundingClientRect().top<messages.getBoundingClientRect().top+6){
    messages.scrollTop-=messages.getBoundingClientRect().top+12-row.getBoundingClientRect().top;
  }
}
async function send(text,topic){
  if(!text||ask.getAttribute('aria-busy')==='true')return;
  ask.setAttribute('aria-busy','true');
  input.value='';
  add(text,'question');
  try {
    const {reply,respond}=await engine();
    const response=topic?reply(topic):await respond(text,checking,VOLT_API_ENDPOINT);
    checking=response===reply('area');
    input.placeholder=checking?'Postcode or town':'Ask Volt a question';
    add(response[0],'reply',response[1],response[2]);
    if(checking&&panel.open)input.focus({preventScroll:true});
  } catch {
    add('Please call 07508 711874 or request a quote below.','reply');
  } finally {ask.removeAttribute('aria-busy')}
}
ask.addEventListener('submit',e=>{e.preventDefault();send(input.value.trim())});
panel.querySelectorAll('[data-topic]').forEach(b=>b.onclick=()=>send(b.textContent,b.dataset.topic));

