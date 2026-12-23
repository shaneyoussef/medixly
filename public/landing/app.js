'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Services: tap one to see its sample chat, then tap a reply. The words are in
// index.html. Nothing here is sent.
const picks = $$('[data-pick]');
const samples = $$('[data-sample]');
const stage = $('.samples');
function pick(key){
  picks.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pick===key)));
  for(const sample of samples){
    sample.hidden=sample.dataset.sample!==key;
    const talk=$('.talk',sample);
    talk.replaceChildren(...Array.from(talk.children).filter(el=>!el.matches('.added')));
    $('.replies',talk).hidden=false;
  }
  // On a phone the chat sits below the list, so bring it into view.
  if(stage.getBoundingClientRect().top>innerHeight*.55)
    stage.scrollIntoView({behavior:still.matches?'auto':'smooth',block:'start'});
}
picks.forEach(b=>b.addEventListener('click',()=>pick(b.dataset.pick)));
function speaker(name){
  const el=document.createElement('span');
  el.className='sr';
  el.textContent=name+': ';
  return el;
}
function say(talk,who,name,words){
  const p=document.createElement('p');
  p.className=who+' added';
  p.append(speaker(name),words);
  talk.append(p);
}
$$('[data-answer]').forEach(b=>b.addEventListener('click',()=>{
  const talk=b.closest('.talk');
  b.parentElement.hidden=true;
  say(talk,'you','You',b.textContent);
  say(talk,'them','Pharmacist',b.dataset.answer);
  talk.focus({preventScroll:true});
}));
// Fetch the other service pictures just before they can be asked for.
new IntersectionObserver((seen,watch)=>{
  if(!seen.some(s=>s.isIntersecting))return;
  $$('img',stage).forEach(img=>{img.loading='eager'});
  watch.disconnect();
},{rootMargin:'600px'}).observe($('#services'));

