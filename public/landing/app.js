'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

// A message typed here is carried into the chat in this browser tab only. It
// may be about someone's health, so it never goes in the web address. The chat
// reads it once and removes it: takeWebsiteMessage in src/lib/chat/pendingSend.ts.
function carry(text){
  try{
    sessionStorage.setItem('medixly.websiteMessage',JSON.stringify({at:Date.now(),text}));
  }catch{
    // Storage refused: the chat still opens, with an empty message box.
  }
}
const ask=$('#ask');
const askMessage=$('#ask-message');
ask.addEventListener('submit',event=>{
  event.preventDefault();
  const text=askMessage.value.trim();
  if(!text){
    askMessage.focus();
    return;
  }
  carry(text);
  askMessage.value='';
  location.assign(ask.action);
});
$$('[data-message]').forEach(link=>link.addEventListener('click',event=>{
  // A link opened in a new tab can't take the message along, so leave nothing behind.
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  carry(link.textContent.trim());
}));

// Services: one open at a time. The row that was tapped stays under the finger
// while the one above it closes.
const services=$$('.picks details');
const stage=$('.stage');
services.forEach(service=>$('summary',service).addEventListener('click',event=>{
  event.preventDefault();
  const row=event.currentTarget;
  const before=row.getBoundingClientRect().top;
  const open=!service.open;
  services.forEach(other=>{other.open=open&&other===service});
  if(open){
    const picture=$('img',service);
    stage.src=picture.src;
    stage.alt=picture.alt;
  }
  scrollBy({top:row.getBoundingClientRect().top-before,behavior:'instant'});
}));
// Fetch the other service pictures just before they can be asked for.
new IntersectionObserver((seen,watch)=>{
  if(!seen.some(s=>s.isIntersecting))return;
  $$('.picks img').forEach(img=>{img.loading='eager'});
  watch.disconnect();
},{rootMargin:'600px'}).observe($('#services'));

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
