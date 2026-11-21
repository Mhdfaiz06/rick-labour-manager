import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, addDoc, collection, query, where, getDocs, orderBy, serverTimestamp, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Replace with your Firebase project's Web App configuration.
const firebaseConfig = window.RICK_FIREBASE_CONFIG || {
  apiKey: "REPLACE_WITH_FIREBASE_API_KEY",
  authDomain: "REPLACE_WITH_PROJECT.firebaseapp.com",
  projectId: "REPLACE_WITH_PROJECT_ID",
  appId: "REPLACE_WITH_FIREBASE_APP_ID"
};
const configured = !Object.values(firebaseConfig).some(v=>String(v).includes("REPLACE_WITH"));
const $=id=>document.getElementById(id), money=n=>'₹'+Number(n||0).toLocaleString('en-IN');
let auth,db,confirmation=null,recaptcha=null,currentUser=null,profile=null,workers=blankWorkers(),activeView='dashboard';
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat'];
function blankWorkers(){return Array.from({length:10},()=>({name:'',att:[false,false,false,false,false,false],grass:0,deduction:0}));}
function msg(s){$('loginMsg').textContent=s;}
function show(id,on=true){$(id).classList.toggle('hidden',!on);}
if(configured){
 const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);
 $('sendOtp').onclick=async()=>{
  try{
   const phone=$('phone').value.trim();if(!/^\+\d{10,15}$/.test(phone))throw Error('Enter mobile number with country code, e.g. +919876543210.');
   if(!recaptcha)recaptcha=new RecaptchaVerifier(auth,'recaptcha-container',{size:'normal'});
   confirmation=await signInWithPhoneNumber(auth,phone,recaptcha);show('otpArea');msg('OTP sent. Please check your phone.');
  }catch(e){msg(e.message);if(recaptcha){try{await recaptcha.render();}catch{}}}
 };
 $('verifyOtp').onclick=async()=>{try{await confirmation.confirm($('otp').value.trim());msg('Mobile verified.');}catch(e){msg('OTP verification failed: '+e.message);}};
 onAuthStateChanged(auth,async user=>{
  if(!user){currentUser=null;profile=null;show('app',false);show('login',true);return;}
  currentUser=user;const snap=await getDoc(doc(db,'users',user.uid));
  if(!snap.exists()){await signOut(auth);msg('Your mobile is verified but no user profile has been provisioned. Please contact the administrator.');return;}
  profile=snap.data();show('login',false);show('app',true);$('userLabel').textContent=profile.name||user.phoneNumber;$('roleLabel').textContent=(profile.role||'')+' · '+(profile.road||'All roads');buildTabs();await renderDashboard();
 });
 $('signOut').onclick=()=>signOut(auth);
}else{
 msg('Setup required: add your Firebase web configuration in public/app.js, then enable Phone Authentication and Firestore. See SETUP_GUIDE.md.');
 $('sendOtp').disabled=true;$('sendOtp').textContent='Firebase setup required';
}
function buildTabs(){
 const tabs=[['dashboard','Dashboard'],['entry','Weekly entry'],['submissions','Statements']];
 if(profile.role==='admin')tabs.push(['admin','Administration']);
 $('tabs').innerHTML=tabs.map(([id,label])=>`<button class="${activeView===id?'tabactive':'tabidle'}" data-view="${id}">${label}</button>`).join('');
 $('tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
}
function switchView(v){activeView=v;document.querySelectorAll('.view').forEach(x=>x.classList.add('hidden'));show(v);buildTabs();if(v==='dashboard')renderDashboard();if(v==='entry')renderEntry();if(v==='submissions')renderSubmissions();if(v==='admin')renderAdmin();}
async function getStatements(){
 let qy=collection(db,'statements');
 if(profile.role!=='admin' && profile.road!=='ALL')qy=query(qy,where('road','==',profile.road));
 const snap=await getDocs(qy);return snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.week||'').localeCompare(a.week||''));
}
async function renderDashboard(){
 const list=await getStatements(),pending=list.filter(x=>x.status==='Pending'),approved=list.filter(x=>x.status==='Approved');
 const sum=list.reduce((s,x)=>s+(x.totals?.total||0),0);
 $('dashboard').innerHTML=`<div class="card"><h2>Package B overview</h2><div class="kpis">
 <div class="kpi"><small>Statements</small><strong>${list.length}</strong></div><div class="kpi"><small>Pending approval</small><strong>${pending.length}</strong></div>
 <div class="kpi"><small>Approved</small><strong>${approved.length}</strong></div><div class="kpi"><small>Total submitted wages</small><strong>${money(sum)}</strong></div></div></div>
 <div class="card"><h2>Road-wise overview</h2>${profile.role==='admin'||profile.road==='ALL'?`<div class="sumrow"><span>KK Road – 36.1 km</span><strong>${money(list.filter(x=>x.road==='KK Road').reduce((s,x)=>s+(x.totals?.total||0),0))}</strong></div><div class="sumrow"><span>VC Road – 21.9 km</span><strong>${money(list.filter(x=>x.road==='VC Road').reduce((s,x)=>s+(x.totals?.total||0),0))}</strong></div>`:`<div>${profile.road||'Road not assigned'} · ${profile.length||''}</div>`}</div>
 <div class="card"><h2>Latest weekly statements</h2>${tableStatements(list.slice(0,8))}</div>`;
}
function tableStatements(list){
 if(!list.length)return '<p class="muted">No statements submitted yet.</p>';
 return `<div class="tablewrap"><table><thead><tr><th>Week ending</th><th>Road</th><th>Supervisor</th><th>Net payable</th><th>Status</th></tr></thead><tbody>${list.map(x=>`<tr><td>${x.week||''}</td><td>${x.road||''}</td><td>${x.supervisor||''}</td><td>${money(x.totals?.total)}</td><td>${status(x.status)}</td></tr>`).join('')}</tbody></table></div>`;
}
function status(s){let c=s==='Approved'?'approved':s==='Rejected'?'rejected':'pending';return `<span class="status ${c}">${s||'Pending'}</span>`;}
function renderEntry(){
 const road=profile.role==='admin'||profile.road==='ALL'?`<select id="road"><option>KK Road</option><option>VC Road</option></select>`:`<input id="road" value="${profile.road||''}" readonly>`;
 $('entry').innerHTML=`<div class="card"><h2>Weekly wage entry</h2><div class="grid">
 <div class="field"><label>Road</label>${road}</div><div class="field"><label>Week ending (Saturday)</label><input id="week" type="date"></div>
 <div class="field"><label>Road section / location</label><input id="section" placeholder="Section / chainage"></div><div class="field"><label>Supervisor</label><input id="supervisor" value="${profile.name||''}"></div></div>
 <p class="muted">Basic ₹850 per attendance day. Grass-cutting allowance ₹150 per grass-cutting day.</p></div>
 <div class="card"><h2>Attendance – up to 10 labourers</h2><div id="workers" class="workers"></div></div>
 <div class="card"><h2>Payment summary</h2><div class="summary"><div class="sumrow"><span>Labourers entered</span><b id="count">0</b></div><div class="sumrow"><span>Attendance days</span><b id="days">0</b></div><div class="sumrow"><span>Grass-cutting days</span><b id="grassdays">0</b></div><div class="sumrow"><span>Basic wages</span><b id="basic">₹0</b></div><div class="sumrow"><span>Grass allowance</span><b id="allow">₹0</b></div><div class="sumrow"><span>Deductions</span><b id="ded">₹0</b></div><div class="sumrow total"><span>NET PAYABLE</span><b id="total">₹0</b></div></div><p class="actions no-print"><button id="submit" class="primary">Submit for DGM approval</button><button id="printEntry" class="secondary">Print / Save PDF</button></p><p class="muted" id="entryMsg"></p></div>`;
 const sat=new Date();sat.setDate(sat.getDate()+((6-sat.getDay()+7)%7));$('week').value=sat.toISOString().slice(0,10);
 workers=blankWorkers();renderWorkers();$('printEntry').onclick=()=>window.print();$('submit').onclick=submitStatement;
}
function renderWorkers(){
 $('workers').innerHTML=workers.map((w,i)=>`<div class="worker"><h3>Labourer ${i+1}</h3><div class="field"><label>Name</label><input data-i="${i}" data-k="name" value="${esc(w.name)}" placeholder="Labourer name"></div><label>Attendance</label><div class="days">${DAYS.map((d,j)=>`<label class="day">${d}<input type="checkbox" data-i="${i}" data-day="${j}" ${w.att[j]?'checked':''}></label>`).join('')}</div><div class="grid"><div class="field"><label>Grass-cutting days</label><input type="number" min="0" max="6" data-i="${i}" data-k="grass" value="${w.grass}"></div><div class="field"><label>Advance / deduction ₹</label><input type="number" min="0" data-i="${i}" data-k="deduction" value="${w.deduction}"></div></div><div class="row"><span class="muted">Net wages</span><b id="net${i}">₹0</b></div></div>`).join('');
 $('workers').querySelectorAll('input').forEach(el=>{el.oninput=changeWorker;el.onchange=changeWorker;});calc();
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function changeWorker(e){let i=+e.target.dataset.i;if(e.target.dataset.day!==undefined)workers[i].att[+e.target.dataset.day]=e.target.checked;else if(e.target.dataset.k==='name')workers[i].name=e.target.value;else if(e.target.dataset.k==='grass')workers[i].grass=Math.max(0,Math.min(6,workers[i].att.filter(Boolean).length,Math.floor(+e.target.value||0)));else workers[i].deduction=Math.max(0,+e.target.value||0);calc();}
function totals(){let count=workers.filter(w=>w.name.trim()).length,days=0,grass=0,basic=0,allow=0,ded=0;workers.forEach(w=>{let d=w.att.filter(Boolean).length;days+=d;grass+=w.grass;basic+=d*850;allow+=w.grass*150;ded+=w.deduction;});return {count,days,grass,basic,allow,ded,total:basic+allow-ded};}
function calc(){workers.forEach((w,i)=>{let d=w.att.filter(Boolean).length;$('net'+i).textContent=money(d*850+w.grass*150-w.deduction);});let t=totals();for(let [id,v] of Object.entries({count:t.count,days:t.days,grassdays:t.grass,basic:money(t.basic),allow:money(t.allow),ded:money(t.ded),total:money(t.total)}))$(id).textContent=v;}
async function submitStatement(){
 const road=$('road').value,week=$('week').value,supervisor=$('supervisor').value.trim();
 if(!week||!supervisor||!workers.some(w=>w.name.trim())){$('entryMsg').textContent='Enter week ending, supervisor and at least one labourer.';return;}
 if(workers.some(w=>w.grass>w.att.filter(Boolean).length)){$('entryMsg').textContent='Grass-cutting days cannot exceed attendance days.';return;}
 const t=totals();if(t.total<0){$('entryMsg').textContent='Deductions cannot exceed gross wages.';return;}
 const record={road,section:$('section').value,week,supervisor,submittedBy:currentUser.uid,submittedPhone:currentUser.phoneNumber,workers:workers.filter(w=>w.name.trim()),totals:t,status:'Pending',createdAt:serverTimestamp()};
 try{await addDoc(collection(db,'statements'),record);$('entryMsg').textContent='Statement submitted for DGM approval.';workers=blankWorkers();renderWorkers();}catch(e){$('entryMsg').textContent='Submission failed: '+e.message;}
}
async function renderSubmissions(){
 const list=await getStatements();
 $('submissions').innerHTML=`<div class="card"><h2>Weekly statements</h2>${tableStatements(list)}</div>${list.map(x=>`<div class="card"><div class="row"><div><b>${x.road} · ${x.week}</b><div class="muted">${x.supervisor} · ${money(x.totals?.total)}</div></div>${status(x.status)}</div><div class="actions no-print" style="margin-top:10px"><button class="secondary" data-detail="${x.id}">View details</button>${profile.role==='admin'&&x.status==='Pending'?`<button class="primary" data-approve="${x.id}">Approve</button><button class="danger" data-reject="${x.id}">Reject</button>`:''}</div><div id="detail-${x.id}" class="hidden"></div></div>`).join('')}`;
 list.forEach(x=>{const d=$(`detail-${x.id}`);$(`[data-detail="${x.id}"]`).onclick=()=>{d.classList.toggle('hidden');d.innerHTML=`<div class="tablewrap"><table><tr><th>Labourer</th><th>Days</th><th>Grass days</th><th>Basic</th><th>Allowance</th><th>Deduction</th><th>Net</th></tr>${(x.workers||[]).map(w=>{let n=w.att.filter(Boolean).length,b=n*850,a=w.grass*150;return `<tr><td>${esc(w.name)}</td><td>${n}</td><td>${w.grass}</td><td>${money(b)}</td><td>${money(a)}</td><td>${money(w.deduction)}</td><td>${money(b+a-w.deduction)}</td></tr>`}).join('')}</table></div>`;};
  if($(`[data-approve="${x.id}"]`))$(`[data-approve="${x.id}"]`).onclick=()=>decide(x.id,'Approved');
  if($(`[data-reject="${x.id}"]`))$(`[data-reject="${x.id}"]`).onclick=()=>decide(x.id,'Rejected');
 });
}
async function decide(id,statusText){if(!confirm(`${statusText} this wage statement?`))return;await updateDoc(doc(db,'statements',id),{status:statusText,reviewedBy:currentUser.uid,reviewedAt:serverTimestamp()});await renderSubmissions();await renderDashboard();}
async function renderAdmin(){
 if(profile.role!=='admin')return;
 const snap=await getDocs(collection(db,'users'));const users=snap.docs.map(d=>({uid:d.id,...d.data()}));
 $('admin').innerHTML=`<div class="card"><h2>User access administration</h2><p class="muted">Create a user profile after the supervisor has signed in once with OTP. Copy their Firebase Auth UID from the Firebase console and enter it below. All five supervisors are authorised for both KK Road and VC Road. Set their road access to ALL.</p><div class="field"><label>Firebase Auth UID</label><input id="newUid" placeholder="User UID"></div><div class="field"><label>Full name</label><input id="newName" placeholder="Supervisor / DGM name"></div><div class="grid"><div class="field"><label>Role</label><select id="newRole"><option value="supervisor">Supervisor</option><option value="admin">DGM / Admin</option></select></div><div class="field"><label>Assigned road</label><select id="newRoad"><option value="KK Road">KK Road</option><option value="VC Road">VC Road</option><option value="ALL">Both roads (supervisor) / All roads (admin)</option></select></div></div><button id="createUser" class="primary">Save user profile</button><p id="adminMsg" class="muted"></p></div><div class="card"><h2>Registered users</h2><div class="tablewrap"><table><tr><th>Name</th><th>Role</th><th>Road</th><th>UID</th></tr>${users.map(u=>`<tr><td>${esc(u.name||'')}</td><td>${u.role||''}</td><td>${u.road||''}</td><td>${u.uid}</td></tr>`).join('')}</table></div></div>`;
 $('createUser').onclick=async()=>{let uid=$('newUid').value.trim(),name=$('newName').value.trim(),role=$('newRole').value,road=$('newRoad').value;if(!uid||!name){$('adminMsg').textContent='UID and name are required.';return;}await setDoc(doc(db,'users',uid),{name,role,road,active:true});$('adminMsg').textContent='User profile saved.';renderAdmin();};
}
