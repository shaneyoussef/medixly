'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const root = document.documentElement;
const body = document.body;
const menu = $('#service-menu');
const menuList = $('.menu-list');
const phoneDraft = $('#phone-draft');
const log = $('.chat-log');
const options = $('.options');
const stage = $('#stage');
const demo = $('#demo');
const opening = $('#opening');
const track = $('#track');
const cue = $('#cue');
const clamp = x => Math.max(0, Math.min(1,x));
const range = (x,from,to) => clamp((x-from)/(to-from));
function smooth(x,from,to){
  const t=range(x,from,to);
  return t*t*(3-2*t);
}

// These local, prewritten examples never ask the visitor for personal details.
const examples = {
  refill: {
    title: 'Refill a prescription', label:'Refill', icon:'prescriptions',
    app:'Refill prescription', summary:'Reorder medications you already take',
    heading:['A refill in','a message.'],
    copy:'Send a refill request and come back to the same chat when your pharmacist replies.',
    question:'Can I refill my prescription?',
    answer:'Of course. Would you prefer pickup or delivery?',
    replies:[
      ['Pickup','I’ll check your refill and let you know when it’s ready.'],
      ['Delivery','I’ll check the delivery options for your area and reply here.']
    ]
  },
  new: {
    title:'New prescription', label:'New Rx', icon:'prescriptions',
    app:'Upload a prescription', summary:'A photo of a new medication or a renewal',
    heading:['A new','prescription.'],
    copy:'Start a conversation and ask your pharmacist what they need to fill a new prescription.',
    question:'I have a new prescription. How do I send it?',
    answer:'Did your prescriber send it to us, or do you have a paper copy?',
    replies:[
      ['Sent to you','I’ll check whether we received it and let you know.'],
      ['Paper copy','You can share a photo in the app. We’ll let you know when we need the original.']
    ]
  },
  transfer: {
    title:'Transfer a prescription', label:'Transfer', icon:'prescriptions',
    app:'Transfer prescription', summary:'Move a prescription from another pharmacy',
    heading:['Switch in','one chat.'],
    copy:'Tell your pharmacist what you’d like to move. They can follow up with your current pharmacy.',
    question:'Can I move my prescriptions here?',
    answer:'Would you like to transfer one prescription or all eligible prescriptions?',
    replies:[
      ['Just one','Let’s start with the name of your current pharmacy and the prescription you’d like to move.'],
      ['All eligible','I’ll check which prescriptions we can transfer with your current pharmacy.']
    ]
  },
  questions: {
    title:'Medication question', label:'Question', icon:'medication-reviews',
    app:'Medication question', summary:'Ask about a new or existing medication',
    heading:['Ask your','pharmacist.'],
    copy:'Bring a question about a medication to your pharmacist and keep the answer in the conversation.',
    question:'Can we go over my new medication?',
    answer:'Of course. What would you like to start with?',
    replies:[
      ['The label','We can review the directions on the label together.'],
      ['My schedule','Let’s go through your usual routine and the directions from your prescriber.']
    ]
  },
  video: {
    title:'Request a video call', label:'Video', icon:'medication-reviews',
    app:'Video consultation', summary:'Speak to a pharmacist by video',
    heading:['Talk it','through.'],
    copy:'If it’s easier to talk face to face, ask about a video call and arrange a time in chat.',
    question:'Can we talk over video?',
    answer:'I can check our calendar. What time of day works for you?',
    replies:[
      ['Morning','I’ll send you our next morning openings here.'],
      ['Afternoon','I’ll check for an afternoon appointment and follow up in this chat.']
    ]
  },
  minor: {
    title:'Minor ailment assessment', label:'Assessment', icon:'minor-ailments',
    app:'Minor ailment', summary:'Choose a condition a pharmacist can assess',
    heading:['Start with','a question.'],
    copy:'Let your pharmacist know what’s bothering you and ask whether an assessment is available.',
    question:'Can I ask about seasonal allergies?',
    answer:'Yes. Are you looking for an assessment or do you have a medication question?',
    replies:[
      ['Assessment','I’ll ask a few questions to see whether we can assess you here.'],
      ['Medication','Let’s review what you’re taking and the question you have.']
    ]
  },
  vaccine: {
    title:'Vaccine appointment', label:'Vaccine', icon:'vaccinations',
    app:'Book a vaccine', summary:'Find a vaccine appointment that suits you',
    heading:['Make time for','a vaccine.'],
    copy:'Ask about vaccine availability and find an appointment that works for your schedule.',
    question:'Do you have any flu shot appointments?',
    answer:'I can check. Is there a day that usually works for you?',
    replies:[
      ['Weekday','Let me check the weekday schedule and send you some options.'],
      ['Weekend','I’ll check whether we have weekend appointments available.']
    ]
  },
  shop: {
    title:'Everyday essentials', label:'Shop', icon:'essentials',
    app:'Everyday essentials', summary:'Check the pharmacy shelf before you go',
    heading:['Check before','you go.'],
    copy:'Ask about an everyday item before heading to the pharmacy.',
    question:'Do you have any digital thermometers?',
    answer:'I’ll check the shelf. Which kind are you looking for?',
    replies:[
      ['Oral','I’ll check our oral thermometers and send you the prices.'],
      ['Ear','Let me see which ear thermometers we have in stock.']
    ]
  },
  cost: {
    title:'Costs and coverage', label:'Coverage', icon:'prescriptions',
    app:'Coverage and co-payment', summary:'Help with insurance and program coverage',
    heading:['Ask about','the cost.'],
    copy:'Ask what you might pay for a prescription before you decide to fill it.',
    question:'Can you check what my refill will cost?',
    answer:'Would you like a price before or after insurance?',
    replies:[
      ['Before','I’ll check the price without insurance and get back to you.'],
      ['After','I’ll check the coverage on file and let you know your share.']
    ]
  }
};
function bubble(who,message){
  const el=document.createElement('p');
  el.className='bubble '+who;
  el.textContent=message;
  el.setAttribute('aria-label',(who==='mine'?'You. ':'Pharmacist. ')+message);
  log.append(el);
}
function option(label, onClick, className=''){
  const b=document.createElement('button');
  b.type='button';
  b.className=className;
  b.textContent=label;
  b.addEventListener('click',onClick);
  options.append(b);
}
function selectExample(key, focus=false){
  const ex=examples[key];
  const em=document.createElement('em');
  em.textContent=ex.heading[1];
  $('#solution').replaceChildren(ex.heading[0]+' ',document.createElement('br'),em);
  $('#explain').textContent=ex.copy;
  current=key;
  $$('button',menuList).forEach(button=>button.setAttribute('aria-current',String(button.dataset.id===key)));
  log.replaceChildren();
  bubble('mine',ex.question);
  bubble('reply',ex.answer);
  log.scrollTop=0;
  options.replaceChildren();
  $('.hint').textContent='Choose a sample reply';
  for(const [label,response] of ex.replies){
    option(label,()=>{
      options.replaceChildren();
      bubble('mine',label);
      bubble('reply',response);
      $('.hint').textContent='Demo only. Nothing was sent.';
      option('Try again',()=>selectExample(key,true));
      option('Choose a service',openMenu,'reset');
      $('button',options).focus({preventScroll:true});
      log.scrollTop=log.scrollHeight;
      centerChat();
    });
  }
  if(focus){
    centerChat();
    $('button',options).focus({preventScroll:true});
  }
}
function centerChat(){
  if(fullOn)return;
  // If the device is partly behind the header, bring the new answer into view.
  const rect=demo.getBoundingClientRect();
  if(Math.abs(rect.top)>6 || position<.94)window.scrollTo({top:extent,behavior:still?'instant':'smooth'});
}
// The phone is a demo of the patient app: the + and menu buttons open the
// app's service list, and anything typed gets a demo reply. Nothing is sent.
let current='refill', menuOpener=null, fullOn=false;
const openers=$$('[data-open-services]');
function openMenu(event){
  menuOpener=event?.currentTarget instanceof HTMLElement?event.currentTarget:openers[1];
  menu.hidden=false;
  openers.forEach(b=>b.setAttribute('aria-expanded','true'));
  menu.scrollTop=0;
  ($('button[aria-current=true]',menuList)||$('button',menuList)).focus({preventScroll:true});
  centerChat();
}
function closeMenu(restore=true){
  if(menu.hidden)return;
  menu.hidden=true;
  openers.forEach(b=>b.setAttribute('aria-expanded','false'));
  if(restore)menuOpener?.focus({preventScroll:true});
}
const order=['refill','new','transfer','questions','vaccine','minor','video','cost','shop'];
order.forEach((key,i)=>{
  const item=examples[key];
  const li=document.createElement('li');
  const b=document.createElement('button');
  b.type='button';
  b.dataset.id=key;
  const num=document.createElement('span');
  num.className='num';
  num.textContent=String(i+1).padStart(2,'0');
  const text=document.createElement('span');
  const strong=document.createElement('strong');
  strong.textContent=item.app;
  const small=document.createElement('small');
  small.textContent=item.summary;
  text.append(strong,small);
  const chev=document.createElementNS('http://www.w3.org/2000/svg','svg');
  chev.setAttribute('class','icon');
  chev.setAttribute('aria-hidden','true');
  const use=document.createElementNS('http://www.w3.org/2000/svg','use');
  use.setAttribute('href','#chev-right');
  chev.append(use);
  b.append(num,text,chev);
  b.addEventListener('click',()=>{closeMenu(false);selectExample(key,true)});
  li.append(b);
  menuList.append(li);
});
openers.forEach(b=>b.addEventListener('click',openMenu));
$('#menu-close').addEventListener('click',()=>closeMenu());
menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closeMenu()}});
$('#phone-composer').addEventListener('submit',event=>{
  event.preventDefault();
  const message=phoneDraft.value.trim();
  if(!message){
    phoneDraft.focus();
    return;
  }
  phoneDraft.value='';
  closeMenu(false);
  bubble('mine',message);
  bubble('reply','This is a demo, so nothing was sent. In the app, your pharmacist replies right here.');
  $('.hint').textContent='Want to see more?';
  options.replaceChildren();
  option('Start over',()=>selectExample(current,true));
  option('Choose a service',openMenu,'reset');
  log.scrollTop=log.scrollHeight;
});
selectExample('refill');

