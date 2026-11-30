/* The lantern. Pointer position and radius are eased in one loop and written
   to CSS custom properties, so the mask and the parallax stay in step.
   Reduced motion gets the photograph plainly, at low opacity, with no cursor. */
(function(){
  var frame=document.getElementById('frame'),plate=document.getElementById('plate'),
      ring=document.getElementById('ring'),works=document.querySelectorAll('.works a');

  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    plate.style.webkitMaskImage='none';plate.style.maskImage='none';
    plate.style.opacity='.16';ring.style.display='none';frame.style.cursor='auto';return;
  }

  var tx=0,ty=0,x=0,y=0,tr=190,r=190,have=false;

  function set(e){
    var f=frame.getBoundingClientRect();
    tx=e.clientX-f.left;ty=e.clientY-f.top;
    if(!have){have=true;x=tx;y=ty}
  }
  frame.addEventListener('pointermove',set,{passive:true});
  frame.addEventListener('pointerdown',function(e){set(e);tr=520;ring.classList.add('wide');plate.classList.add('lit')});
  window.addEventListener('pointerup',function(){tr=190;ring.classList.remove('wide');plate.classList.remove('lit')});
  frame.addEventListener('pointerleave',function(){have=false;tr=0;ring.style.opacity='0'});
  frame.addEventListener('pointerenter',function(){tr=190;ring.style.opacity='1'});

  /* reading a title opens the light a little, as if you leaned in */
  works.forEach(function(a){
    a.addEventListener('pointerenter',function(){if(tr<400)tr=300});
    a.addEventListener('pointerleave',function(){if(tr<400)tr=190});
    a.addEventListener('focus',function(){tr=300});
    a.addEventListener('blur',function(){tr=190});
  });

  function loop(){
    x+=(tx-x)*.12;y+=(ty-y)*.12;r+=(tr-r)*.09;
    plate.style.setProperty('--x',x+'px');
    plate.style.setProperty('--y',y+'px');
    plate.style.setProperty('--r',r+'px');
    var f=frame.getBoundingClientRect();
    plate.style.transform='translate('+((x/f.width-.5)*-16).toFixed(2)+'px,'+((y/f.height-.5)*-12).toFixed(2)+'px)';
    ring.style.left=x+'px';ring.style.top=y+'px';
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
