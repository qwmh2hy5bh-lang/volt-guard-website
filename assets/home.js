'use strict';
const ticker = one('.ticker');
one('button', ticker).onclick = e => {
  const paused = ticker.classList.toggle('paused');
  e.currentTarget.setAttribute('aria-label', (paused ? 'Resume' : 'Pause') + ' scrolling messages');
};

function distribution() {
  const breakers = all('.breaker');
  const routes = all('[data-line]');
  const buttons = all('[data-circuit]');
  const energised = breakers.map(() => true);
  const supply = one('#main-switch');
  const phases = all('.balance div');
  const history = [];
  let master = true, mode = 0, total = 0, energy = 0, last = Date.now();
  const londonDay = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London'});
  const day = time => londonDay.format(time);
  function measure() {
    const now = Date.now();
    if (day(now) !== day(last)) energy = 0;
    else energy += Math.max(0, now-last) / 3600000 * total;
    last = now;
    one('#today').textContent = energy.toFixed(3) + ' kWh';
  }
  function graph() {
    const points = history.map((kw,i) => (250-(history.length-i-1)*250/30).toFixed(2) + ' ' + (74-kw*3).toFixed(2));
    one('#trace-line').setAttribute('d', 'M'+points.join(' L'));
    const left=250-(history.length-1)*250/30;
    one('#area').setAttribute('d','M'+left+' 76 L'+points.join(' L')+' L250 76Z');
  }
  function update() {
    measure();
    const currents=[0,0,0], amps=mode===1?63:100;
    total=0;
    breakers.forEach((b,i) => {
      const phase=mode ? Number(b.dataset.phase)-1 : 0;
      const on=master && energised[i], power=on?Number(b.dataset.power):0;
      const current=power/(0.23*0.98);
      currents[phase]+=current;
      total+=power;
      one('b',b).textContent=on?current.toFixed(1)+' A':'Off';
      one('.line-name',b).textContent=mode?'L'+(phase+1):'L';
      routes[i].classList.toggle('off',!on);
      routes[i].dataset.phase=phase;
      buttons.filter(el=>+el.dataset.circuit===i).forEach(el=>{
        el.setAttribute('aria-pressed',on);
        el.disabled=!master;
      });
    });
    one('.house').classList.toggle('unlit',!master||!energised[0]);
    supply.textContent=master?'Main on':'Main off';
    for (const el of [supply,one('.mainpoint')]) el.setAttribute('aria-pressed',master);
    one('#total-kw').textContent=total.toFixed(2)+' kW';
    one('#pf').textContent=total?'0.98':'—';
    const high=currents.some(n=>n>amps);
    const count=master?energised.filter(Boolean).length:0;
    one('.status').textContent=!master?'Supply off':high?'Above the supply rating':'Simulation · '+count+' of 6 circuits on';
    one('#health').textContent=high?'Reduce the simulated demand':(count===6?'All circuits OK':(6-count)+' switched off · no simulated faults');
    phases.forEach((row,i)=>{
      row.hidden=!mode && i!==0;
      one('span',row).textContent=mode?'L'+(i+1):'L';
      one('meter',row).max=amps;
      one('meter',row).value=currents[i];
      one('b',row).textContent=currents[i].toFixed(1)+' A';
    });
    if (!history.length) history.push(total,total);
    history[history.length-1]=total;
    graph();
  }
  buttons.forEach(b=>b.onclick=()=>{
    const i=+b.dataset.circuit;
    energised[i]=!energised[i];
    update();
  });
  supply.onclick=one('.mainpoint').onclick=()=>{master=!master;update()};
  segmented('#supply', i=>{
    mode=i;
    const colours=i?['Brown · L1','Black · L2','Grey · L3']:['Brown · Live (L)'];
    colours.push('Blue · Neutral (N)', 'Green/yellow · Earth '+(i?'(PE)':'(CPC/PE)'));
    one('#legend').innerHTML=colours.map(t=>'<span>'+t+'</span>').join('');
    update();
  });
  setInterval(()=>{
    measure();
    if(history.length>=31)history.shift();
    history.push(total);
    if (!document.hidden) graph();
  },2000);
}