// The app demo: the patient app's own service list with prewritten chats.
// They never ask for personal details, anything typed gets a demo reply, and
// nothing is sent.
const examples = {
  refill: {
    app:'Refill prescription', summary:'Reorder medications you already take',
    question:'Can I refill my prescription?',
    answer:'Of course. Would you prefer pickup or delivery?',
    replies:[
      ['Pickup','I’ll check your refill and let you know when it’s ready.'],
      ['Delivery','I’ll check the delivery options for your area and reply here.']
    ]
  },
  new: {
    app:'Upload a prescription', summary:'A photo of a new medication or a renewal',
    question:'I have a new prescription. How do I send it?',
    answer:'Did your prescriber send it to us, or do you have a paper copy?',
    replies:[
      ['Sent to you','I’ll check whether we received it and let you know.'],
      ['Paper copy','You can share a photo in the app. We’ll let you know when we need the original.']
    ]
  },
  transfer: {
    app:'Transfer prescription', summary:'Move a prescription from another pharmacy',
    question:'Can I move my prescriptions here?',
    answer:'Would you like to transfer one prescription or all eligible prescriptions?',
    replies:[
      ['Just one','Let’s start with the name of your current pharmacy and the prescription you’d like to move.'],
      ['All eligible','I’ll check which prescriptions we can transfer with your current pharmacy.']
    ]
  },
  questions: {
    app:'Medication question', summary:'Ask about a new or existing medication',
    question:'Can we go over my new medication?',
    answer:'Of course. What would you like to start with?',
    replies:[
      ['The label','We can review the directions on the label together.'],
      ['My schedule','Let’s go through your usual routine and the directions from your prescriber.']
    ]
  },
  vaccine: {
    app:'Book a vaccine', summary:'Find a vaccine appointment that suits you',
    question:'Do you have any flu shot appointments?',
    answer:'I can check. Is there a day that usually works for you?',
    replies:[
      ['Weekday','Let me check the weekday schedule and send you some options.'],
      ['Weekend','I’ll check whether we have weekend appointments available.']
    ]
  },
  minor: {
    app:'Minor ailment', summary:'Choose a condition a pharmacist can assess',
    question:'Can I ask about seasonal allergies?',
    answer:'Yes. Are you looking for an assessment or do you have a medication question?',
    replies:[
      ['Assessment','I’ll ask a few questions to see whether we can assess you here.'],
      ['Medication','Let’s review what you’re taking and the question you have.']
    ]
  },
  video: {
    app:'Video consultation', summary:'Speak to a pharmacist by video',
    question:'Can we talk over video?',
    answer:'I can check our calendar. What time of day works for you?',
    replies:[
      ['Morning','I’ll send you our next morning openings here.'],
      ['Afternoon','I’ll check for an afternoon appointment and follow up in this chat.']
    ]
  },
  cost: {
    app:'Coverage and co-payment', summary:'Help with insurance and program coverage',
    question:'Can you check what my refill will cost?',
    answer:'Would you like a price before or after insurance?',
    replies:[
      ['Before','I’ll check the price without insurance and get back to you.'],
      ['After','I’ll check the coverage on file and let you know your share.']
    ]
  },
  shop: {
    app:'Everyday essentials', summary:'Check the pharmacy shelf before you go',
    question:'Do you have any digital thermometers?',
    answer:'I’ll check the shelf. Which kind are you looking for?',
    replies:[
      ['Oral','I’ll check our oral thermometers and send you the prices.'],
      ['Ear','Let me see which ear thermometers we have in stock.']
    ]
  }
};
const demo=$('#demo');
const log=$('.chat-log');
const options=$('.options');
const hint=$('.hint');
const menu=$('#service-menu');
const menuList=$('.menu-list');
const demoDraft=$('#demo-draft');
const menuButtons=$$('[data-open-services]');
let current='refill', menuOpener=menuButtons[1];
function bubble(who,message){
  const el=document.createElement('p');
  el.className='bubble '+who;
  el.append(speaker(who==='mine'?'You':'Pharmacist'),message);
  log.append(el);
  log.scrollTop=log.scrollHeight;
}
function option(label,onClick,className=''){
  const b=document.createElement('button');
  b.type='button';
  b.className=className;
  b.textContent=label;
  b.addEventListener('click',onClick);
  options.append(b);
}
function afterwards(message,label,again){
  hint.textContent=message;
  options.replaceChildren();
  option(label,again);
  option('Choose a service',openMenu,'reset');
}
function showExample(key,focus=false){
  const ex=examples[key];
  current=key;
  $$('button',menuList).forEach(b=>b.setAttribute('aria-current',String(b.dataset.id===key)));
  log.replaceChildren();
  bubble('mine',ex.question);
  bubble('reply',ex.answer);
  hint.textContent='Choose a sample reply';
  options.replaceChildren();
  for(const [label,response] of ex.replies){
    option(label,()=>{
      bubble('mine',label);
      bubble('reply',response);
      afterwards('Demo only. Nothing was sent.','Try again',()=>showExample(key,true));
      $('button',options).focus({preventScroll:true});
    });
  }
  if(focus)$('button',options).focus({preventScroll:true});
}
// While the service list covers the chat, the chat behind it can't be reached.
function setMenu(open){
  menu.hidden=!open;
  Array.from(demo.children).forEach(el=>{if(el!==menu)el.inert=open});
  menuButtons.forEach(b=>b.setAttribute('aria-expanded',String(open)));
}
function openMenu(event){
  menuOpener=menuButtons.includes(event.currentTarget)?event.currentTarget:menuButtons[1];
  setMenu(true);
  menu.scrollTop=0;
  ($('button[aria-current=true]',menuList)||$('button',menuList)).focus({preventScroll:true});
}
function closeMenu(){
  setMenu(false);
  menuOpener.focus({preventScroll:true});
}
['refill','new','transfer','questions','vaccine','minor','video','cost','shop'].forEach((key,i)=>{
  const li=document.createElement('li');
  li.innerHTML='<button type="button"><span class="num"></span><span><strong></strong><small></small></span><svg class="icon" aria-hidden="true"><use href="#i-next"/></svg></button>';
  const b=$('button',li);
  b.dataset.id=key;
  $('.num',b).textContent=String(i+1).padStart(2,'0');
  $('strong',b).textContent=examples[key].app;
  $('small',b).textContent=examples[key].summary;
  b.addEventListener('click',()=>{setMenu(false);showExample(key,true)});
  menuList.append(li);
});
menuButtons.forEach(b=>b.addEventListener('click',openMenu));
$('#menu-close').addEventListener('click',closeMenu);
$('#demo-composer').addEventListener('submit',event=>{
  event.preventDefault();
  const message=demoDraft.value.trim();
  demoDraft.value='';
  if(!message)return;
  bubble('mine',message);
  bubble('reply','This is a demo, so nothing was sent. In the app, your pharmacist replies right here.');
  afterwards('Want to see more?','Start over',()=>showExample(current,true));
});
// Keep the message field above a phone's keyboard.
function fitDemo(){
  if(demo.open && window.visualViewport)demo.style.setProperty('--vvh',visualViewport.height+'px');
}
window.visualViewport?.addEventListener('resize',fitDemo);
$('#open-demo').addEventListener('click',()=>{
  setMenu(false);
  demo.showModal();
  fitDemo();
  showExample(current);
  $('#close-demo').focus({preventScroll:true});
});
$('#close-demo').addEventListener('click',()=>demo.close());
demo.addEventListener('click',event=>{
  // A click on the page behind the phone closes it.
  if(event.target!==demo)return;
  const r=demo.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)demo.close();
});
demo.addEventListener('cancel',event=>{
  // Escape closes the service list first, then the demo.
  if(menu.hidden)return;
  event.preventDefault();
  closeMenu();
});

// Feedback goes to /api/feedback, which stores it in the database.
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
