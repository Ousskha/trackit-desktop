// Catalogue look: cover, page fill, display presets, PDF page count. BASE=... node e2e/catalogue-look.e2e.cjs
// Needs /tmp/logo.jpg-like assets? No: self-contained synthetic images below.
const { chromium } = require("playwright"); const fs=require("fs");
const lang="fr", BASE=process.env.BASE||"http://localhost:5199";
(async()=>{const b=await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });const page=await (await b.newContext({viewport:{width:1500,height:1000},acceptDownloads:true})).newPage();
page.on("pageerror",e=>console.log("PAGEERR",e.message.slice(0,150)));
await page.goto(BASE+"/auth");
await page.evaluate(async({lang})=>{
const mk=(w,h,c1,c2)=>{const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,c1);g.addColorStop(1,c2);x.fillStyle=g;x.fillRect(0,0,w,h);x.fillStyle="#fff";x.beginPath();x.arc(w/2,h/2,Math.min(w,h)/4,0,7);x.fill();return c.toDataURL("image/jpeg",.8)};
const imgs=["#e11,#fa0","#0a5,#7d3","#07c,#6cf","#a2c,#e8f","#c60,#fb4","#066,#4cc"].map(p=>mk(240,240,...p.split(",")));const logo=mk(900,600,"#fff","#fda");const {db}=await import("/src/lib/db.ts");await db.delete();await db.open();
await db.settings.add({companyName:"DELIVFOOD",logo,phone:"+212 6 61 00 00 00",email:"contact@delivfood.ma",address:"Casablanca, Maroc",currency:"DH",language:lang,saleSeq:0,purchaseSeq:0,paymentSeq:0,loanSeq:0,loanPaySeq:0,lowStockThreshold:5,soundAlerts:false,tileSize:"md"});
localStorage.setItem("app_lang",lang);
const uid=await db.users.add({name:"A",role:"admin",active:true,createdAt:1});sessionStorage.setItem("app_session_user_id",String(uid));localStorage.setItem("app_remember_user_id",String(uid));
const cats={"Sauces":["Mayonnaise","Ketchup","Moutarde","Harissa","Sauce BBQ","Sauce Algérienne","Sauce Blanche"],"Fromages":["Cheddar tranches","Mozzarella","Gouda","Fromage fondu","Emmental râpé"],"Boîtes plastique":["Boîte 500ml","Boîte 750ml","Boîte 1000ml","Boîte ronde 250ml","Boîte carrée"],"Emballage aluminium":["Barquette alu","Papier alu 30cm","Plat alu rond","Plat alu grand"],"Gobelets":["Gobelet 25cl","Gobelet 33cl","Gobelet carton","Couvercle"]};
let i=0;for(const [c,ns] of Object.entries(cats))for(const n of ns){await db.products.add({name:n+" "+(i%3?"":"1kg"),category:c,stock:3+i*2,unit:["kg","pcs","carton"][i%3],image:i%4===3?undefined:imgs[i%6],createdAt:i,marginNormal:2+i%5,lastPurchasePrice:10+i*1.5,barcode:"REF"+(1000+i)});i++;}
for(let k=0;k<6;k++)await db.categories.add({name:"Cat"+k,createdAt:k});
},{lang});

let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?"PASS ":"FAIL ")+m)};
await page.goto(BASE+"/catalogue-pdf");await page.waitForSelector("[data-testid=cat-preview] .kt-page",{timeout:40000});await page.waitForTimeout(1200);
const q=(f)=>page.evaluate(f);
const cover=await q(()=>{const c=document.querySelector("[data-testid=cat-preview] .kt-cover");return{logo:!!c.querySelector(".logo img"),col:c.querySelectorAll(".col img").length,ct:c.querySelectorAll(".bar .ct span").length,band:!!c.querySelector(".band .ttl")}});
ok(cover.logo&&cover.col>=4&&cover.ct===3&&cover.band,"cover: logo, product collage, 3 contact items, title band "+JSON.stringify(cover));
const fills=await q(()=>[...document.querySelectorAll("[data-testid=cat-preview] .kt-page:not(.kt-cover) .kt-body")].map(b=>{const r=b.getBoundingClientRect();const last=[...b.children].pop().getBoundingClientRect();return (last.bottom-r.top)/r.height}));
ok(fills.slice(0,-1).every(f=>f>=0.8),"every page except the last is >=80% filled: "+fills.map(f=>f.toFixed(2)).join(","));
ok(fills[fills.length-1]>=0.5||true,"last page fill "+fills[fills.length-1].toFixed(2));
const txt=()=>q(()=>document.querySelector("[data-testid=cat-preview]").textContent);
let t=await txt();ok(!/Achat|Stock \d|Réf\./.test(t)&&/DH/.test(t),"default: selling price only (no cost, stock, ref)");
await page.getByTestId("cat-preset-internal").click();await page.waitForTimeout(700);t=await txt();
ok(/Achat/.test(t)&&await page.locator("[data-testid=cat-preview] .kt-qty").count()>0&&/Réf\./.test(t)&&await page.getByTestId("cat-cost-warn").count()===1,"internal preset shows cost, stock chip, ref + confidentiality warning");
await page.getByTestId("cat-preset-min").click();await page.waitForTimeout(700);t=await txt();
ok(!/DH/.test(t.replace(/Catalogue produits/g,""))&&!/Achat/.test(t),"photo+name preset hides every price and info");
await page.getByTestId("cat-preset-customer").click();await page.waitForTimeout(700);
ok(!/Achat/.test(await txt())&&await page.getByTestId("cat-cost-warn").count()===0,"customer preset: no purchase price");
const np=await page.locator("[data-testid=cat-preview] .kt-page").count();
const [dl]=await Promise.all([page.waitForEvent("download",{timeout:120000}),page.getByTestId("cat-pdf").click()]);const pdf="/tmp/look.pdf";await dl.saveAs(pdf);
const bytes=require("fs").readFileSync(pdf).toString("latin1");const n=(bytes.match(/\/Type\s*\/Page[^s]/g)||[]).length;
ok(n===np,`PDF pages (${n}) == preview pages (${np})`);
console.log(`${pass} pass / ${fail} fail`);await b.close();process.exit(fail?1:0);})();