function consumerUnit() {
  const mods=all('.module'), keys=all('#faults button');
  const names=mods.map(b=>one('strong',b).textContent);
  let old=false, live=true, off=new Set(), event=-1;
  function render() {
    const tripped = event===0?[4]:event===1?(old?[2,3,4]:[3]):[];
    const labels=old?['AC isolator','Groups','RCD A','RCD A','RCD A','RCD B','RCD B']:['Isolator','Surge','RCBO','RCBO','RCBO','RCBO','RCBO'];
    one('#rail-info').textContent=old?'Two shared RCDs + individual MCBs':'Individual 30 mA RCBOs + Type 2 SPD';
    one('strong',mods[1]).textContent=old?'Shared':'Type 2';
    one('span',mods[1]).textContent=old?'RCDs':'SPD';
    mods.forEach((m,i)=>{
      const trip=tripped.includes(i), on=live && !off.has(i) && !trip;
      one('small',m).textContent=labels[i];
      one('b',m).textContent=!live?'OFF':i===1?(old?(event===1?'A TRIP':'A + B'):event===2?'LIMIT':'OK'):trip?'TRIP':on?'ON':'OFF';
      m.classList.toggle('trip',live&&trip);
      m.classList.toggle('off',!on);
      if(i!==1){
        m.setAttribute('aria-pressed',on);
        m.disabled=i>1 && (!live || trip);
        if(i>1) one('small',m).textContent=old?'MCB · '+labels[i]:labels[i];
      }
    });
    keys.forEach((b,i)=>{b.disabled=i<3&&!live;if(i<3)b.setAttribute('aria-pressed',event===i)});
    let title='Supply connected', info=old?'Lights, sockets and cooker share RCD A. Shower and EV share RCD B. Each circuit also has an MCB.':'Each RCBO protects one circuit. The SPD limits transient voltage spikes.';
    if(off.size) {title='Circuits switched off';info=Array.from(off).map(i=>names[i]).join(', ')+' switched off manually. The other circuits stay on.'}
    if(event===0){title='Cooker overload';info='Sustained excess current trips the cooker '+(old?'MCB':'RCBO')+'. Other circuits stay on. A shared RCD alone does not protect against overload.'}
    if(event===1){
      title=old?'Three circuits lose power':'Only the sockets trip';
      info=old?'Leakage on the socket circuit trips shared RCD A. Lights, sockets and cooker go off together. RCD B stays on.':'The socket RCBO detects residual current and disconnects that circuit. Lights, cooker, shower and charging remain available.';
    }
    if(event===2){
      title=old?'No SPD on this board':'Voltage spike limited';
      info=old?'The shared RCDs and MCBs do not provide dedicated surge protection. Equipment may be exposed to the spike.':'The Type 2 SPD diverts surge current and limits the voltage across equipment. No RCBO trip is assumed in this example.';
    }
    if(event>=0 && off.size) info='Manually switched off: '+Array.from(off).map(j=>names[j]).join(', ')+'. The simulated fault remains selected.';
    if(event>=0) info+=' Reset all to return to normal.';
    if(!live){title='Main switch off';info='All five outgoing circuits are off. The incoming side may still be live.'}
    one('#event-title').textContent=title;one('#event-info').textContent=info;
  }
  mods[0].onclick=()=>{live=!live;render()};
  mods.forEach((m,i)=>{if(i>1)m.onclick=()=>{
    off.has(i)?off.delete(i):off.add(i);
    render();
  }});
  keys.forEach((b,i)=>b.onclick=()=>{live=true;off.clear();event=i===3?-1:i;render()});
  segmented('#board-mode',i=>{old=i===1;off.clear();render()});
}

