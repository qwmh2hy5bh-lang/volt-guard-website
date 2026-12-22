'use strict';
(() => {
  const form = document.querySelector('.enquiry');
  if (!form) return;
  const fields = form.elements;
  const value = key => fields.namedItem(key)?.value.trim() || '';
  const find = selector => form.querySelector(selector);
  const note = find('.form-note'), failure = find('.send-failure');
  const send = find('button[type=submit]'), urgent = find('.urgent-call');
  const camera = find('.camera'), photoNote = find('.photo-note');
  const slots = Array.from(form.querySelectorAll('.photo-slot'),container => ({
    container,input:container.querySelector('input'),preview:container.querySelector('img'),
    remove:container.querySelector('button'),image:null,busy:false
  }));
  const deliveryText = "Thanks, we've got your request. We'll be in touch soon.";
  let sending = false, finished = false, waiting = Promise.resolve();
  function subject(){
    fields.namedItem('subject').value = 'VoltGuard Quote — ' + value('name').replace(/[\r\n]/g,' ') +
      ' (' + value('postcode').toUpperCase() + ')';
  }
  function urgency(){
    urgent.hidden = value('urgency') !== 'Emergency';
  }
  function message(){
    return ['Quote enquiry',value('service'),value('urgency'),value('organisation'),value('reference'),
      value('details'),value('name'),value('postcode').toUpperCase(),value('phone'),value('email')]
      .filter(Boolean).join('\n');
  }
  function ready(){
    send.disabled = finished || sending || slots.some(slot=>slot.busy);
    camera.disabled = sending || slots.every(slot=>slot.image || slot.busy);
    for (const slot of slots) {
      slot.input.disabled = sending || slot.busy || !!slot.image;
      slot.remove.disabled = sending;
    }
  }
  function reject(text){
    note.textContent = '';
    failure.querySelector('p').textContent = text;
    failure.hidden = false;
    failure.scrollIntoView({block:'nearest'});
  }
  function discard(slot){
    if (slot.image) URL.revokeObjectURL(slot.preview.src);
    slot.preview.removeAttribute('src');
    slot.preview.hidden = slot.remove.hidden = true;
    slot.container.querySelector('.photo-placeholder').hidden = false;
    slot.input.value = '';
    slot.image = null;
  }
  function announcePhotos(){
    const total = slots.filter(s=>s.image).length;
    photoNote.textContent = total ? total + ' of 3 photos ready.' : '';
  }
  // Decode locally, one image at a time. Re-encoding also drops original filenames and EXIF.
  async function prepare(file) {
    if (!file.size || file.size > 42000000 ||
        !(/\.(heic|heif|jpe?g|png|webp|avif|gif)$/i.test(file.name) ||
          /^image\/(heic|heif|jpeg|png|webp|avif|gif)$/i.test(file.type))) throw Error();
    const source = new Image(), canvas = document.createElement('canvas');
    const url = URL.createObjectURL(file);
    try {
      source.src = url;
      await source.decode();
      const width=source.naturalWidth, height=source.naturalHeight;
      if(!width || !height || width*height>65000000)throw Error();
      let scale = Math.min(1,1920/Math.max(width,height));
      for (const quality of [.86,.79,.74,.68]) {
        canvas.width = Math.max(1,Math.round(width*scale));
        canvas.height = Math.max(1,Math.round(height*scale));
        const ctx=canvas.getContext('2d',{alpha:false});
        ctx.fillStyle='#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(source,0,0,canvas.width,canvas.height);
        const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if (blob?.size && blob.type==='image/jpeg' && blob.size<=1750000) return blob;
        scale*=.8;
      }
      throw Error();
    } finally {
      URL.revokeObjectURL(url);
      source.removeAttribute('src');
      canvas.width=canvas.height=1;
    }
  }
  async function preview(slot,file) {
    const number=slots.indexOf(slot)+1;
    try {
      slot.image=await prepare(file);
      slot.preview.src=URL.createObjectURL(slot.image);
      slot.preview.hidden=slot.remove.hidden=false;
      slot.container.querySelector('.photo-placeholder').hidden=true;
      announcePhotos();
    } catch {
      discard(slot);
      const heic=/\.(heic|heif)$/i.test(file.name)||/^image\/hei/i.test(file.type);
      photoNote.textContent='Photo '+number+' could not be used. '+
        (heic?'If this iPhone photo won’t open, export it as JPEG in Photos or Files and try again.':
         'Try a smaller JPEG or PNG, or send without this photo.');
    } finally {
      slot.busy=false;
      slot.container.removeAttribute('aria-busy');
      ready();
    }
  }
  for(const slot of slots) {
    const {input,remove}=slot;
    input.onchange=()=>{
      const file=input.files[0];
      input.value='';
      input.removeAttribute('capture');
      if(!file || sending || slot.image || slot.busy) return;
      slot.busy=true;
      slot.container.setAttribute('aria-busy','true');
      photoNote.textContent='Preparing photo…';
      ready();
      waiting=waiting.then(()=>preview(slot,file));
    };
    input.oncancel=()=>input.removeAttribute('capture');
    input.addEventListener('click',e=>{
      if(e.isTrusted)input.removeAttribute('capture');
    });
    remove.onclick=()=>{
      discard(slot);
      ready();
      announcePhotos();
      input.focus({preventScroll:true});
    };
  }
  camera.hidden=!(navigator.maxTouchPoints || matchMedia('(pointer:coarse)').matches);
  camera.onclick=()=>{
    const slot=slots.find(s=>!s.image && !s.busy);
    if(!slot)return;
    slot.input.setAttribute('capture','environment');
    slot.input.click();
  };
  form.addEventListener('input',subject);
  fields.namedItem('urgency').addEventListener('change',urgency);
  window.addEventListener('pageshow',urgency);
  urgency();
  form.querySelectorAll('.message').forEach(button=>button.onclick=e=>{
    e.preventDefault();
    location.href='https://wa.me/447508711874?text='+encodeURIComponent(message());
  });
  document.querySelectorAll('[data-service]').forEach(a=>a.onclick=()=>{
    fields.namedItem('service').selectedIndex=Number(a.dataset.service)+1;
  });

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(sending || finished || send.disabled) return;
    subject();
    failure.hidden=true;
    // Netlify injects form-name during detection. A plain static mirror must never accept a POST.
    if (form.hasAttribute('data-netlify') || value('form-name')!==form.getAttribute('name')) {
      reject('This preview can’t send requests. Your details are still here. Please call or use WhatsApp.');
      return;
    }
    const data=new FormData(form);
    for(const slot of slots) {
      data.delete(slot.input.name);
      if(slot.image)data.append(slot.input.name,slot.image,slot.input.name+'.jpg');
    }
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),32000);
    sending=true;
    form.setAttribute('aria-busy','true');
    ready();
    note.textContent='Sending your request…';
    const lock=Array.from(form.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea,select,button.message'));
    lock.forEach(el=>el.disabled=true);
    try {
      // Measure the entire encoded request including multipart headers with ample headroom.
      const request=new Request(form.action,{method:'POST',body:data,signal:controller.signal,mode:'same-origin'});
      if ((await request.clone().arrayBuffer()).byteLength > 6500000) {
        reject('The request is too large. Remove a photo or choose a smaller one, then try again.');
        return;
      }
      const response=await fetch(request);
      const receiptPath = url => new URL(url).pathname.replace(/\/$/,'');
      if(!response.ok || receiptPath(response.url)!==receiptPath(form.action) ||
        !(await response.text()).includes('data-quote-receipt')) throw Error();
      finished=true;
      slots.forEach(discard);
      form.reset();
      for(const el of form.children)if(el!==note)el.hidden=true;
      note.classList.add('sent');
      note.textContent=deliveryText;
      note.focus();
    } catch {
      reject('We couldn’t confirm delivery. Your details and photos are still here. Please try again or contact us directly.');
    } finally {
      clearTimeout(timer);
      lock.forEach(el=>el.disabled=false);
      sending=false;
      form.removeAttribute('aria-busy');
      ready();
    }
  });
  ready();
})();
