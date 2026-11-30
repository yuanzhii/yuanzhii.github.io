/* One background track, off by default, shared by every homepage variant. */
(function(){
  var btn=document.querySelector('[data-sound]'),trk=document.getElementById('trk');
  if(!btn||!trk)return;
  var on=false,fade=0;
  try{trk.volume=0}catch(e){}
  function ramp(to){
    clearInterval(fade);
    fade=setInterval(function(){
      var v=trk.volume+(to-trk.volume)*.12;
      if(Math.abs(to-v)<.01){v=to;clearInterval(fade);if(!to)trk.pause()}
      try{trk.volume=Math.max(0,Math.min(1,v))}catch(err){clearInterval(fade)}
    },40);
  }
  btn.addEventListener('click',function(){
    on=!on;
    btn.setAttribute('aria-pressed',String(on));
    if(on){
      var p=trk.play();
      if(p&&p.catch)p.catch(function(){on=false;btn.setAttribute('aria-pressed','false')});
      ramp(.42);
    }else ramp(0);
  });
  document.addEventListener('visibilitychange',function(){
    if(document.hidden&&on)trk.pause();
    else if(!document.hidden&&on)trk.play().catch(function(){});
  });
})();
