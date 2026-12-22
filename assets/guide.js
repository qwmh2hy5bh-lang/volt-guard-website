'use strict';
function guide() {
  segmented('#guide-tabs',i=>{one('#protection').hidden=i===1;one('#quantities').hidden=i===0});
  const v=one('#volts'),r=one('#ohms');
  v.oninput=r.oninput=()=>{
    const current=+v.value/+r.value;
    const fmt=n=>Number(n.toPrecision(6)).toLocaleString('en-GB',{maximumSignificantDigits:6});
    one('#ohm-result').textContent=v.value!==''&&v.validity.valid&&r.validity.valid&&+r.value>0&&Number.isFinite(current*v.value)?
      fmt(current)+' A · '+fmt(current*v.value)+' W':'Enter a valid voltage and resistance greater than zero.';
  };
  v.oninput();
}

guide();
