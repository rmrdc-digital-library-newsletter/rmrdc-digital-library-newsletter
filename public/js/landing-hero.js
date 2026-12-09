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
  const dots = root.querySelector('.ri-hero-dots');
  if(!bgA || !bgB || !copy || !title || !text) return;

  const slides = [
    { image:'assets/images/library-bg3.jpg', kicker:'RMRDC RESEARCH-TO-INDUSTRY INTELLIGENCE', title:'Turning research into <span>industrial opportunity.</span>', text:'Discover RMRDC research and technologies with industry potential.', tag:'Research → Industry' },
    { image:'assets/images/library-bg4.jpg', kicker:'CONNECTING RESEARCH TO INVESTMENT', title:'Give investors the insight to <span>move forward.</span>', text:'Review technology readiness, markets and investment potential.', tag:'Technology → Investment' },
    { image:'assets/images/library-bg5.jpg', kicker:'RMRDC TECHNOLOGY INTELLIGENCE', title:'Take promising technologies from <span>discovery to deployment.</span>', text:'Explore RMRDC technologies, patents and pilot assets.', tag:'Discover → Deploy' },
    { image:'assets/images/library-bg2.jpg', kicker:'FABRICATION & ENGINEERING', title:'Connect technology with the <span>people who can build it.</span>', text:'Find fabrication partners for prototyping and scale-up.', tag:'Technology → Fabrication' },
    { image:'assets/images/library-bg.jpg', kicker:'RMRDC RESEARCH & MATERIALS', title:'One platform for <span>research, raw materials and industry.</span>', text:'Connect research knowledge with industry needs.', tag:'Knowledge → Impact' }
  ];
  let current = 0, timer;
  slides.forEach(s=>{const img=new Image(); img.src=s.image;});

  slides.forEach((s,i)=>{
    const d=document.createElement('button');
    d.type='button'; d.className='ri-hero-dot'+(i===0?' active':'');
    d.setAttribute('aria-label','Show hero slide '+(i+1));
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
