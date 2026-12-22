'use strict';
const one = (s, root = document) => root.querySelector(s);
const all = (s, root = document) => Array.from(root.querySelectorAll(s));
const menu = one('#menu'), drawer = one('#explore');
menu.onclick = () => {
  drawer.showModal();
  menu.setAttribute('aria-expanded', 'true');
};
drawer.addEventListener('click', e => {
  if (e.target === drawer || e.target.closest('a,button')) drawer.close();
});
drawer.onclose = () => menu.setAttribute('aria-expanded', 'false');

// Segmented control helper. Keyboard activation is handled by native buttons.
function segmented(selector, apply, init = true) {
  const buttons = all(selector + ' button');
  const pick = i => {
    buttons.forEach((b,j) => b.setAttribute('aria-pressed',i===j));
    apply(i);
  };
  buttons.forEach((b,i) => b.onclick = () => pick(i));
  if (init) pick(buttons.findIndex(b => b.getAttribute('aria-pressed') === 'true'));
  return pick;
}


// Let the original skyline show through when at the top of the homepage.
const masthead = one('header');
const contrast = () => masthead.classList.toggle('scrolled', window.scrollY > 6);
contrast();
window.addEventListener('scroll',contrast,{passive:true});
window.addEventListener('pageshow',contrast);
if(location.hash==='#electrical-guide' && document.body.classList.contains('home')){
  location.replace('/reference-guide/');
}
