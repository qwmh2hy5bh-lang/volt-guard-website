// One source of coverage decisions for both Volt and the map. No postcode leaves this device.
export const categories = ['West & NW London', 'Wider London', 'Planned work'];
const normalise = s => s.toUpperCase().replace(/[\s.'’–-]/g,'').replaceAll('&','AND');
const districtPattern = /\b([A-Z]{1,2}\d[\dA-Z]?)(?:\s?\d[A-Z]{2})?\b/i;
const aliases = {
  RUISLIPMANOR:'Ruislip', SOUTHRUISLIP:'Ruislip', PINNERGREEN:'Pinner',
  EASTCOTE:'Hillingdon'
};
let ready;
export function loadCoverage() {
  const read = async file => {
    const response = await fetch('/assets/' + file + '.json');
    if (!response.ok) throw Error('Coverage data unavailable');
    return response.json();
  };
  return ready ||= Promise.all([read('areas'),read('places')])
    .then(([{areas}, {towns,districts}]) => createLookup(areas,towns,districts))
    .catch(error => { ready = null; throw error; });
}

export function createLookup(areas, towns, districts) {
  const names = new Map(), codes = new Map(), centroids = new Map();
  for (const [label, zone, x, y] of areas) {
    if (zone > 2) continue;
    const place = { label, zone, x, y };
    centroids.set(label,place);
    names.set(normalise(label),place);
  }
  for (const [label,list] of Object.entries(districts)) {
    for (const code of list.split(' ')) codes.set(code, centroids.get(label));
  }
  for (const [label,area,lon,lat,list] of towns) {
    const zone = centroids.get(area)?.zone;
    if (zone == null) continue;
    const place = {label,zone,x:(lon+.128)*694,y:(51.507-lat)*1112};
    names.set(normalise(label),place);
    for (const code of list.split(' ')) if (code) codes.set(code,place);
  }
  names.set('BERKSHIRE',{label:'Berkshire',zone:2,x:-645,y:65});
  names.set('MIDDLESEX',{label:'Middlesex',zone:2,detail:'Confirm the district'});
  const primary = {label:'Primary response area', zone:0, detail:'Confirm the district'};
  for (const key of ['WESTLONDON','NORTHWESTLONDON','NWLONDON','WESTANDNWLONDON','WESTANDNORTHWESTLONDON']) names.set(key,primary);
  for (const [key, name] of Object.entries(aliases)) {
    names.set(key, names.get(normalise(name)));
  }
  function match(text) {
    const key = normalise(text.trim());
    if (names.has(key)) return names.get(key);
    const found = key.match(/^([A-Z]{1,2}\d[\dA-Z]?)(?:\d[A-Z]{2})?$/);
    if (!found) return null;
    const code = found[1];
    const place = codes.get(code) || codes.get(code.replace(/^(EC\d|W1|WC\d|SW1|N1)[A-Z]$/,'$1'));
    return place ? {...place, code} : null;
  }
  // Only accept known locations. A longer town takes precedence over its suffix.
  const ordered = [...new Set([...areas, ...towns].map(row => row[0])
    .concat(['West London','North West London','West and NW London','NW London','Middlesex','Berkshire','Ruislip Manor','South Ruislip','Eastcote','Pinner Green']))]
    .sort((a,b) => b.length - a.length)
    .map(label => [new RegExp('\\b' + label.replaceAll(' and ',' (?:and|&) ') + '\\b','i'),label]);
  function inMessage(text) {
    const postcode = text.match(districtPattern);
    if (postcode) return match(postcode[0]);
    const hit = ordered.find(([re])=>re.test(text));
    return hit ? match(hit[1]) : null;
  }
  return {areas,match,inMessage};
}
export function zoneMessage(p) {
  if (!p) return 'Please call to confirm this location.';
  return [p.code, p.label, categories[p.zone], p.detail].filter(Boolean).join(' · ');
}
