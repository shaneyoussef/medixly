const notice=document.querySelector('#copied');
for(const button of document.querySelectorAll('[data-hex]')){
  button.addEventListener('click',async()=>{
    const hex=button.dataset.hex;
    try{
      await navigator.clipboard.writeText(hex);
      notice.textContent='Copied '+hex;
    }catch{
      const range=document.createRange();
      range.selectNodeContents(button.querySelector('span'));
      const selection=window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      notice.textContent='Selected '+hex+'. Use Copy to save it.';
    }
  });
}