function charging() {
  let fuse;
  const loads=all('.loads button'), active=b=>b.getAttribute('aria-pressed')==='true';
  function update() {
    const home=loads.slice(0,-1).reduce((n,b)=>n+(active(b)?+b.dataset.kw:0),0);
    const request=active(loads[4]), spare=fuse-home/0.23;
    const ev=!request||spare<6?0:Math.min(7,spare*.23);
    const amps=(home+ev)/.23;
    const states=spare<0?['House load exceeds the limit','Even with charging stopped, the home alone exceeds the selected rating. Reduce the simulated household loads.']:
      !request?['Charging switched off','The available capacity is shared by household appliances.']:
      !ev?['Charging paused','Less than 6 A remains. Switch off an appliance to free up capacity.']:
      ev<7?['Charging reduced','The controller holds import at the selected limit by reducing charging power.']:
      ['Full-speed charging','There is enough capacity for the full 7 kW charge.'];
    one('#home-kw').textContent=home.toFixed(1)+' kW';
    one('#charge-kw').textContent=ev.toFixed(2)+' kW';
    one('#grid-amps').textContent=amps.toFixed(1)+' A';
    one('#fuse-label').textContent='of '+fuse+' A · grid import';
    one('#amp-arc').style.strokeDasharray=Math.min(amps/fuse*100,100)+' 100';
    one('#amp-arc').style.stroke=spare<0?'#ff975d':'';
    one('.flow').classList.toggle('idle',!ev);
    one('.flow').style.setProperty('--speed',(1.7-ev*.16)+'s');
    one('#charge-status').textContent=states[0];
    one('#charge-info').textContent=states[1];
  }
  loads.forEach(b=>b.onclick=()=>{b.setAttribute('aria-pressed',!active(b));update()});
  segmented('#fuse',i=>{fuse=[60,80,100][i];update()});
}

function inspection() {
  const steps=all('.steps button'), seen=new Set();
  let i=0;
  function choose(j) {
    i=(j+steps.length)%steps.length;
    seen.add(i);
    steps.forEach((b,n)=>b.setAttribute('aria-pressed',n===i));
    one('.scan-copy h3').textContent=steps[i].lastChild.textContent;
    one('.scan-copy p').textContent=steps[i].dataset.info;
    one('#scan-count').textContent=(i+1)+' / 13 · '+seen.size+' viewed';
    one('.instrument').style.setProperty('--step',(i+1)/13);
  }
  steps.forEach((b,j)=>b.onclick=()=>{
    choose(j);
    if(one('.scan-control').getBoundingClientRect().top<0)one('.scan-control').scrollIntoView({block:'start'});
  });
  one('.scan-control .btn').onclick=one('.forward-step').onclick=()=>choose(i+1);
  one('.scan-control .square').onclick=one('.back-step').onclick=()=>choose(i-1);
  choose(0);
}

