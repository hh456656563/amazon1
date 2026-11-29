javascript:(function(){
  var OLD=document.getElementById('img-dl-modal');
  if(OLD){OLD.remove();}
  function esc(s){
    return String(s==null?'':s).replace(/[&<>"']/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function absUrl(u){
    try{ return new URL(u,location.href).href; }catch(e){ return ''; }
  }
  function upgradeUrl(u){
    if(!u||/^data:|^blob:/i.test(u)) return u;
    try{
      var url=new URL(u,location.href);
      if(/pbs\.twimg\.com$/i.test(url.hostname)&&/\/media\//.test(url.pathname)){
        url.searchParams.set('name','orig');
        return url.href;
      }
      if(/images-na\.ssl-images-amazon\.com|m\.media-amazon\.com/i.test(url.hostname)){
        url.pathname=url.pathname.replace(/\._[A-Z0-9_,]+_\.(jpg|jpeg|png|webp)$/i,'.$1');
        return url.href;
      }
      if(/item\.rakuten\.co\.jp|thumbnail\.image\.rakuten\.co\.jp/i.test(url.hostname)){
        url.searchParams.delete('_ex');
        return url.href;
      }
      return url.href;
    }catch(e){ return u; }
  }
  function parseSrcset(ss){
    if(!ss) return '';
    var parts=ss.split(',');
    var best='',bestScore=-1;
    for(var i=0;i<parts.length;i++){
      var p=parts[i].trim().split(/\s+/);
      if(!p[0]) continue;
      var sc=1;
      if(p[1]){
        var m=p[1].match(/^([0-9.]+)(w|x)$/i);
        if(m){ sc=parseFloat(m[1])*(m[2].toLowerCase()==='x'?1000:1); }
      }
      if(sc>=bestScore){ bestScore=sc; best=p[0]; }
    }
    return best;
  }
  function guessExt(u){
    if(/^data:image\/([a-z0-9+.-]+)/i.test(u)) return RegExp.$1.toUpperCase().replace('JPEG','JPG');
    if(/^blob:/i.test(u)) return 'BLOB';
    try{
      var url=new URL(u,location.href);
      var f=url.searchParams.get('format');
      if(f) return f.toUpperCase().replace('JPEG','JPG');
      var m=url.pathname.match(/\.([a-z0-9]{2,5})$/i);
      if(m) return m[1].toUpperCase().replace('JPEG','JPG');
    }catch(e){}
    return 'IMG';
  }
  function filenameFromUrl(u,ext){
    try{
      if(/^data:|^blob:/i.test(u)) return 'image.'+(ext||'png').toLowerCase();
      var url=new URL(u,location.href);
      var base=(url.pathname.split('/').pop()||'image').split('?')[0];
      if(!/\.[a-z0-9]{2,5}$/i.test(base)){
        base+='.'+(ext&&ext!=='IMG'?ext.toLowerCase():'jpg');
      }
      return base.replace(/[\\/:*?"<>|]/g,'_');
    }catch(e){ return 'image.jpg'; }
  }
  var map={};
  function addCandidate(rawUrl,w,h,source){
    if(!rawUrl) return;
    var u=absUrl(rawUrl);
    if(!u||/^javascript:/i.test(u)) return;
    var up=upgradeUrl(u);
    var key=up;
    if(!map[key]){
      var ext=guessExt(up);
      map[key]={
        idx:Object.keys(map).length,
        url:up,
        origUrl:u,
        w:w||0,
        h:h||0,
        ext:ext,
        lossless:(ext==='PNG'||ext==='GIF'||ext==='SVG'||ext==='BMP'||/name=orig/i.test(up)),
        source:source,
        sizeText:'-',
        corsOk:null,
        checked:true
      };
    }else{
      if((w||0)*(h||0)>map[key].w*map[key].h){
        map[key].w=w||0; map[key].h=h||0;
      }
    }
  }

  var imgs=document.querySelectorAll('img');
  for(var i=0;i<imgs.length;i++){
    var im=imgs[i];
    var cand=[];
    var a=im.closest('a');
    if(a&&a.href&&/\.(png|jpe?g|webp|gif|avif|bmp)(\?|$)/i.test(a.href)){
      cand.push(a.href);
    }
    var pic=im.closest('picture');
    if(pic){
      var srcs=pic.querySelectorAll('source');
      for(var s=0;s<srcs.length;s++){
        var ps=parseSrcset(srcs[s].getAttribute('srcset')||srcs[s].getAttribute('data-srcset'));
        if(ps) cand.push(ps);
      }
    }
    var attrs=['data-original','data-orig-src','data-zoom-image','data-large','data-src','data-lazy-src'];
    for(var k=0;k<attrs.length;k++){
      var v=im.getAttribute(attrs[k]);
      if(v) cand.push(v);
    }
    var ss=parseSrcset(im.getAttribute('srcset')||im.getAttribute('data-srcset'));
    if(ss) cand.push(ss);
    if(im.currentSrc) cand.push(im.currentSrc);
    if(im.src) cand.push(im.src);
    if(cand.length){
      addCandidate(cand[0],im.naturalWidth||im.width||0,im.naturalHeight||im.height||0,'img');
    }
  }

  var metas=document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"], link[rel="image_src"]');
  for(var m=0;m<metas.length;m++){
    var mc=metas[m].getAttribute('content')||metas[m].getAttribute('href');
    if(mc) addCandidate(mc,0,0,'meta');
  }

  var all=document.querySelectorAll('*');
  for(var e=0;e<all.length;e++){
    var bg=all[e].style&&all[e].style.backgroundImage;
    if(!bg||bg==='none'){
      try{ bg=getComputedStyle(all[e]).backgroundImage; }catch(err){ bg=''; }
    }
    if(bg&&bg!=='none'){
      var bm=bg.match(/url\(["']?([^"')]+)["']?\)/gi);
      if(bm){
        for(var b=0;b<bm.length;b++){
          var u=bm[b].replace(/^url\(["']?/i,'').replace(/["']?\)$/,'');
          if(u&&!/^data:image\/svg/i.test(u)) addCandidate(u,0,0,'bg');
        }
      }
    }
  }

  var cvs=document.querySelectorAll('canvas');
  var canvasItems=[];
  for(var c=0;c<cvs.length;c++){
    var cv=cvs[c];
    if(cv.width<60||cv.height<60) continue;
    try{
      var dataUrl=cv.toDataURL('image/png');
      canvasItems.push({
        idx:10000+c,
        url:dataUrl,
        origUrl:dataUrl,
        w:cv.width,
        h:cv.height,
        ext:'PNG(Canvas)',
        lossless:true,
        source:'canvas',
        sizeText:Math.round(dataUrl.length*0.75/1024)+'KB',
        corsOk:true,
        checked:true
      });
    }catch(err){}
  }

  var items=Object.keys(map).map(function(k){return map[k];}).concat(canvasItems);
  if(!items.length){
    alert('ページ内に画像が見つかりませんでした。');
    return;
  }

  var st=document.getElementById('img-dl-style');
  if(!st){
    st=document.createElement('style');
    st.id='img-dl-style';
    st.textContent=
      '#img-dl-modal{position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.7);display:flex;align-items:center;justify-content:center;padding:10px;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans",sans-serif;-webkit-text-size-adjust:100%;}'+
      '#img-dl-box{background:#fff;color:#0f172a;width:100%;max-width:980px;height:90vh;border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.35);}'+
      '#img-dl-head{background:#0f172a;color:#fff;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;}'+
      '#img-dl-title{font-size:15px;font-weight:700;flex:1;}'+
      '.idl-btn{border:none;border-radius:8px;padding:7px 12px;font-size:13px;font-weight:600;cursor:pointer;background:#e2e8f0;color:#1e293b;white-space:nowrap;}'+
      '.idl-btn-primary{background:#2563eb;color:#fff;}'+
      '.idl-btn-active{background:#0f172a;color:#fff;}'+
      '#img-dl-ctrl{padding:10px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;flex-wrap:wrap;gap:8px;align-items:center;}'+
      '#img-dl-body{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:10px 12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;align-content:start;}'+
      '.idl-card{border:1px solid #e2e8f0;border-radius:10px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;}'+
      '.idl-thumb-wrap{height:150px;background:#f1f5f9;border-radius:6px;display:flex;align-items:center;justify-content:center;overflow:hidden;}'+
      '.idl-thumb{max-width:100%;max-height:100%;object-fit:contain;}'+
      '.idl-meta{font-size:12px;color:#334155;display:flex;justify-content:space-between;align-items:center;gap:4px;}'+
      '.idl-badge{display:inline-block;padding:2px 6px;border-radius:5px;font-size:11px;font-weight:700;}'+
      '.idl-ll{background:#dcfce7;color:#166534;}'+
      '.idl-ls{background:#e2e8f0;color:#475569;}'+
      '.idl-act{display:flex;gap:6px;margin-top:auto;}'+
      '.idl-act a,.idl-act button{flex:1;text-align:center;padding:7px 6px;border-radius:7px;font-size:12px;font-weight:700;text-decoration:none;border:none;cursor:pointer;}'+
      '.idl-save{background:#2563eb;color:#fff;}'+
      '.idl-open{background:#f1f5f9;color:#0f172a;}';
    document.head.appendChild(st);
  }

  var state={sort:'res',minPx:200,onlyLossless:false};
  var modal=document.createElement('div');
  modal.id='img-dl-modal';
  modal.innerHTML=
    '<div id="img-dl-box">'+
      '<div id="img-dl-head">'+
        '<div id="img-dl-title">画像解析＆最高画質DL v1.0 ('+items.length+'件)</div>'+
        '<button type="button" id="idl-dl-all" class="idl-btn idl-btn-primary">表示中を一括保存</button>'+
        '<button type="button" id="idl-close" class="idl-btn">閉じる</button>'+
      '</div>'+
      '<div id="img-dl-ctrl">'+
        '<button type="button" id="idl-sort-res" class="idl-btn idl-btn-active">解像度順</button>'+
        '<button type="button" id="idl-sort-orig" class="idl-btn">表示順</button>'+
        '<button type="button" id="idl-min200" class="idl-btn idl-btn-active">200px以上</button>'+
        '<button type="button" id="idl-lossless" class="idl-btn">ロスレス(PNG等)のみ</button>'+
        '<span id="idl-note" style="font-size:12px;color:#475569;"></span>'+
      '</div>'+
      '<div id="img-dl-body"></div>'+
    '</div>';
  document.body.appendChild(modal);

  function getFiltered(){
    var arr=items.filter(function(it){
      if(state.minPx>0&&(it.w>0||it.h>0)&&Math.max(it.w,it.h)<state.minPx) return false;
      if(state.onlyLossless&&!it.lossless) return false;
      return true;
    });
    if(state.sort==='res'){
      arr.sort(function(a,b){ return (b.w*b.h)-(a.w*a.h)||a.idx-b.idx; });
    }else{
      arr.sort(function(a,b){ return a.idx-b.idx; });
    }
    return arr;
  }

  async function saveDirect(it,btn){
    if(/^data:|^blob:/i.test(it.url)){
      var a=document.createElement('a');
      a.href=it.url;
      a.download=filenameFromUrl(it.url,it.ext);
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }
    try{
      if(btn) btn.textContent='取得中…';
      var res=await fetch(it.url,{mode:'cors',credentials:'include'});
      if(!res.ok) throw new Error('HTTP '+res.status);
      var blob=await res.blob();
      it.sizeText=blob.size>=1048576?(blob.size/1048576).toFixed(2)+'MB':Math.round(blob.size/1024)+'KB';
      var bUrl=URL.createObjectURL(blob);
      var a2=document.createElement('a');
      a2.href=bUrl;
      a2.download=filenameFromUrl(it.url,it.ext);
      document.body.appendChild(a2);
      a2.click();
      a2.remove();
      setTimeout(function(){URL.revokeObjectURL(bUrl);},4000);
      if(btn) btn.textContent='保存済';
      return true;
    }catch(err){
      if(btn) btn.textContent='別タブで長押し保存';
      window.open(it.url,'_blank','noopener');
      return false;
    }
  }

  function render(){
    var body=document.getElementById('img-dl-body');
    var arr=getFiltered();
    document.getElementById('img-dl-title').textContent='画像解析＆最高画質DL v1.0 ('+arr.length+'/'+items.length+'件)';
    var html='';
    for(var i=0;i<arr.length;i++){
      var it=arr[i];
      var resTxt=(it.w&&it.h)?(it.w+'×'+it.h):'サイズ取得中';
      html+=
        '<div class="idl-card">'+
          '<div class="idl-thumb-wrap"><img class="idl-thumb" data-idx="'+it.idx+'" src="'+esc(it.url)+'" loading="lazy"></div>'+
          '<div class="idl-meta">'+
            '<span><b>'+esc(resTxt)+'</b></span>'+
            '<span class="idl-badge '+(it.lossless?'idl-ll':'idl-ls')+'">'+esc(it.ext)+(it.lossless?' 原寸':'')+'</span>'+
          '</div>'+
          '<div class="idl-meta"><span>'+esc(it.source)+(it.sizeText!=='-'?' · '+esc(it.sizeText):'')+'</span></div>'+
          '<div class="idl-act">'+
            '<button type="button" class="idl-save" data-save="'+it.idx+'">保存</button>'+
            '<a class="idl-open" href="'+esc(it.url)+'" target="_blank" rel="noopener">原寸開く</a>'+
          '</div>'+
        '</div>';
    }
    body.innerHTML=html;

    var ths=body.querySelectorAll('.idl-thumb');
    for(var t=0;t<ths.length;t++){
      ths[t].onload=function(ev){
        var idx=parseInt(ev.target.getAttribute('data-idx'),10);
        for(var z=0;z<items.length;z++){
          if(items[z].idx===idx&&ev.target.naturalWidth>0){
            items[z].w=ev.target.naturalWidth;
            items[z].h=ev.target.naturalHeight;
            var card=ev.target.closest('.idl-card');
            var b=card&&card.querySelector('.idl-meta b');
            if(b) b.textContent=items[z].w+'×'+items[z].h;
            break;
          }
        }
      };
      ths[t].onerror=function(ev){
        var idx=parseInt(ev.target.getAttribute('data-idx'),10);
        for(var z=0;z<items.length;z++){
          if(items[z].idx===idx&&items[z].url!==items[z].origUrl){
            items[z].url=items[z].origUrl;
            ev.target.src=items[z].origUrl;
            break;
          }
        }
      };
    }
    var sBtns=body.querySelectorAll('.idl-save');
    for(var s=0;s<sBtns.length;s++){
      sBtns[s].onclick=function(ev){
        var idx=parseInt(ev.target.getAttribute('data-save'),10);
        for(var z=0;z<items.length;z++){
          if(items[z].idx===idx){ saveDirect(items[z],ev.target); break; }
        }
      };
    }
  }

  document.getElementById('idl-close').onclick=function(){ modal.remove(); };
  document.getElementById('idl-sort-res').onclick=function(e){
    state.sort='res';
    e.target.classList.add('idl-btn-active');
    document.getElementById('idl-sort-orig').classList.remove('idl-btn-active');
    render();
  };
  document.getElementById('idl-sort-orig').onclick=function(e){
    state.sort='orig';
    e.target.classList.add('idl-btn-active');
    document.getElementById('idl-sort-res').classList.remove('idl-btn-active');
    render();
  };
  document.getElementById('idl-min200').onclick=function(e){
    state.minPx=state.minPx?0:200;
    e.target.classList.toggle('idl-btn-active',state.minPx>0);
    render();
  };
  document.getElementById('idl-lossless').onclick=function(e){
    state.onlyLossless=!state.onlyLossless;
    e.target.classList.toggle('idl-btn-active',state.onlyLossless);
    render();
  };
  document.getElementById('idl-dl-all').onclick=async function(){
    var arr=getFiltered();
    var note=document.getElementById('idl-note');
    var ok=0, ng=0;
    for(var i=0;i<arr.length;i++){
      if(!document.getElementById('img-dl-modal')) break;
      note.textContent='保存中 '+(i+1)+'/'+arr.length+'...';
      var r=await saveDirect(arr[i],null);
      if(r) ok++; else ng++;
      await new Promise(function(r2){setTimeout(r2,350);});
    }
    note.textContent='完了: 直接保存 '+ok+'件 / 別タブ '+ng+'件';
  };
  render();
})();