// On small screens (and the folded iPhone Duo) the demo can open over the whole
// screen. The same app screen moves into the overlay and back, so the chat keeps going.
const fullOpen=$('#full-open');
const fullClose=$('#full-close');
const fullLayer=$('#app-full');
const appFrame=$('.app-frame');
const appScreen=$('.screen');
const appHome=appScreen.parentElement;
let pageParts=[];
function fitViewport(){
  if(fullOn && window.visualViewport)root.style.setProperty('--vvh',visualViewport.height+'px');
}
function openFull(){
  if(fullOn)return;
  fullOn=true;
  appFrame.append(appScreen);
  fullLayer.hidden=false;
  pageParts=Array.from(body.children).filter(el=>el!==fullLayer && !el.inert);
  pageParts.forEach(el=>el.inert=true);
  body.classList.add('full-app');
  fullClose.hidden=false;
  fitViewport();
  log.scrollTop=log.scrollHeight;
  fullClose.focus({preventScroll:true});
}
function closeFull(){
  if(!fullOn)return;
  fullOn=false;
  closeMenu(false);
  appHome.append(appScreen);
  fullLayer.hidden=true;
  pageParts.forEach(el=>el.inert=false);
  pageParts=[];
  body.classList.remove('full-app');
  fullClose.hidden=true;
  root.style.removeProperty('--vvh');
  fullOpen.focus({preventScroll:true});
}
fullOpen.addEventListener('click',openFull);
fullClose.addEventListener('click',closeFull);
fullLayer.addEventListener('keydown',e=>{if(e.key==='Escape')closeFull()});
window.visualViewport?.addEventListener('resize',fitViewport);


