const get=id=>document.getElementById(id)
const check=get('recheck')
if(check){
 let checked=false
 check.hidden=false
 check.onclick=()=>{
  checked=!checked
  get('groupA').textContent=get('countA').textContent=checked?'6 of 12':'5 of 12'
  get('countA').value=checked?6:5
  get('effect').textContent=checked?'Four missing outcomes were verified. Two remain unknown. The gap fell to 8.3 points. Better documentation alone changed the comparison. We still cannot tell whether the new step helped.':'Six outcomes are unknown. The observed gap is 16.7 percentage points.'
  check.textContent=checked?'Show the original comparison':'Recheck the missing evidence'
 }
}
const share=get('share')
if(share){
 share.hidden=false
 share.onclick=async()=>{
  const dest=new URL('/pilot/',location.origin).href
  try{await navigator.clipboard.writeText(dest);get('copyStatus').textContent='Pilot link copied.'}
  catch{get('copyStatus').textContent=dest}
 }
}
