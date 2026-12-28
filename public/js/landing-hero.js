(function(){
  const root = document.querySelector('.ri-hero');
  if(!root) return;
  const bgA = root.querySelector('.ri-hero-bg-a');
  const bgB = root.querySelector('.ri-hero-bg-b');
  const copy = root.querySelector('.ri-hero-dynamic-copy');
  const kicker = root.querySelector('[data-hero-kicker]');
  const title = root.querySelector('[data-hero-title]');
  const text = root.querySelector('[data-hero-text]');
  const tag = root.querySelector('[data-hero-tag]');
  const portalLink = root.querySelector('[data-hero-portal-link]');
  const dots = root.querySelector('.ri-hero-dots');
  if(!bgA || !bgB || !copy || !title || !text) return;

  const slides = [
    { portal:'User Dashboard', image:'assets/images/library-bg3.jpg', kicker:'USER DASHBOARD', title:'Manage your <span>RMRDC reading.</span>', text:'Save publications, revisit reading history and receive research alerts.', href:'login.html?role=library_user', action:'Sign in to User Dashboard' },
    { portal:'Researcher Portal', image:'assets/images/library-bg5.jpg', kicker:'RESEARCHER PORTAL', title:'Submit technologies <span>for RMRDC review.</span>', text:'Create technology records and track review and investor interest.', href:'login.html?role=researcher', action:'Sign in to Researcher Portal' },
    { portal:'Investor Portal', image:'assets/images/library-bg4.jpg', kicker:'INVESTOR PORTAL', title:'Assess RMRDC technologies <span>for investment.</span>', text:'Review approved projects, compare opportunities and request briefs.', href:'login.html?role=investor', action:'Sign in to Investor Portal' },
    { portal:'Fabricator Portal', image:'assets/images/library-bg2.jpg', kicker:'FABRICATOR PORTAL', title:'Find projects that need <span>fabrication partners.</span>', text:'Show your equipment, services and capacity for prototyping and scale-up.', href:'login.html?role=fabricator', action:'Sign in to Fabricator Portal' },
    { portal:'Raw Material Profiles', image:'assets/images/library-bg.jpg', kicker:'RAW MATERIAL PROFILES', title:'Explore Nigeria’s <span>raw material profiles.</span>', text:'Review mineral and agro-material properties and industrial uses.', href:'raw-materials/index.html', action:'Browse Raw Material Profiles' },
    { portal:'AI Librarian', image:'assets/images/library-bg3.jpg', kicker:'AI LIBRARIAN', title:'Get answers from <span>RMRDC sources.</span>', text:'Ask about library publications or compare them with an attached PDF.', href:'ai-librarian.html', action:'Ask AI Librarian' }
  ];
  let current = 0, timer;
  slides.forEach(s=>{const img=new Image(); img.src=s.image;});

  slides.forEach((s,i)=>{
    const d=document.createElement('button');
    d.type='button'; d.className='ri-hero-dot'+(i===0?' active':'');
    d.setAttribute('aria-label','Show '+s.portal+' slide');
    d.addEventListener('click',()=>show(i,true));
    dots && dots.appendChild(d);
  });
  const dotEls = dots ? [...dots.children] : [];

  function show(index,manual){
    current=(index+slides.length)%slides.length;
    const s=slides[current];
    copy.classList.remove('is-visible');
    root.classList.add('is-transitioning');
    setTimeout(()=>{
      kicker.textContent=s.kicker;
      title.innerHTML=s.title;
      text.textContent=s.text;
      if(tag) tag.textContent=s.tag;
      if(portalLink){
        portalLink.href=s.href;
        portalLink.textContent=s.action;
      }
      const nextBg = bgA.classList.contains('active') ? bgB : bgA;
      nextBg.style.backgroundImage=`url('${s.image}')`;
      bgA.classList.toggle('active', nextBg===bgA);
      bgB.classList.toggle('active', nextBg===bgB);
      dotEls.forEach((d,i)=>d.classList.toggle('active',i===current));
      copy.classList.add('is-visible');
      root.classList.remove('is-transitioning');
    },450);
    if(manual) restart();
  }
  function restart(){clearInterval(timer); timer=setInterval(()=>show(current+1,false),7000);}
  bgA.style.backgroundImage=`url('${slides[0].image}')`; bgA.classList.add('active');
  copy.classList.add('is-visible');
  restart();
  root.addEventListener('mouseenter',()=>clearInterval(timer));
  root.addEventListener('mouseleave',restart);
  root.addEventListener('focusin',()=>clearInterval(timer));
  root.addEventListener('focusout',restart);
  document.addEventListener('visibilitychange',()=>document.hidden?clearInterval(timer):restart());
})();
