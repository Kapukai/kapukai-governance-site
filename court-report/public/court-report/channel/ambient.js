// Ambient scenes are derived solely from the validated Judicial Business packet.
import { program } from "./screen.js";
export const defaultSeconds=30;
export const allowedSeconds=[10,15,20,30,40,60];
const F=n=>n.toLocaleString("en-US");
const pct=n=>n.toFixed(1)+"%";
const sum=(xs)=>xs.reduce((a,b)=>a+b,0);
const axis=(x,y,t,a="middle",size=24)=>`<text x="${x}" y="${y}" font-size="${size}" fill="#d9e5ed" text-anchor="${a}">${t}</text>`;
const svg=(body,title)=>`<svg viewBox="0 0 900 480" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>`;
const card=(label,figure,cap,value,what,rows)=>`<div class="graphic"><div class="overline">${label}</div><div class="plot">${figure}</div></div><aside class="summary"><div class="overline">${cap}</div><strong>${value}</strong><div class="what">${what}</div><div class="pairs">${rows.map(([k,v])=>`<div class="pair"><span>${k}</span><b>${v}</b></div>`).join("")}</div></aside>`;
const scene=(id,tag,title,frame,strip,twin,tables)=>({id,tag,title,frame,strip,twin,tables});
const measures=[
 ["All civil filings",0,0,"C"],["Immigration detention habeas",1,1,"C-2 · C-3"],["Civil rights filings",2,2,"C-2 · C-3"],["Social Security filings",3,4,"C-2 · C-3"],["U.S. as plaintiff",4,null,"C-2"],["U.S. as defendant",5,null,"C-2"]
];
const circuitStates=[
 ["D.C.",["DC"]],["First",["ME","MA","NH","RI","PR"]],["Second",["CT","NY","VT"]],["Third",["DE","NJ","PA","VI"]],["Fourth",["MD","NC","SC","VA","WV"]],["Fifth",["LA","MS","TX"]],["Sixth",["KY","MI","OH","TN"]],["Seventh",["IL","IN","WI"]],["Eighth",["AR","IA","MN","MO","NE","ND","SD"]],["Ninth",["AK","AZ","CA","HI","ID","MT","NV","OR","WA","GU","NMI"]],["Tenth",["CO","KS","NM","OK","UT","WY"]],["Eleventh",["AL","FL","GA"]]
];
export const groups=d=>circuitStates.map(([label,states])=>[label,Object.keys(d.district).filter(k=>states.includes(k.split(",")[0]))]);
export function largest(v){
 let best=1;
 for(let i=2;i<v.length;i++)if(Math.abs(v[i]-v[i-1])>Math.abs(v[best]-v[best-1]))best=i;
 return {i:best,change:v[best]-v[best-1]};
}
function trend(vals,years,label){
 const {i:hit}=largest(vals);
 const top=Math.max(1,...vals), x=i=>146+i*699/(years.length-1), y=n=>385-n/top*320;
 const grid=[0,.25,.5,.75,1].map(q=>`<path d="M110 ${y(top*q)}H845" stroke="#49637b" opacity=".55"/>${axis(98,y(top*q)+7,F(Math.round(top*q)),"end",19)}`).join("");
 const mark=`<path d="M${x(hit-1)} ${y(vals[hit-1])}L${x(hit)} ${y(vals[hit])}" stroke="#f0c978" stroke-width="7" fill="none"/>`+axis(480,467,"Gold · largest year-to-year move in filings","middle",21);
 return svg(grid+`<polyline points="${vals.map((v,i)=>[x(i),y(v)].join(",")).join(" ")}" fill="none" stroke="#75d8c8" stroke-width="4"/>`+mark+vals.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="7" fill="#e2c99b"><title>${years[i]}: ${F(v)}</title></circle>${axis(x(i),Math.max(24,y(v)-17),F(v),"middle",21)}${axis(x(i),421,years[i],"middle",22)}`).join(""),label);
}
function dots(rows,mode,label){
 // log1p axes avoid division by zero; axis tick labels are original counts.
 const max=Math.max(1,...rows.flatMap(r=>r.slice(1))), pos=v=>Math.log1p(v)/Math.log1p(max);
 const X=v=>105+pos(v)*740, Y=v=>402-pos(v)*345;
 let g="";
 for(const v of [0,10,100,1000,10000,100000].filter(v=>v<=max)){
 g+=`<path d="M${X(v)} 57V402 M105 ${Y(v)}H845" stroke="#415a70" opacity=".45"/>${axis(X(v),430,F(v),"middle",18)}${axis(95,Y(v)+6,F(v),"end",18)}`;
 }
 if(mode==="comparison")g+=`<path d="M105 402L845 57" stroke="#e2c99b" stroke-dasharray="8 8"/>`;
 return svg(g+rows.map(([id,a,b])=>`<circle cx="${X(a)}" cy="${Y(b)}" r="5" fill="#75d8c8" opacity=".76"><title>${id}: ${F(a)} / ${F(b)}</title></circle>`).join("")+axis(475,465,mode==="comparison"?"Previous FY":"All civil filings", "middle",22)+axis(105,30,"Current FY • log(1 + count)","start",22),label);
}
export function ambientProgram(d,base=program(d)){
 const years=d.years, y=years.at(-1), p=years.at(-2), out=base.map((s,i)=>({...s,id:"overview-"+i,tag:"National overview · "+s.tag}));
 for(const [label,n,,tables] of measures){
 const vs=d.all.map(r=>r[n]), a=vs.at(-2),b=vs.at(-1);
 out.push(scene("trend-"+n,"National history",label+" · "+years[0]+"–"+y,card("Annual filing counts · fiscal years",trend(vs,years,label), "FY "+y,F(b),label,[[String(p),F(a)],["Change",F(b-a)],[String(years[0]),F(vs[0])]]), "Six annual observations · year ending September 30.", "Filing counts alone cannot establish the merits or outcome of a case.",tables));
 }
 const ds=Object.entries(d.district);
 const lenses=[...measures.filter(m=>m[2]!==null).map(([l,,k,t])=>[l,k,t]),["U.S. as a party",3,"C-3"]];
 for(const [baseLabel,k,tables] of lenses)for(const mode of ["comparison","mix"]){
 const other=k===0&&mode==="mix",label=other?"Civil filings excluding detention habeas":baseLabel;
 const rows=ds.map(([id,r])=>[id,mode==="comparison"?r.at(-2)[k]:r.at(-1)[0],other?r.at(-1)[0]-r.at(-1)[1]:r.at(-1)[k]]);
 const up=ds.filter(([,r])=>r.at(-1)[k]>r.at(-2)[k]).length;
 const share=pct(100*sum(rows.map(r=>r[2]))/d.all.at(-1)[0]);
 out.push(scene("dots-"+k+"-"+mode,"District lens",label+(mode==="comparison"?" · annual comparison":" · caseload context"),card("Each dot is a district · log(1 + count)",dots(rows,mode,label), "94 districts",mode==="comparison"?F(up):share,mode==="comparison"?"districts with more filings than prior FY":"share of national civil filings", [["Period",mode==="comparison"?p+"–"+y:String(y)],["Total",F(sum(rows.map(r=>r[2])))],["Districts",F(rows.length)]]),mode==="comparison"?"Above the diagonal means the count increased.":"The horizontal axis shows all filings. The vertical axis shows the category.", "Case mix and district size differ. Points are not risk scores.",other?"C · C-3":tables));
 }
 for(const [group,ids] of groups(d))for(const [label,k,tables] of [["All civil filings",0,"C"],["Immigration detention habeas",1,"C-3"],["Civil rights filings",2,"C-3"]]){
 const vs=years.map((_,i)=>sum(ids.map(id=>d.district[id][i][k])));
 const total=vs.at(-1), national=d.all.at(-1)[k];
 const top=ids.map(id=>[id,d.district[id].at(-1)[k]]).sort((a,b)=>b[1]-a[1])[0];
 out.push(scene("circuit-"+group+"-"+k,"Circuit lens · "+group,group+" · "+label,card("Districts within circuit · annual filings",trend(vs,years,group+" "+label),"FY "+y,F(total),label,[[String(p),F(vs.at(-2))],["National share",national?pct(100*total/national):"N/A"],["Largest district",top[0]+" · "+F(top[1])]]),ids.length+" district"+(ids.length===1?"":"s")+" · "+ids.join(" / ")+".","These are district court totals grouped by circuit, not appellate caseloads or violations.",tables));
 }
 if(out.length!==60||new Set(out.map(s=>s.id)).size!==60)throw Error("Ambient coverage");
 return out;
}
export function timing(seconds=defaultSeconds,count=60){
 if(!allowedSeconds.includes(seconds)||!Number.isInteger(count)||count<1)throw Error("Invalid timing");
 return {sceneMs:seconds*1000,cycleMs:seconds*1000*count};
}
