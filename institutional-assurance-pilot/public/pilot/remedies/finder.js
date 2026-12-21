const all=s=>Array.from(document.querySelectorAll(s))
const get=s=>document.querySelector(s)
const cases=all('.case'),choices=all('#issues a')
let active=cases[0]
function navigate(initial=false){
 const id=location.hash.slice(1)
 const picked=cases.find(c=>c.id===id)
 if(picked||!id)active=picked||cases[0]
 cases.forEach(c=>{c.hidden=c!==active})
 choices.forEach(a=>a.hash==='#'+active.id?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'))
 if(!initial||id){
   let dest=picked||(['issues','sources'].includes(id)?document.getElementById(id):null)
   if(!dest)return
   const wide=picked&&matchMedia('(min-width: 801px)').matches
   dest.focus({preventScroll:true})
   if(wide&&get('.layout').getBoundingClientRect().top>=0&&get('.layout').getBoundingClientRect().top<innerHeight/2)return
   ;(wide?get('.layout'):dest).scrollIntoView({block:'start'})
 }
}
window.addEventListener('hashchange',()=>navigate())
choices.forEach(a=>a.addEventListener('click',()=>{if(location.hash===a.hash)navigate()}))
navigate(true)
const topic=get('#topic'),place=get('#place'),sources=all('[data-topic]')
function filter(){
 for(const item of sources)item.hidden=!!topic.value&&topic.value!==item.dataset.topic
 get('#total').textContent=sources.filter(s=>!s.hidden).length+' of '+sources.length+' sources'
}
get('.filters').hidden=false
topic.addEventListener('change',filter)
filter()
function region(){
 for(const item of all('[data-place]'))item.hidden=item.dataset.place!==place.value
}
place.addEventListener('change',region)
region()
for(const plan of all('.plan')){
 const boxes=Array.from(plan.querySelectorAll('input'))
 const update=()=>{plan.querySelector('span').textContent=boxes.filter(b=>b.checked).length+' of '+boxes.length}
 plan.addEventListener('change',update)
 update()
}
for(const btn of all('.copy')){
 btn.hidden=false
 btn.addEventListener('click',async()=>{
  const prompt=btn.previousElementSibling, result=btn.nextElementSibling
  try{await navigator.clipboard.writeText(prompt.textContent);result.textContent='Prompt copied.'}
  catch{const range=document.createRange();range.selectNodeContents(prompt)
   const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range)
   result.textContent='Prompt selected. Use your device’s Copy command.'}
 })
}
for(const btn of all('.print')){
 btn.hidden=false
 btn.addEventListener('click',()=>window.print())
}
let closed=[]
window.addEventListener('beforeprint',()=>{closed=Array.from(active.querySelectorAll('.evidence:not([open]),.plan:not([open])'));closed.forEach(d=>d.open=true)})
window.addEventListener('afterprint',()=>{closed.forEach(d=>d.open=false);closed=[]})