// The clock and hold loop are illustrative. Sound only begins after an explicit tap.
const sound=$('#trackSound');
const soundButtons=$$('[data-sound]');
const motionButtons=$$('[data-motion]');
const preferStill=matchMedia('(prefers-reduced-motion: reduce)');
const fine=matchMedia('(pointer:fine) and (hover:hover)');
let still=preferStill.matches;
let musicOn=false, ending=false;
let elapsed=0, last=performance.now(), position=0;
function clock(){
  const t=performance.now();
  if(!document.hidden && !still && !ending)elapsed+=Math.min(t-last,2000);
  last=t;
  const s=12*60+48+Math.floor(elapsed/1000);
  $('.timer').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
setInterval(clock,500);
function setButton(el,title,icon){
  el.title=title;
  el.setAttribute('aria-label',title);
  const glyph=$('use',el);
  if(glyph)glyph.setAttribute('href','#'+icon);
}
function soundState(on){
  musicOn=on;
  for(const b of soundButtons){
    const name=on?'Mute hold music':'Play hold music';
    setButton(b,b.matches('.music')?name:'On hold. '+name,on?'sound':'silent');
    b.setAttribute('aria-pressed',String(on));
  }
  if(!on){
    sound.pause();
    return;
  }
  sound.volume=.45;
  sound.play().catch(()=>soundState(false));
}
soundButtons.forEach(b=>b.addEventListener('click',()=>soundState(!musicOn)));
document.addEventListener('visibilitychange',()=>{if(document.hidden)soundState(false)});
soundState(false);

// Native scroll controls both parallax scenes, with no wheel or touch interception.
let width=0, height=0, extent=1, frame=0, x=0, y=0, tx=0, ty=0;
let sections=[], motionArt=[], lastNav='';
const intro=$('.copy'), nav=$('.topbar nav');
const links=$$('.topbar nav a');
const art=$$('.services, .photo, .closing');
const set=(key,n)=>stage.style.setProperty('--'+key,n.toFixed(4));
function measure(){
  const scroll=window.scrollY;
  width=stage.offsetWidth;
  height=stage.offsetHeight;
  extent=Math.max(1,track.offsetHeight-height);
  const gap=intro.offsetTop-intro.offsetHeight/2-nav.getBoundingClientRect().bottom;
  stage.style.setProperty('--lift-room',Math.max(0,gap-18)+'px');
  sections=links.map(link=>({link,start:$(link.hash).getBoundingClientRect().top+scroll}));
  motionArt=art.map(el=>{
    const r=el.getBoundingClientRect();
    return {el,mid:r.top+scroll+r.height/2,span:(r.height+height)/2};
  });
  requestDraw();
}
function updateCue(){
  $('.cue-label').textContent=ending?'Replay':still?'See the chat':'Scroll to hang up';
}
function draw(){
  frame=0;
  const scroll=window.scrollY;
  const p=clamp(scroll/extent);
  position=still?Number(p>=.5):p;
  const atEnd=position>=.59;
  const isCompact=scroll>extent*.91;
  body.classList.toggle('compact',isCompact);
  if(ending!==atEnd){
    ending=atEnd;
    body.classList.toggle('ending',ending);
    if(ending){
      demo.inert=false;
      if(opening.contains(document.activeElement))$('#solution').focus({preventScroll:true});
      soundState(false);
    }else{
      if(demo.contains(document.activeElement))cue.focus({preventScroll:true});
      opening.inert=false;
    }
    opening.inert=ending;
    demo.inert=!ending;
    updateCue();
    $('.music').hidden=ending;
    $('.tools .motion').hidden=!ending;
    $('.controls .motion').hidden=ending;
  }
  if(musicOn)sound.volume=.45*(1-smooth(position,.06,.58));
  if(still)x=y=tx=ty=0;
  x+=(tx-x)*.095; y+=(ty-y)*.095;
  set('x',x);set('y',y);
  set('p',position);
  set('fade',1-smooth(position,.13,.49));
  set('extra',smooth(position,.06,.65));
  set('reveal',smooth(position,.32,.61));
  set('enter',1-Math.pow(1-range(position,.325,.9),2.4));
  set('b1',smooth(position,.49,.71));
  set('b2',smooth(position,.61,.85));
  const active=sections.filter(s=>s.start<=scroll+height*.34).at(-1)?.link;
  if(lastNav!==active){
    links.forEach(link=>{
      if(active===link)link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    });
    lastNav=active;
  }
  for(const layer of motionArt){
    const fraction=Math.max(-1,Math.min(1,(scroll+height/2-layer.mid)/layer.span));
    layer.el.style.setProperty('--travel',still?0:fraction.toFixed(4));
  }
  if(Math.abs(tx-x)+Math.abs(ty-y)>.006)requestDraw();
}
function requestDraw(){if(!frame)frame=requestAnimationFrame(draw)}
function setMotion(paused){
  const before=extent, y=window.scrollY;
  still=paused;
  root.classList.toggle('still',paused);
  body.classList.toggle('can-move',!paused);
  motionButtons.forEach(b=>setButton(b,paused?'Enable motion':'Pause motion',paused?'play':'pause'));
  updateCue();
  measure();
  if(before>1 && before!==extent){
    const top=y>=before?y+extent-before:y*extent/before;
    window.scrollTo({top,behavior:'instant'});
  }
  requestDraw();
}
motionButtons.forEach(b=>b.addEventListener('click',()=>setMotion(!still)));
preferStill.addEventListener('change',e=>setMotion(e.matches));
window.addEventListener('scroll',requestDraw,{passive:true});
window.addEventListener('resize',measure,{passive:true});
window.addEventListener('pageshow',measure);
new ResizeObserver(measure).observe(body);
new ResizeObserver(measure).observe(stage);
document.fonts.ready.then(measure);
stage.addEventListener('pointermove',e=>{
  if(still || e.pointerType!=='mouse'|| !fine.matches || !menu.hidden || window.scrollY>extent+height*.3)return;
  tx=2*e.clientX/width-1;
  ty=2*e.clientY/height-1;
  requestDraw();
},{passive:true});
stage.addEventListener('pointerleave',()=>{tx=ty=0;requestDraw()});

// Section and example links also work when the current URL already has the hash.
let focusTarget=null;
function land(){
  if(!focusTarget)return;
  const dest=focusTarget;
  focusTarget=null;
  if(dest==='#chat' && ending)$('#solution').focus({preventScroll:true});
  else if(dest==='#top')$('.wordmark').focus({preventScroll:true});
  else $('h2',$(dest))?.focus({preventScroll:true});
}
function go(hash,service){
  if(service)selectExample(service);
  if(hash==='#top'){
    elapsed=0;
    last=performance.now();
    clock();
    selectExample('refill');
    if(sound.readyState)sound.currentTime=0;
  }
  if(location.hash!==hash)history.pushState(null,'',hash);
  measure();
  const dest=hash==='#chat'?extent:hash==='#top'?0:$(hash).getBoundingClientRect().top+window.scrollY-parseFloat(getComputedStyle($(hash)).scrollMarginTop);
  focusTarget=hash;
  const close=Math.abs(dest-window.scrollY)<3;
  window.scrollTo({top:dest,behavior:still?'instant':'smooth'});
  if(close||still)requestAnimationFrame(()=>{draw();land()});
}
$$('a[href^="#"]').forEach(link=>link.addEventListener('click',e=>{
  if(e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)return;
  e.preventDefault();
  go(link.hash,link.dataset.service);
}));
cue.addEventListener('click',()=>go(ending?'#top':'#chat',ending?null:'refill'));
window.addEventListener('scrollend',()=>requestAnimationFrame(land));
$$('details').forEach(d=>d.addEventListener('toggle',measure));
setMotion(still);
measure();
draw();


const draft=$('#draft');
$('#composer').addEventListener('submit',event=>{
  event.preventDefault();
  const message=draft.value.trim();
  draft.blur();
  draft.value='';
  if(!message){
    go('#chat','refill');
    return;
  }
  selectExample('questions');
  log.replaceChildren();
  bubble('mine',message);
  bubble('reply','In a live chat, your pharmacist’s reply would appear here.');
  $('.hint').textContent='Demo only. Nothing was sent.';
  options.replaceChildren();
  option('Start over',()=>go('#top'));
  option('See example',()=>selectExample('questions',true),'reset');
  go('#chat');
});

const feedbackForm=$('#feedback-form');
const suggestion=$('#suggestion');
const feedbackStatus=$('#feedback-status');
feedbackForm.addEventListener('input',()=>{
  suggestion.setCustomValidity('');
  feedbackStatus.textContent='';
});
feedbackForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=$('button',feedbackForm);
  if(button.disabled)return;
  const message=suggestion.value.trim();
  if(!message){
    suggestion.setCustomValidity('Please enter a message.');
    suggestion.reportValidity();
    return;
  }
  const email=$('#reply-email');
  button.disabled=suggestion.readOnly=email.readOnly=true;
  button.textContent='Sending…';
  feedbackStatus.textContent='';
  try{
    const result=await fetch(feedbackForm.action,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({message,email:email.value.trim()})
    });
    if(!result.ok || !(await result.json()).ok)throw Error('Unable to save');
    feedbackForm.reset();
    feedbackStatus.textContent='Thank you. We received your feedback.';
  }catch{
    feedbackStatus.textContent='We couldn’t send your feedback. Your draft is still here. Please try again.';
  }finally{
    button.disabled=suggestion.readOnly=email.readOnly=false;
    button.textContent='Send feedback';
  }
});
