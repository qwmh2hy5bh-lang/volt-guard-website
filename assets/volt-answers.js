import {loadCoverage,zoneMessage} from './coverage.js';

// Text and links are local. The optional classifier may select a topic, never write a response.
const rates='Weekday £80 · Evening £105 · Weekend or bank holiday £110 · Night £135 per hour.\nEICR £135–£360 before additional circuits.\nEstimates exclude VAT by default. Select “Include VAT (20%)” for the inclusive estimate. Ask for a written household total.';
const answers = {
  welcome:['Welcome to VoltGuard Electrical. We can help with coverage, call-outs, prices and booking an electrician.'],
  rates:[rates,'See prices and calculate a cost','/#services'],
  area:['Enter a UK postcode district or town, such as HA4, Pinner or Watford. We cover West & NW London, wider London and planned work in surrounding counties.','View the coverage map','/#coverage'],
  qualifications:['Our qualifications\n• EAL Level 3 Electrotechnical Experienced Worker (603/5982/1)\n• EAL Level 3 Inspection, Testing & Certification (603/2625/6)\n• 18th Edition BS 7671:2018 Wiring Regulations (603/3298/0)\n\n£2M Public Liability Insured'],
  insurance:['VoltGuard Electrical holds £2M Public Liability Insurance. Please contact us to request evidence of cover.','Email info@volt-guard.co.uk','mailto:info@volt-guard.co.uk'],
  services:['We handle domestic, commercial and industrial electrical work, including 24/7 emergency call-outs, fault finding, consumer units, inspections, EV chargers, lighting, sockets, alarms and rewires.','See all eight services','/#services'],
  eicr:['We inspect and test the installation, explain the observations and issue an Electrical Installation Condition Report. Remedial work is quoted separately.','Explore the 13 EICR checks','/#eicr-scanner'],
  business:['We offer landlord EICRs, commercial maintenance and remedial work. Eligible agents and landlords can receive up to 10% off, agreed on the written quote.','Request a trade quote','/business/#quote'],
  council:['We support councils and housing associations with voids, repairs, inspection programmes, certificates and emergency call-outs.','Procurement enquiries','/councils/#quote'],
  insurer:['For insurers and loss adjusters we handle emergency make-safe work and diagnostics after floods, fires or storms, with itemised reinstatement quotes.','Request a claims assessment','/insurers/#quote'],
  ev:['We assess supply capacity, cable routes and charging demand for home and workplace EV chargers. Request a site-specific quote for installation.','Try the smart charging simulator','/#ev-simulator'],
  lighting:['We install lighting, sockets and switches. Share the number of fittings and whether any points need moving for a written quote.','View electrical services','/#services'],
  consumer:['We assess the existing installation before quoting for a consumer unit replacement, individual RCBOs or surge protection.','Compare protective devices','/#rcbo-simulator'],
  faults:['For repeated trips or power loss, call our 24/7 line on 07508 711874. We investigate the fault and explain repair options. Never keep resetting a tripping device.','Call 07508 711874','tel:+447508711874'],
  emergency:['For urgent electrical faults, call 07508 711874 at any hour to check attendance. In a fire or immediate emergency, leave the area and call 999.','Call 07508 711874','tel:+447508711874'],
  quote:['Tell us the site postcode, the work needed and any access arrangements in the quote form. Call us directly for urgent attendance.'],
  reviews:['4.9★ (11 Google reviews)','Read about our reviews','/review'],
  contact:['VoltGuard Electrical\n34 Pembroke Road, Ruislip, HA4 8BT\n07508 711874','Email info@volt-guard.co.uk','mailto:info@volt-guard.co.uk'],
  unknown:['Please request a written quote or call 07508 711874 so our team can confirm that for you.','Email info@volt-guard.co.uk','mailto:info@volt-guard.co.uk']
};
export function reply(topic) {
  return Object.hasOwn(answers, topic) ? answers[topic] : answers.unknown;
}

const classifierTopics = ['services','eicr','area','business','council','insurer','ev','lighting','consumer','contact','quote','reviews','unknown'];
async function classify(message,endpoint) {
  if (!endpoint || !/^\/(?!\/)/.test(endpoint)) return 'unknown';
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),2400);
  try {
    const url = new URL(endpoint,location.origin);
    if (url.origin!==location.origin) return 'unknown';
    const result=await fetch(url,{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
      signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({message})});
    if (!result.ok) return 'unknown';
    const {intent}=await result.json();
    return classifierTopics.includes(intent)?intent:'unknown';
  } catch {return 'unknown'} finally {clearTimeout(timer)}
}