function energyMeter() {
  const fields=all('#energy-calculator input'), [watts,minutes,rate,days]=fields;
  const money=n=>'£'+n.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
  let period=1, saved=null;
  function update() {
    const [w,t,r,d]=fields.map(f=>f.valueAsNumber);
    one('#duration').textContent=Math.floor(t/60)+'h '+t%60+'m';
    one('#time-ring').style.strokeDasharray=t/14.4+' 100';
    one('#cost-label').textContent=['Active day','Monthly cost','Annual cost'][period];
    const valid=fields.every(f=>f.value!=='' && f.validity.valid);
    one('#compare').disabled=!valid;
    if(!valid) {
      one('#cost').textContent='—';one('#kwh').textContent='Check values';
      one('#saving').textContent='Enter positive power and 1–31 days. Rates start at zero.';
      one('#comparison').textContent='';
      return;
    }
    const kwh=w/1000*(t/60)*[1,d,Math.min(365,d*12)][period], cost=kwh*r/100;
    one('#cost').textContent=money(cost);
    one('#cost').style.setProperty('--digits',money(cost).length);
    one('#kwh').textContent=Number(kwh.toFixed(4))+' kWh';
    one('#saving').textContent=t?'Using this for '+Math.min(15,t)+' fewer minutes per active day saves '+money(cost*Math.min(15,t)/t)+' over this period.':'No usage selected.';
    if(saved) {
      const a=saved[period], diff=cost-a;
      one('#comparison').textContent='Scenario A '+money(a)+' · '+(Math.abs(diff)<.005?'Same cost':money(Math.abs(diff))+(diff<0?' less':' more')+' now');
    }
    return [1,d,Math.min(365,d*12)].map(n=>n*w*t*r/6000000);
  }
  fields.forEach(f=>f.oninput=update);
  [watts,minutes].forEach(f=>f.addEventListener('input',()=>all('#devices button').forEach(b=>b.setAttribute('aria-pressed',false))));
  segmented('#period',i=>{period=i;update()});
  segmented('#devices',i=>{
    const [w,t]=[[60,300],[2000,120],[7000,180],[100,240],[3000,15],[2400,45]][i];
    watts.value=w;minutes.value=t;update();
  });
  all('.hours button').forEach((b,i)=>b.onclick=()=>{minutes.value=Number(minutes.value)+(i?15:-15);minutes.dispatchEvent(new Event('input'))});
  one('#compare').onclick=()=>{saved=update();one('#compare').textContent='Replace scenario A';update()};
}
function pricing() {
  const tax=one('#vat'), service=one('#work'), list=all('.service-list details');
  const extra=one('#extras'), period=one('#slot'), size=one('#size');
  const amount=n=>'£'+(n*(tax.checked?1.2:1)).toLocaleString('en-GB',{minimumFractionDigits:(n*(tax.checked?1.2:1))%1?2:0,maximumFractionDigits:2});
  let summary='';
  function update(){
    const i=service.selectedIndex, report=i===1, survey=i>=2 && i<=4;
    const basis=tax.checked?' inc VAT':' ex VAT';
    one('#hourly').hidden=survey||report;
    one('#inspection').hidden=!report;
    one('#tax-label').hidden=survey;
    const prices=[80,105,110,135], times=['Weekday','Evening','Weekend / bank holiday','Night'];
    const tiers=[135,180,225,270,315,360,360], fee=size.selectedIndex===6?27:22.5;
    one('#rates').textContent=times.map((n,j)=>n+' '+amount(prices[j])).join(' · ')+' per hour'+basis;
    one('#bands').textContent='EICR '+amount(135)+'–'+amount(360)+basis+' · '+amount(fee)+' per additional circuit';
    let price, note;
    const hrs=parseFloat(one('#hours').value);
    if(survey){
      price='Survey required';note='We quote for the scope and equipment after an assessment.';
    } else if(report){
      price=extra.value!==''&&extra.validity.valid?amount(tiers[size.selectedIndex]+fee*Number(extra.value))+basis:'Enter 0–200 whole circuits';
      note='Inspection and report only. Repairs are quoted separately.';
    } else {
      let total=prices[period.selectedIndex]*hrs;
      if(!period.selectedIndex && [4,8].includes(hrs))total=hrs===4?304:576;
      price=amount(total)+basis;
      note='Labour only. One hour minimum, then half-hour increments. Weekday block rates apply at four and eight hours. Parts cost extra.';
    }
    one('#price').textContent=price;
    one('#price-note').textContent=note;
    summary=survey?'':report?size.value+', '+extra.value+' extra circuits':period.value+', '+one('#hours').value;
  }
  function choose(i){
    if(i<0)return;
    service.selectedIndex=i;list[i].open=true;
    one('#helper').selectedIndex=i+1;
    update();
  }
  one('#helper').onchange=e=>choose(e.target.selectedIndex-1);
  list.forEach((d,i)=>d.ontoggle=()=>{if(d.open)choose(i)});
  service.onchange=()=>choose(service.selectedIndex);
  one('#estimate').oninput=update;
  one('#price-link').onclick=e=>{
    if(!one('#inspection').hidden && (!extra.value||!extra.validity.valid)){
      e.preventDefault();extra.focus();return;
    }
    one('#service').selectedIndex=service.selectedIndex+1;
    const details=one('#quote textarea');
    if(!details.value||details.value===details.dataset.auto) {
      details.dataset.auto=details.value=[service.value,summary,one('#price').textContent].filter(Boolean).join(' · ');
    }
  };
  function reset(){tax.checked=false;update()}
  window.addEventListener('pageshow',reset);
  reset();
}
distribution();
consumerUnit();
charging();
inspection();
energyMeter();
pricing();

const nearMap = new IntersectionObserver(entries => {
  if(entries.some(e=>e.isIntersecting)){
    nearMap.disconnect();
    import('/assets/map.js?v=2').catch(()=>one('#coverage-result').textContent='Map unavailable. See areas we cover or call us.');
  }
},{rootMargin:'700px'});
nearMap.observe(one('#coverage'));

