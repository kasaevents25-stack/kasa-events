from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch();pg=b.new_page(viewport={'width':1500,'height':1000});pg.goto('http://localhost:4360/app/fonts.css')
    pg.goto('http://localhost:4360/');
    r=pg.evaluate("""async()=>{
      const l=document.createElement('link');l.rel='stylesheet';l.href='/app/fonts.css';document.head.append(l);await new Promise(r=>l.onload=r);
      const R=await import('/app/render.js');const S=await import('/api/_lib/seed.js');
      const N=['שובל ואבי','Shoval & Avi','אלכסנדרה-מיכאלה ויהונתן-אלימלך אבוטבול','Alexandria-Josephine & Maximilian Christopherson','Shoval & אבי','סופרקליפרג׳יליסטיקאקספיאלידושסלאנגארוך','ליה'];
      const bad=[];let n=0,min=999;const c=R.canvas(),x=c.getContext('2d');
      const sheet=R.canvas(8*270,4*480),y=sheet.getContext('2d');y.fillStyle='#1b2547';y.fillRect(0,0,sheet.width,sheet.height);
      for(const [ti,t] of S.TEMPLATES.entries())for(const [ai,a] of t.arrangements.entries())for(const f of t.fonts){for(const [ni,nm] of N.entries()){
        const d=R.defaults(t,{name1:'a',name2:'b',date:'2026-12-31'});d.font=f;d.arrangement=a.id;d.text={names:nm,initials:ni==3?'WW & MM':'ש & א',date:ni==2?'יום חמישי, 31 בדצמבר 2026':'31.12.2026',caption:ni%2?'מתחילים את החיים ביחד, עם כל מי שאנחנו אוהבים! Save the date':''};
        const res=await R.prepare(t,d,null,()=>null);const boxes=R.draw(x,t,d,null,res,{placeholder:true});n++;
        for(const b of boxes){if(b.l<40||b.r>1040||b.b>1895||b.t<40)bad.push([t.id,a.id,f,nm.slice(0,12),b.role,Math.round(b.l),Math.round(b.r),Math.round(b.t),Math.round(b.b)]);if(b.role=='names')min=Math.min(min,b.size)}
        for(let i=1;i<boxes.length;i++)if(boxes[i].t<boxes[i-1].b-boxes[i].size*.25)bad.push(['overlap',t.id,a.id,f,nm.slice(0,12),boxes[i].role]);
        if(ai<1&&((f=='classic'&&ni==0)||(f=='elegant'&&ni==1)||(f=='script'&&ni==1)||(f=='soft'&&ni==2)))y.drawImage(c,ti*270,({classic:0,elegant:1,script:2,soft:3})[f]*480,270,480);
      }}
      document.body.replaceChildren(sheet);document.body.style.cssText='margin:0;overflow:auto';window.sheet=sheet;return{n,min,bad:bad.slice(0,25),count:bad.length}}""")
    print(r);d=pg.evaluate("sheet.toDataURL('image/png')");import base64;open('s/sheet.png','wb').write(base64.b64decode(d.split(',')[1]))