export async function respond(message,checking=false,endpoint='') {
  const q=message.trim().toLowerCase().replace(/\s+/g,' ');
  if (/^(hello|hi|hey|help|good (morning|afternoon|evening))[!.? ]*$/.test(q)) return reply('welcome');
  const price=/\b(how much|costs?|prices?|pricing|rates?|fees?|charge|vat|hourly|per hour|charges)\b/.test(q);
  if (/\b(immediate danger|on fire|smoke coming|burning smell|electric shock|sparking)\b/.test(q)) return reply('emergency');
  if (/\b(insurers?|loss adjusters?|claims?|flood\w*|storm damage)\b/.test(q))return reply('insurer');
  if (/\b(public liability|insured|insurance)\b/.test(q)) return reply('insurance');
  if (/\b(accredit\w*|registered|registration|approved|membership|licen[cs]\w*|scheme|guarantee\w*|warranty)\b/.test(q)) return reply('unknown');
  if (/\b(qualif\w*|certifications?|certified|credentials?|training|eal|18th edition|bs ?7671)\b|603\/(5982\/1|2625\/6|3298\/0)/.test(q)) return reply('qualifications');
  if (/\b(rating|stars?|reviews?|feedback)\b/.test(q)) return reply('reviews');
  if (/\b(address|located|based|contact|email|e-mail|phone|telephone|number|office|whatsapp)\b/.test(q)) return reply('contact');
  const areaQuery = /\b(post\s?codes?|areas?|coverage|cover|locations?|districts?|serve|travel to|come to|work in|available in|visit)\b/.test(q);
  const postcode = /\b[a-z]{1,2}\d[\da-z]?(?:\s?\d[a-z]{2})?\b/.test(q);
  if (!price && (areaQuery||postcode||checking||q.split(' ').length<=5)) {
    try {
      const lookup=await loadCoverage();
      const place=lookup.match(q.replace(/[?!.,]+$/,''))||((areaQuery||postcode||checking) && lookup.inMessage(q));
      if (place) {
        const note=place.detail?'Please share your postcode for a closer match.':place.zone===2?'Planned visits by arrangement.':place.zone===0?'Our primary response area.':'London call-outs are available.';
        return [zoneMessage(place)+'. '+note+' Call 07508 711874 to confirm availability.','Explore coverage','/#coverage'];
      }
    } catch {
      if(areaQuery||postcode||checking) return reply('unknown');
    }
    if (postcode||/\b(cover|serve|visit|work in|travel to|come to)\s+(?!areas?\b)\w+/.test(q)) {
      return ['Please call 07508 711874 to confirm this location. A postcode district can help us narrow it down.','See areas we cover','/areas'];
    }
    if (areaQuery) return reply('area');
  }
  if (price) {
    if (/\b(install\w*|replace\w*|rewir\w*|ev|charger|fitting|shower|consumer unit|fuse ?board|new socket)\b/.test(q)) return reply('unknown');
    if (/\b(rates?|vat|eicrs?|pricing|prices|hourly|per hour|hours?|labour|call[ -]?outs?|inspection|weekend|evening|night|weekday|emergenc\w*|electrician|fault finding|bank holiday)\b/.test(q)||/^(what do you charge|how much do you charge|how much|cost|price|fees?)\??$/.test(q))return reply('rates');
    return reply('unknown');
  }
  if (/\b(urgent|emergenc\w*|24\/7|call[ -]?outs?|availability|opening hours|open now|how soon)\b/.test(q))return reply('emergency');
  if (/\b(trip\w*|fault\w*|no power|power (cut|loss|outage))\b/.test(q))return reply('faults');
  if (/\b(councils?|housing associations?|voids?)\b/.test(q))return reply('council');
  if (/\b(landlords?|business\w*|agents?|hmos?|discount\w*|portfolio)\b/.test(q))return reply('business');
  if (/\b(eicrs?|testing|reports?|inspection\w*)\b/.test(q))return reply('eicr');
  if (/\b(ev|chargers?|charging|chargepoints?)\b/.test(q))return reply('ev');
  if (/\b(rcbo\w*|consumer units?|fuse ?boards?|rcd|spd)\b/.test(q))return reply('consumer');
  if (/\b(lighting|lights?|sockets?|switches)\b/.test(q))return reply('lighting');
  if (/\b(services|commercial|industrial|domestic|rewir\w*|alarms?|what do you do|electrical work)\b/.test(q)||q==='service')return reply('services');
  if (/\b(quotes?|quotation|book\w*|estimate)\b/.test(q))return reply('quote');
  if (checking||postcode||areaQuery) return reply('unknown');
  return reply(await classify(message,endpoint));
}
