const Wa=e=>e*Math.PI/180,L=(e,v,c,h)=>[e+c*Math.cos(Wa(h)),v+c*Math.sin(Wa(h))],u=e=>(Math.round(e*100)/100).toString(),Ts=(e,v,c,h,p)=>{const m=1-p,d=m*m*m,o=3*m*m*p,t=3*m*p*p,S=p*p*p;return[d*e[0]+o*v[0]+t*c[0]+S*h[0],d*e[1]+o*v[1]+t*c[1]+S*h[1]]},Ms=(e,v,c,h,p)=>{const m=1-p;return[3*m*m*(v[0]-e[0])+6*m*p*(c[0]-v[0])+3*p*p*(h[0]-c[0]),3*m*m*(v[1]-e[1])+6*m*p*(c[1]-v[1])+3*p*p*(h[1]-c[1])]};function za(e,v,c,h,p=!1){const m=$=>p?[240-$[0],$[1]]:$,d=m(e),o=m(v),t=m(c),S=m(h);let G=`M ${u(d[0])} ${u(d[1])} C ${u(o[0])} ${u(o[1])}, ${u(t[0])} ${u(t[1])}, ${u(S[0])} ${u(S[1])}`,H="";return[.16,.29,.42,.54,.66,.77,.87,.95].forEach(($,C)=>{const y=Ts(d,o,t,S,$),A=Ms(d,o,t,S,$),T=Math.hypot(A[0],A[1])||1,f=A[0]/T,g=A[1]/T;let _=g,P=-f;p&&(_=-g,P=f),(y[0]-120)*_+(y[1]-118)*P<0&&(_=-_,P=-P);const N=9.5-C*.65,E=2.3,F=[y[0]+f*E,y[1]+g*E],M=[y[0]-f*E,y[1]-g*E],R=[y[0]+_*N+f*N*.42,y[1]+P*N+g*N*.42];H+=`<path d="M ${u(F[0])} ${u(F[1])} L ${u(R[0])} ${u(R[1])} L ${u(M[0])} ${u(M[1])} Z" fill="url(#__ID__-gold-soft)" stroke="url(#__ID__-gold)" stroke-width="0.5"/>`}),`<path d="${G}" fill="none" stroke="url(#__ID__-gold)" stroke-width="2.1" stroke-linecap="round"/>${H}`}function U({id:e="av",className:v="av-sigil",label:c="The Eclipse Crown"}={}){const m=[[-90,37,3.1],[-67.5,33,2.6],[-112.5,33,2.6],[-45,28,2.2],[-135,28,2.2],[-22.5,21,1.9],[-157.5,21,1.9],[0,14,1.6],[-180,14,1.6]];let d="";for(const[f,g,_]of m){const E=L(120,118,46,f-7.4),F=L(120,118,46,f+7.4),M=L(120,118,46+g,f),R=L(120,118,46+g*.46,f-7.4*.56),O=L(120,118,46+g*.46,f+7.4*.56);d+=`<path d="M ${u(E[0])} ${u(E[1])} Q ${u(R[0])} ${u(R[1])} ${u(M[0])} ${u(M[1])} Q ${u(O[0])} ${u(O[1])} ${u(F[0])} ${u(F[1])} Z" fill="url(#${e}-gold-deep)" stroke="url(#${e}-gold)" stroke-width="1.15" stroke-linejoin="round"/>`,d+=`<path d="M ${u(L(120,118,50,f)[0])} ${u(L(120,118,50,f)[1])} L ${u(M[0])} ${u(M[1])}" stroke="url(#${e}-gold-bright)" stroke-width="0.7" opacity="0.65"/>`,d+=`<circle cx="${u(M[0])}" cy="${u(M[1])}" r="${_}" fill="url(#${e}-gold-bright)" stroke="#fff3d0" stroke-width="0.5"/>`}const o=L(120,118,42.6,196),t=L(120,118,42.6,286),S=`M ${u(o[0])} ${u(o[1])} A 42.6 42.6 0 0 1 ${u(t[0])} ${u(t[1])}`,G="M 120 100 C 126.5 108.5 130.5 116.5 129.5 124.5 C 128.4 133.6 121.2 139 113.8 137.2 C 106.4 135.4 102.6 128.4 104.6 121.4 C 105.9 116.5 110.2 113.4 112.3 107.4 C 114.5 111.4 116.6 114.2 119.1 116.2 C 118.1 110.8 118.5 105.2 120 100 Z",H="M 120 115.5 C 124 121 125.4 126.6 122.8 131.1 C 120.3 135.4 114.3 135.6 111.6 131.8 C 108.9 128 110.6 123.2 114 119.8 C 114.5 121.4 115.3 122.6 116.5 123.5 C 116.8 120.8 118 118.1 120 115.5 Z",I="M 115.4 163 L 124.6 163 L 123.2 214 L 120 238 L 116.8 214 Z",$="M 99 172.5 C 104 166.5 112 166 120 170.6 C 128 166 136 166.5 141 172.5",C=[["M 62 246 Q 76 237 90 246 T 118 246 T 146 246 T 174 246",1.7,.82],["M 78 254.5 Q 90 247.5 102 254.5 T 126 254.5 T 150 254.5 T 162 254.5",1.25,.55],["M 98 262 Q 108 256.5 118 262 T 138 262 T 142 262",1,.34]];let y="";for(const[f,g,_]of C)y+=`<path d="${f}" fill="none" stroke="url(#${e}-gold)" stroke-width="${g}" stroke-linecap="round" opacity="${_}"/>`;const A=[[44,66,2.2],[196,66,2.2],[32,118,1.6],[208,118,1.6],[62,42,1.4],[178,42,1.4]];let T="";for(const[f,g,_]of A)T+=`<path d="M ${f} ${g-_*2.4} L ${f+_*.62} ${g-_*.62} L ${f+_*2.4} ${g} L ${f+_*.62} ${g+_*.62} L ${f} ${g+_*2.4} L ${f-_*.62} ${g+_*.62} L ${f-_*2.4} ${g} L ${f-_*.62} ${g-_*.62} Z" fill="#f4d79c" opacity="0.7"/>`;return`<svg class="${v}" viewBox="0 0 240 272" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${c}">
  <defs>
    <linearGradient id="${e}-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f9e7c0"/>
      <stop offset="0.38" stop-color="#e2bd7c"/>
      <stop offset="0.72" stop-color="#bf9552"/>
      <stop offset="1" stop-color="#8b682f"/>
    </linearGradient>
    <linearGradient id="${e}-gold-soft" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e7c78d"/>
      <stop offset="1" stop-color="#8a6a35"/>
    </linearGradient>
    <linearGradient id="${e}-gold-deep" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#b28c52" stop-opacity="0.92"/>
      <stop offset="0.55" stop-color="#5e4a28" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#1b1710" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="${e}-gold-bright" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff7e2"/>
      <stop offset="0.5" stop-color="#f6dc9f"/>
      <stop offset="1" stop-color="#c79f5b"/>
    </linearGradient>
    <radialGradient id="${e}-disc" cx="0.42" cy="0.38" r="0.72">
      <stop offset="0" stop-color="#10161d"/>
      <stop offset="0.55" stop-color="#070a0e"/>
      <stop offset="1" stop-color="#020304"/>
    </radialGradient>
    <radialGradient id="${e}-ember" cx="0.5" cy="0.58" r="0.6">
      <stop offset="0" stop-color="#fff3cf"/>
      <stop offset="0.35" stop-color="#ffc36e"/>
      <stop offset="0.72" stop-color="#ff7c2e"/>
      <stop offset="1" stop-color="#a5321a"/>
    </radialGradient>
    <filter id="${e}-glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="3.2" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="${e}-softglow" x="-80%" y="-80%" width="260%" height="260%">
      <feGaussianBlur stdDeviation="7" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <!-- outer halo & tick ring -->
  <g opacity="0.85">
    <circle cx="120" cy="118" r="103" fill="none" stroke="url(#${e}-gold)" stroke-width="0.8" opacity="0.4"/>
    <circle cx="120" cy="118" r="98" fill="none" stroke="url(#${e}-gold)" stroke-width="1.4" stroke-dasharray="0.6 7.4" stroke-linecap="round" opacity="0.62"/>
    <circle cx="120" cy="118" r="86" fill="none" stroke="url(#${e}-gold)" stroke-width="0.7" opacity="0.3"/>
  </g>
  ${T}

  <!-- thorned wreath branches -->
  ${za([126,198],[164,204],[188,176],[184,136],!1)}
  ${za([126,198],[164,204],[188,176],[184,136],!0)}

  <!-- crown of thorns -->
  <g filter="url(#${e}-glow)">${d}</g>

  <!-- eclipse disc -->
  <circle cx="120" cy="118" r="46.5" fill="#05070a" stroke="url(#${e}-gold)" stroke-width="1.3" opacity="0.95"/>
  <circle cx="120" cy="118" r="42" fill="url(#${e}-disc)" stroke="url(#${e}-gold)" stroke-width="2.2"/>
  <circle cx="120" cy="118" r="34.5" fill="none" stroke="url(#${e}-gold)" stroke-width="0.7" opacity="0.35"/>
  <path d="${S}" fill="none" stroke="#fff6dd" stroke-width="3.4" stroke-linecap="round" filter="url(#${e}-glow)"/>
  <path d="M ${u(L(120,118,42.4,300)[0])} ${u(L(120,118,42.4,300)[1])} A 42.4 42.4 0 0 1 ${u(L(120,118,42.4,350)[0])} ${u(L(120,118,42.4,350)[1])}" fill="none" stroke="url(#${e}-gold)" stroke-width="1.5" opacity="0.7" stroke-linecap="round"/>
  <!-- eclipse heart ember -->
  <g filter="url(#${e}-softglow)" opacity="0.95">
    <path d="${G}" fill="url(#${e}-ember)"/>
    <path d="${H}" fill="#fff1c6" opacity="0.95"/>
  </g>
  <!-- diamond ring at the zenith of the eclipse -->
  <g filter="url(#${e}-glow)">
    <path d="M 120 61 L 126.2 72.4 L 120 83.8 L 113.8 72.4 Z" fill="url(#${e}-gold-bright)" stroke="#fff7e2" stroke-width="0.7"/>
    <path d="M 120 53.5 L 122 68 L 120 72.4 L 118 68 Z M 120 77 L 122 81.4 L 120 96 L 118 81.4 Z" fill="#fff3d0" opacity="0.9"/>
  </g>

  <!-- oath blade & guard -->
  <g filter="url(#${e}-glow)">
    <path d="${I}" fill="url(#${e}-gold)" stroke="url(#${e}-gold-bright)" stroke-width="0.7"/>
    <path d="M 120 166 L 120 232" stroke="#fff6dd" stroke-width="0.9" opacity="0.7"/>
    <path d="${$}" fill="none" stroke="url(#${e}-gold-bright)" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M 120 165.5 L 125.2 172 L 120 178.5 L 114.8 172 Z" fill="url(#${e}-gold-bright)" stroke="#fff7e2" stroke-width="0.6"/>
  </g>

  <!-- drowned waves -->
  ${y}
</svg>`}const Ls=`<svg class="av-icon av-icon--flask" viewBox="0 0 32 40" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="av-flask-liquid" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff7352"/>
      <stop offset="0.45" stop-color="#d3322f"/>
      <stop offset="1" stop-color="#671018"/>
    </linearGradient>
  </defs>
  <path d="M11.4 8.2h9.2v5.2c4.8 2 8.1 6.6 8.1 11.7 0 6.6-5.6 11-12.7 11S3.3 31.7 3.3 25.1c0-5.1 3.3-9.7 8.1-11.7V8.2Z" fill="rgba(6,8,11,.82)" stroke="#d8b06a" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M5.4 24.5c1.2-3.6 4.9-5.4 10.6-5.4s9.4 1.8 10.6 5.4c0 5.6-4.6 9.1-10.6 9.1S5.4 30.1 5.4 24.5Z" fill="url(#av-flask-liquid)"/>
  <path d="M8.6 24.1c1.2-2.3 3.9-3.5 7.4-3.6" stroke="rgba(255,225,200,.55)" stroke-width="1.2" stroke-linecap="round"/>
  <rect x="10.6" y="3.2" width="10.8" height="4" rx="1.4" fill="#c9a05a" stroke="#f4d79c" stroke-width="0.6"/>
  <path d="M11.6 7.9h8.8" stroke="#f4d79c" stroke-width="1.1" stroke-linecap="round" opacity="0.8"/>
  <circle cx="16" cy="27.6" r="1.5" fill="#ffd9a0" opacity="0.75"/>
</svg>`,Ss=`<svg class="av-icon av-icon--rune" viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <path d="M14 1.6 26.4 14 14 26.4 1.6 14Z" fill="rgba(6,8,11,.55)" stroke="currentColor" stroke-width="1.1"/>
  <path d="M14 6.8v14.4M14 11.3 9.1 6.8M14 11.3l4.9-4.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="14" cy="14" r="1.5" fill="currentColor"/>
  <path d="M14 1.6 12.4 3.2M14 1.6l1.6 1.6M14 26.4l-1.6-1.6M14 26.4l1.6-1.6" stroke="currentColor" stroke-width="0.9" opacity="0.8"/>
</svg>`,da=`<svg class="av-icon av-icon--flame" viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M16.4 2.2c1.6 5 7 7.8 7.1 13.9.1 4.4-2.1 7.8-4.1 10.9-1.4 2.2-4.2 2.9-6.6 2.1-3.4-1.1-5.4-4-5.6-7.2-.2-3.3 1.5-5.8 3.1-7.6.3 2.1 1.1 3.5 2.5 4.4C12.9 12.6 14 7 16.4 2.2Z" fill="currentColor"/>
  <path d="M15.9 16.2c.9 2.6 2.9 4 2.8 6.5-.1 2.6-2 4.6-4.6 4.6-2.4 0-4.2-1.7-4.3-4-.1-2.4 1.6-3.9 2.5-5.7.5 1.1 1.2 1.8 2.1 2.1-.1-1.2.5-2.4 1.5-3.5Z" fill="rgba(6,8,11,.72)"/>
</svg>`;function Cs(e){return e==="beacon"?`<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
      <path d="M9 1.5c1.5 4.2 5.6 6.2 5.3 10.8-.3 4-3.2 6.2-5.3 6.2s-5-2.2-5.3-6.2C3.4 7.7 7.5 5.7 9 1.5Z" fill="currentColor"/>
      <path d="M9 9.2c1.1 1.9 2.2 3 2 4.9-.2 1.7-1.4 2.7-2 2.7s-1.8-1-2-2.7c-.2-1.9.9-3 2-4.9Z" fill="rgba(6,8,11,.65)"/>
      <path d="M3 19.6h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>
    </svg>`:e==="altar"?`<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
      <circle cx="9" cy="10" r="5.6" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="9" cy="10" r="2.1" fill="currentColor"/>
      <path d="M9 1.4v2.2M9 16.4v2.2M1.4 10h2.2M14.4 10h2.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M3 19.6h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>
    </svg>`:e==="enemy"?`<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
      <path d="M9 2.4 15.8 10 9 18.8 2.2 10Z" fill="currentColor" opacity="0.92"/>
      <path d="M9 6.4 12.4 10 9 14.2 5.6 10Z" fill="rgba(6,8,11,.72)"/>
      <circle cx="9" cy="10" r="1.2" fill="currentColor"/>
    </svg>`:`<svg viewBox="0 0 18 22" fill="none" aria-hidden="true">
    <path d="M9 2.5 14.6 10 9 18.5 3.4 10Z" stroke="currentColor" stroke-width="1.6"/>
    <circle cx="9" cy="10" r="1.5" fill="currentColor"/>
  </svg>`}const As=`<span class="av-ornament" aria-hidden="true">
  <span class="av-ornament__wing av-ornament__wing--l"></span>
  <span class="av-ornament__gem"></span>
  <span class="av-ornament__wing av-ornament__wing--r"></span>
</span>`,Xa=Math.PI*2,va=Math.PI/2,q=(e,v,c)=>Math.min(c,Math.max(v,e)),J=e=>q(e,0,1),k=(e,v=0)=>{const c=Number(e);return Number.isFinite(c)?c:v},aa=e=>Math.round(k(e,0)).toLocaleString("en-US"),ya=e=>String(Math.floor(e)).padStart(2,"0");function Es(e){const v=Math.max(1,Math.round(k(e,1))),c=v%100;if(c>=11&&c<=13)return`${v}th`;const h=v%10;return`${v}${h===1?"st":h===2?"nd":h===3?"rd":"th"}`}function Ps(e){const v=Math.max(0,Math.floor(k(e,0))),c=Math.floor(v/3600),h=Math.floor(v%3600/60),p=v%60;return c>0?`${c}:${ya(h)}:${ya(p)}`:`${h}:${ya(p)}`}const Rs=[["Move",["W","A","S","D"]],["Look",["Mouse"]],["Sprint",["Shift"]],["Dodge",["Space"]],["Attack",["LMB"]],["Interact",["E"]],["Crimson Flask",["R"]],["Lock On",["Tab"]]],Ds=[["Pause",["Esc"]],["Photo Mode",["P"]],["Mute",["M"]],["Confirm",["Enter"]],["Navigate",["↑","↓"]],["Close Panel",["Esc"]]],Ya=[["59%","-6%",2.2,16,-3,70],["66%","-8%",1.6,21,-11,110],["72%","-5%",2.8,14,-7,60],["80%","-9%",1.8,19,-15,90],["87%","-6%",2.4,17,-9,130],["93%","-8%",1.5,23,-5,50],["47%","-7%",1.8,22,-17,-70],["52%","-5%",2,18,-12,40],["76%","-4%",1.2,25,-2,80]],Ns=[["12%",2.4,15,-2,50],["22%",1.6,19,-8,70],["31%",2,17,-4,-40],["42%",1.4,22,-13,30],["55%",2.2,16,-6,80],["64%",1.5,20,-11,-60],["73%",2.5,14,-3,45],["82%",1.7,21,-9,65],["90%",2,18,-5,-50],["37%",1.2,24,-15,20],["69%",1.3,23,-17,55]];function wa(e,v){return e.map(([c,h,p,m,d,o])=>`<i class="${v}" style="--x:${c};--y:${typeof h=="number"?`${h}px`:h};--s:${p}px;--d:${m}s;--dl:${d}s;--dr:${o}px"></i>`).join("")}function Hs(e){return e.map(v=>`<kbd class="av-kbd${v.length>2||v==="↑"||v==="↓"?" av-kbd--wide":""}">${v}</kbd>`).join("")}function Ja(e){return e.map(([v,c])=>`<div class="av-ctrl-row"><span class="av-ctrl-row__label">${v}</span><span class="av-ctrl-row__keys">${Hs(c)}</span></div>`).join("")}function as(e){return`<div class="av-seg" role="group" aria-label="Quality">
    ${["low","medium","high"].map(v=>`<button type="button" class="av-seg__btn" data-quality="${v}" aria-pressed="false" tabindex="-1">${v[0].toUpperCase()+v.slice(1)}</button>`).join("")}
  </div>`}function Is(e){const v=U({id:`${e}-sig-title`,className:"av-sigil av-sigil--title"}),c=U({id:`${e}-sig-load`,className:"av-sigil av-sigil--load"}),h=U({id:`${e}-sig-crest`,className:"av-sigil av-sigil--crest"}),p=U({id:`${e}-sig-pause`,className:"av-sigil av-sigil--pause"}),m=U({id:`${e}-sig-death`,className:"av-sigil av-sigil--death"}),d=U({id:`${e}-sig-end`,className:"av-sigil av-sigil--end"});return`
  <div class="av-grain" aria-hidden="true"></div>

  <!-- ─────────────── LOADING ─────────────── -->
  <section class="av-layer av-loading" id="av-loading" aria-hidden="true" aria-label="Loading">
    <div class="av-loading__bg"></div>
    <div class="av-loading__halo"></div>
    <div class="av-loading__embers" aria-hidden="true">${wa(Ns,"av-particle")}</div>
    <div class="av-loading__inner">
      <div class="av-loading__sigil">${c}</div>
      <div class="av-loading__eyebrow"><span class="av-hairline"></span><span>The Drowned Oath</span><span class="av-hairline"></span></div>
      <div class="av-loading__title">Ashen Vigil</div>
      <div class="av-loading__sub"><em>Cathedral of the Drowned Oath</em></div>
      <div class="av-loading__progress">
        <div class="av-loading__labelrow">
          <span class="av-loading__label" id="av-loading-label">Gathering the drowned light</span>
          <span class="av-loading__pct" id="av-loading-pct">0%</span>
        </div>
        <div class="av-loading__bar"><div class="av-loading__fill" id="av-loading-fill"></div><span class="av-loading__spark"></span></div>
      </div>
      <div class="av-loading__lore">“The bells of the Drowned Oath have long since fallen silent.”</div>
    </div>
    <div class="av-loading__foot"><span class="av-rule av-rule--short"></span><span>A Fully Procedural Dark Fantasy</span><span class="av-rule av-rule--short"></span></div>
  </section>

  <!-- ─────────────── HUD ─────────────── -->
  <div class="av-hud" id="av-hud" aria-hidden="true">

    <div class="av-objective">
      <div class="av-objective__area"><span class="av-diamond"></span><span id="av-area">The Drowned Courtyard</span></div>
      <div class="av-objective__rule"></div>
      <div class="av-objective__obj">
        <span class="av-objective__label">Oath</span>
        <span class="av-objective__text" id="av-objective-text">Kindle the three pyres of the Eclipse</span>
      </div>
    </div>

    <div class="av-compass" id="av-compass" aria-hidden="true">
      <div class="av-compass__frame">
        <div class="av-compass__strip" id="av-compass-strip"></div>
        <div class="av-compass__markers" id="av-compass-markers"></div>
        <div class="av-compass__needle"></div>
      </div>
    </div>

    <div class="av-vitals">
      <div class="av-vitals__medallion">${h}</div>
      <div class="av-vitals__bars">
        <div class="av-bar av-bar--hp">
          <div class="av-bar__back"></div>
          <div class="av-bar__lag" id="av-hp-lag"></div>
          <div class="av-bar__fill" id="av-hp-fill"></div>
          <div class="av-bar__gloss"></div>
          <span class="av-bar__cap av-bar__cap--l"></span><span class="av-bar__cap av-bar__cap--r"></span>
        </div>
        <div class="av-bar av-bar--stamina" id="av-stamina-bar">
          <div class="av-bar__back"></div>
          <div class="av-bar__fill" id="av-stamina-fill"></div>
          <div class="av-bar__gloss"></div>
          <span class="av-bar__cap av-bar__cap--l"></span><span class="av-bar__cap av-bar__cap--r"></span>
        </div>
      </div>
      <div class="av-vitals__flask" id="av-flask">
        ${Ls}
        <div class="av-vitals__flaskcol">
          <div class="av-vitals__flaskcount"><span class="av-x">×</span><span id="av-flasks">3</span></div>
          <div class="av-vitals__flasklabel">Crimson Flask</div>
        </div>
      </div>
    </div>

    <div class="av-wealth">
      <div class="av-beacons">
        <span class="av-beacons__label">Pyres</span>
        <span class="av-ember" data-ember="0">${da}</span>
        <span class="av-ember" data-ember="1">${da}</span>
        <span class="av-ember" data-ember="2">${da}</span>
        <span class="av-beacons__count" id="av-beacons-count">0 / 3</span>
      </div>
      <div class="av-wealth__rule"></div>
      <div class="av-runes">
        <span class="av-runes__icon">${Ss}</span>
        <div class="av-runes__col">
          <div class="av-runes__val" id="av-runes-value">0</div>
          <div class="av-runes__label">Runes</div>
        </div>
      </div>
    </div>

    <div class="av-prompt" id="av-prompt" aria-hidden="true">
      <span class="av-prompt__wing av-prompt__wing--l"></span>
      <span class="av-prompt__key" id="av-prompt-key">E</span>
      <span class="av-prompt__text" id="av-prompt-text"></span>
      <span class="av-prompt__wing av-prompt__wing--r"></span>
    </div>

    <div class="av-area-title" id="av-area-title" aria-hidden="true">
      <div class="av-area-title__kicker">The Pilgrim Enters</div>
      <h2 class="av-area-title__name" id="av-area-title-name"></h2>
      <div class="av-area-title__rule"><span></span><i></i><span></span></div>
      <div class="av-area-title__sub" id="av-area-title-sub"></div>
    </div>

    <div class="av-boss" id="av-boss" aria-hidden="true">
      <div class="av-boss__name" id="av-boss-name"></div>
      <div class="av-boss__bar">
        <div class="av-boss__back"></div>
        <div class="av-boss__lag" id="av-boss-lag"></div>
        <div class="av-boss__fill" id="av-boss-fill"></div>
        <div class="av-boss__gloss"></div>
        <span class="av-boss__cap av-boss__cap--l"></span>
        <span class="av-boss__cap av-boss__cap--r"></span>
      </div>
    </div>

    <div class="av-boss-intro" id="av-boss-intro" aria-hidden="true">
      <div class="av-boss-intro__kicker"><span class="av-hairline"></span><span>The Warden Stirs</span><span class="av-hairline"></span></div>
      <div class="av-boss-intro__name" id="av-boss-intro-name"></div>
      <div class="av-boss-intro__rule"><span></span><i></i><span></span></div>
      <div class="av-boss-intro__sub" id="av-boss-intro-sub"></div>
    </div>

    <div class="av-toast" id="av-toast" aria-hidden="true" role="status" aria-live="polite">
      <div class="av-toast__kicker" id="av-toast-kicker"></div>
      <div class="av-toast__title" id="av-toast-title"></div>
      <div class="av-toast__body" id="av-toast-body"></div>
      <div class="av-toast__mark">${da}</div>
    </div>
  </div>

  <!-- ─────────────── DAMAGE / LOW-VITALITY FX ─────────────── -->
  <div class="av-hurt" id="av-hurt" aria-hidden="true">
    <div class="av-hurt__low" id="av-hurt-low"></div>
    <div class="av-hurt__flash" id="av-hurt-flash"></div>
  </div>

  <!-- ─────────────── TITLE ─────────────── -->
  <section class="av-layer av-title" id="av-title" aria-hidden="true" aria-label="Ashen Vigil main menu">
    <div class="av-title__grad"></div>
    <div class="av-title__vignette"></div>
    <div class="av-title__embers" aria-hidden="true">${wa(Ya,"av-particle av-particle--title")}</div>
    <div class="av-title__frame">
      <header class="av-title__top">
        <div class="av-title__brand"><span class="av-title__brandmark"></span> The Drowned Oath</div>
        <div class="av-title__chapter"><span>Chapter I</span><i></i><span>The Last Dusk</span></div>
      </header>

      <div class="av-title__main">
        <div class="av-title__lockup">
          <div class="av-title__sigil">${v}</div>
          <div class="av-title__eyebrow"><span class="av-hairline av-hairline--eyebrow"></span><span>The Eclipse Remembers</span></div>
          <h1 class="av-title__name" aria-label="Ashen Vigil">
            <span class="av-title__line"><span class="av-title__word">Ashen</span></span>
            <span class="av-title__line"><span class="av-title__word">Vigil</span></span>
          </h1>
          <div class="av-title__sub">
            <span class="av-hairline av-hairline--sub"></span>
            <em>Cathedral of the Drowned Oath</em>
          </div>

          <nav class="av-title__menu" aria-label="Main menu">
            <button type="button" class="av-menu-btn av-menu-btn--primary" data-nav data-action="start" id="av-btn-start" aria-label="Enter the Vigil">
              <span class="av-menu-btn__gem"></span>
              <span class="av-menu-btn__label">Enter the Vigil</span>
              <span class="av-menu-btn__enter" aria-hidden="true">↵</span>
              <span class="av-menu-btn__sweep" aria-hidden="true"></span>
            </button>
            <div class="av-menu-rows">
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="controls">
                <span class="av-menu-btn__gem"></span>
                <span class="av-menu-btn__label">Controls</span>
                <span class="av-menu-btn__value">View</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="sound" id="av-title-sound" aria-pressed="false">
                <span class="av-menu-btn__gem"></span>
                <span class="av-menu-btn__label">Sound</span>
                <span class="av-menu-btn__value" id="av-title-sound-val">On</span>
              </button>
              <div class="av-menu-row av-menu-row--quality">
                <span class="av-menu-row__label"><span class="av-menu-btn__gem"></span>Quality</span>
                ${as()}
              </div>
            </div>
          </nav>
        </div>
        <div class="av-title__beacon" aria-hidden="true"></div>
      </div>

      <footer class="av-title__foot">
        <div class="av-title__hints">
          <span class="av-hint"><kbd class="av-kbd av-kbd--mini">↑</kbd><kbd class="av-kbd av-kbd--mini">↓</kbd> Navigate</span>
          <i class="av-dot"></i>
          <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Enter</kbd> Select</span>
          <i class="av-dot"></i>
          <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Esc</kbd> Back</span>
        </div>
        <div class="av-title__credit"><span>A Fully Procedural Dark Fantasy</span><i class="av-dot"></i><span>MMXXVI</span></div>
      </footer>
    </div>
  </section>

  <!-- ─────────────── PAUSE ─────────────── -->
  <section class="av-layer av-pause" id="av-pause" aria-hidden="true" aria-label="Paused">
    <div class="av-pause__scrim"></div>
    <div class="av-pause__panel">
      <span class="av-corner av-corner--tl"></span><span class="av-corner av-corner--tr"></span>
      <span class="av-corner av-corner--bl"></span><span class="av-corner av-corner--br"></span>
      <div class="av-pause__cols">
        <aside class="av-pause__record">
          <div class="av-pause__crest">${p}</div>
          <div class="av-kicker">The Pilgrim's Record</div>
          <div class="av-pause__area" id="av-pause-area">The Drowned Courtyard</div>
          <div class="av-pause__objective" id="av-pause-objective">Kindle the three pyres of the Eclipse</div>
          <div class="av-pause__rule"></div>
          <dl class="av-pause__stats">
            <div><dt>Pyres Kindled</dt><dd id="av-pause-pyres">0 / 3</dd></div>
            <div><dt>Vitality</dt><dd id="av-pause-hp">100 / 100</dd></div>
            <div><dt>Runes Held</dt><dd id="av-pause-runes">0</dd></div>
          </dl>
          <div class="av-pause__quote"><em>“The long dusk does not end. It only waits to be outlasted.”</em></div>
        </aside>
        <div class="av-pause__menu">
          <div class="av-kicker">The Vigil Waits</div>
          <h2 class="av-pause__title">Paused</h2>
          <div class="av-pause__rule av-pause__rule--short"></div>
          <nav class="av-pause__nav" aria-label="Pause menu">
            <button type="button" class="av-menu-btn av-menu-btn--primary av-menu-btn--pause" data-nav data-action="resume" id="av-btn-resume">
              <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Resume</span><span class="av-menu-btn__enter" aria-hidden="true">↵</span>
            </button>
            <div class="av-menu-rows">
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="controls">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Controls</span><span class="av-menu-btn__value">View</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="sound" id="av-pause-sound" aria-pressed="false">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Sound</span><span class="av-menu-btn__value" id="av-pause-sound-val">On</span>
              </button>
              <div class="av-menu-row av-menu-row--quality">
                <span class="av-menu-row__label"><span class="av-menu-btn__gem"></span>Quality</span>
                ${as()}
              </div>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="photo" id="av-pause-photo">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Photo Mode</span><span class="av-menu-btn__value">P</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="restart">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Restart Pilgrimage</span><span class="av-menu-btn__value">↺</span>
              </button>
              <button type="button" class="av-menu-btn av-menu-btn--row" data-nav data-action="quit">
                <span class="av-menu-btn__gem"></span><span class="av-menu-btn__label">Return to Title</span><span class="av-menu-btn__value">Leave</span>
              </button>
            </div>
          </nav>
        </div>
      </div>
      <footer class="av-pause__foot">
        <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Esc</kbd> Resume</span>
        <i class="av-dot"></i>
        <span class="av-hint"><kbd class="av-kbd av-kbd--mini">↑</kbd><kbd class="av-kbd av-kbd--mini">↓</kbd> Navigate</span>
        <i class="av-dot"></i>
        <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Enter</kbd> Select</span>
      </footer>
    </div>
  </section>

  <!-- ─────────────── CONTROLS ─────────────── -->
  <section class="av-layer av-controls" id="av-controls" aria-hidden="true" aria-label="Controls">
    <div class="av-controls__scrim"></div>
    <div class="av-controls__panel" role="dialog" aria-modal="true" aria-labelledby="av-controls-title">
      <span class="av-corner av-corner--tl"></span><span class="av-corner av-corner--tr"></span>
      <span class="av-corner av-corner--bl"></span><span class="av-corner av-corner--br"></span>
      <header class="av-controls__head">
        <div>
          <div class="av-kicker">The Pilgrim's Arts</div>
          <h2 class="av-controls__title" id="av-controls-title">Controls</h2>
        </div>
        <button type="button" class="av-controls__close" data-action="controls-close" aria-label="Close controls">Close <kbd class="av-kbd av-kbd--mini av-kbd--wide">Esc</kbd></button>
      </header>
      <div class="av-controls__rule"></div>
      <div class="av-controls__grid">
        <div class="av-controls__col">
          <h3 class="av-controls__group"><span class="av-diamond"></span>The Road</h3>
          <div class="av-ctrl-list">${Ja(Rs)}</div>
        </div>
        <div class="av-controls__col">
          <h3 class="av-controls__group"><span class="av-diamond"></span>The Rites</h3>
          <div class="av-ctrl-list">${Ja(Ds)}</div>
          <p class="av-controls__lore">Kindle the three pyres of the Eclipse. When the Warden bars the nave, break its guard and strike true — the drowned court remembers every step.</p>
        </div>
      </div>
      <footer class="av-controls__foot">
        <span class="av-controls__note">Mouse look engages on entering the Vigil.</span>
        <button type="button" class="av-btn av-btn--ghost" data-action="controls-close"><span class="av-menu-btn__gem"></span>Return</button>
      </footer>
    </div>
  </section>

  <!-- ─────────────── DEATH ─────────────── -->
  <section class="av-layer av-death" id="av-death" aria-hidden="true" role="alert">
    <div class="av-death__scrim"></div>
    <div class="av-death__sigil">${m}</div>
    <div class="av-death__inner">
      <div class="av-death__kicker"><span class="av-hairline"></span><span>The Oath Is Broken</span><span class="av-hairline"></span></div>
      <h2 class="av-death__title">The Vigil Claims You</h2>
      <div class="av-death__rule"><span></span><i></i><span></span></div>
      <button type="button" class="av-death__sub" id="av-death-rise" data-action="respawn"><em id="av-death-message">Rise, pilgrim.</em></button>
      <div class="av-death__hint" id="av-death-hint">The pyres still burn for the faithful</div>
    </div>
    <div class="av-death__foot"><span class="av-rule av-rule--short"></span><span>The Drowned Oath endures</span><span class="av-rule av-rule--short"></span></div>
  </section>

  <!-- ─────────────── ENDING ─────────────── -->
  <section class="av-layer av-ending" id="av-ending" aria-hidden="true" aria-label="Ending">
    <div class="av-ending__scrim"></div>
    <div class="av-ending__embers" aria-hidden="true">${wa(Ya,"av-particle av-particle--ending")}</div>
    <div class="av-ending__inner">
      <div class="av-ending__sigil">${d}</div>
      <div class="av-ending__kicker" id="av-ending-kicker"><span class="av-hairline"></span><span>The Oath Is Kept</span><span class="av-hairline"></span></div>
      <h2 class="av-ending__title" id="av-ending-title">The Eclipse Awakens</h2>
      <div class="av-ending__rule">${As}</div>
      <p class="av-ending__sub" id="av-ending-sub">The long dusk breaks, and the drowned bells fall silent at last.</p>
      <div class="av-ending__stats" id="av-ending-stats"></div>
      <div class="av-ending__actions">
        <button type="button" class="av-btn av-btn--primary" data-nav data-action="ending-restart" id="av-btn-anew">
          <span class="av-menu-btn__gem"></span><span>Begin Anew</span><span class="av-menu-btn__enter" aria-hidden="true">↵</span>
        </button>
        <button type="button" class="av-btn av-btn--ghost" data-nav data-action="ending-quit">Leave the Vigil</button>
      </div>
    </div>
    <footer class="av-ending__foot">
      <span class="av-hint"><kbd class="av-kbd av-kbd--mini av-kbd--wide">Enter</kbd> Begin Anew</span>
      <i class="av-dot"></i>
      <span class="av-ending__thanks">Thank you for keeping the vigil.</span>
    </footer>
  </section>
  `}function Fs(e={}){const v={onStart:typeof e.onStart=="function"?e.onStart:null,onResume:typeof e.onResume=="function"?e.onResume:null,onRestart:typeof e.onRestart=="function"?e.onRestart:null,onQuit:typeof e.onQuit=="function"?e.onQuit:null,onToggleMute:typeof e.onToggleMute=="function"?e.onToggleMute:null,onQuality:typeof e.onQuality=="function"?e.onQuality:null,onPhoto:typeof e.onPhoto=="function"?e.onPhoto:null,onRespawn:typeof e.onRespawn=="function"?e.onRespawn:null,onUiClick:typeof e.onUiClick=="function"?e.onUiClick:null,onUiMove:typeof e.onUiMove=="function"?e.onUiMove:null},c=(a,...s)=>{const n=v[a];n&&n(...s)},h=a=>{a==="click"?c("onUiClick"):a==="move"&&c("onUiMove");try{window.dispatchEvent(new CustomEvent("av:ui",{detail:{type:a}}))}catch{}};let p=document.getElementById("ui-root");p||(p=document.createElement("div"),p.id="ui-root",document.body.appendChild(p)),p.querySelectorAll(":scope > .av-ui").forEach(a=>a.remove());const m="av"+Math.floor(Math.random()*1e6),d=document.createElement("div");d.className="av-ui",d.id="av-ui",d.innerHTML=Is(m),p.appendChild(d);const o=a=>d.querySelector("#"+a),t={root:d,loading:o("av-loading"),loadingLabel:o("av-loading-label"),loadingPct:o("av-loading-pct"),loadingFill:o("av-loading-fill"),hud:o("av-hud"),area:o("av-area"),objective:o("av-objective-text"),compass:o("av-compass"),compassFrame:d.querySelector(".av-compass__frame"),compassStrip:o("av-compass-strip"),compassMarkers:o("av-compass-markers"),hpFill:o("av-hp-fill"),hpLag:o("av-hp-lag"),staminaBar:o("av-stamina-bar"),staminaFill:o("av-stamina-fill"),flask:o("av-flask"),flasks:o("av-flasks"),runes:o("av-runes-value"),beacons:d.querySelector(".av-beacons"),beaconsCount:o("av-beacons-count"),embers:[...d.querySelectorAll(".av-ember")],prompt:o("av-prompt"),promptKey:o("av-prompt-key"),promptText:o("av-prompt-text"),areaTitle:o("av-area-title"),areaTitleName:o("av-area-title-name"),areaTitleSub:o("av-area-title-sub"),boss:o("av-boss"),bossName:o("av-boss-name"),bossFill:o("av-boss-fill"),bossLag:o("av-boss-lag"),bossIntro:o("av-boss-intro"),bossIntroName:o("av-boss-intro-name"),bossIntroSub:o("av-boss-intro-sub"),toast:o("av-toast"),toastKicker:o("av-toast-kicker"),toastTitle:o("av-toast-title"),toastBody:o("av-toast-body"),hurtLow:o("av-hurt-low"),hurtFlash:o("av-hurt-flash"),title:o("av-title"),btnStart:o("av-btn-start"),titleSound:o("av-title-sound"),titleSoundVal:o("av-title-sound-val"),pause:o("av-pause"),btnResume:o("av-btn-resume"),pauseArea:o("av-pause-area"),pauseObjective:o("av-pause-objective"),pausePyres:o("av-pause-pyres"),pauseHp:o("av-pause-hp"),pauseRunes:o("av-pause-runes"),pauseSound:o("av-pause-sound"),pauseSoundVal:o("av-pause-sound-val"),pausePhoto:o("av-pause-photo"),controls:o("av-controls"),death:o("av-death"),deathRise:o("av-death-rise"),deathMessage:o("av-death-message"),deathHint:o("av-death-hint"),ending:o("av-ending"),endingKicker:o("av-ending-kicker"),endingTitle:o("av-ending-title"),endingSub:o("av-ending-sub"),endingStats:o("av-ending-stats"),btnAnew:o("av-btn-anew")},S=new URLSearchParams(typeof location<"u"?location.search:""),G=["low","medium","high"].includes(S.get("q"))?S.get("q"):"high";let H=!1,I=!1,$=!1,C=!1,y=!1,A="title",T=!1,f=!1,g=G,_=!1,P=!1,N=!1,E=!1,F=!1,M=0,R=0,O=0,sa=0,ta=0,ua=0,ea=0,na=0,K=[],ia=167,$a=240,oa=[],pa=[],xa=[];const i={hp:null,maxHp:null,stamina:null,maxStamina:null,flasks:null,maxFlasks:null,runes:null,beacons:null,beaconsTotal:null,objective:null,areaName:null,heading:null,playerX:null,playerZ:null,lowHp:null,runesPulse:0,promptText:null,promptKey:null,loadingProgress:-1,loadingLabel:null,bossName:null,bossHp:null,bossMaxHp:null,toastTitle:null,toastBody:null,toastKicker:null},ss={0:"N",90:"E",180:"S",270:"W"},ts={45:"NE",135:"SE",225:"SW",315:"NW"};function es(){let a="";for(let s=-270;s<=270;s+=15){const n=(s%360+360)%360,l=n%90===0,b=n%45===0&&!l;a+=`<span class="${l?"av-compass__tick av-compass__tick--major":b?"av-compass__tick av-compass__tick--mid":"av-compass__tick"}" data-angle="${s}"></span>`,l?a+=`<span class="${n===0?"av-compass__card av-compass__card--north":"av-compass__card"}" data-angle="${s}">${ss[n]}</span>`:b&&(a+=`<span class="av-compass__card av-compass__card--inter" data-angle="${s}">${ts[n]}</span>`)}t.compassStrip.innerHTML=a,xa=[...t.compassStrip.children].map(s=>({el:s,angle:Number(s.dataset.angle)}))}function fa(){const a=t.compassFrame.clientWidth||480;$a=a/2,ia=a*.4/va;for(const s of xa)s.el.style.left=`calc(50% + ${s.angle*Math.PI*ia/180}px)`;i.heading!=null&&Ta(i.heading,!0),La(Ma)}function ns(a){let s=(a+Math.PI)%Xa;return s<0&&(s+=Xa),s-Math.PI}function Ta(a,s=!1){const n=ns(k(a,0));!s&&i.heading!=null&&Math.abs(n-i.heading)<6e-4||(i.heading=n,t.compassStrip.style.transform=`translate3d(${(-n*ia).toFixed(2)}px,0,0)`)}let Ma=[];function La(a){const s=Array.isArray(a)?a:[];for(;oa.length<s.length;){const n=document.createElement("span");n.className="av-marker",n.innerHTML='<span class="av-marker__icon"></span><span class="av-marker__stem"></span>',t.compassMarkers.appendChild(n),oa.push({el:n,icon:n.firstElementChild,kind:null}),pa.push(null)}for(let n=0;n<oa.length;n++){const l=oa[n],b=s[n];if(!b||typeof b!="object"){l.el.style.display!=="none"&&(l.el.style.display="none");continue}const r=String(b.kind||"objective").toLowerCase();l.kind!==r&&(l.kind=r,l.icon.innerHTML=Cs(r),l.el.className=`av-marker av-marker--${r}`);const w=k(b.bearing,0),x=q(w,-va,va),D=Math.abs(w)>va+.001,ka=$a+x*ia,Y=Math.round(ka*2)/2;pa[n]!==Y&&(pa[n]=Y,l.el.style.left=`${Y}px`),l.el.style.display="",l.el.classList.toggle("is-edge",D),l.el.classList.toggle("is-ahead",Math.abs(w)<.12),l.el.setAttribute("aria-hidden","true")}}function is(a){Ma=a,a!==void 0&&La(a)}function ba(a){const s=!!a;_=s;for(const[n,l]of[[t.titleSound,t.titleSoundVal],[t.pauseSound,t.pauseSoundVal]])!n||!l||(n.setAttribute("aria-pressed",s?"true":"false"),n.classList.toggle("is-off",s),l.textContent=s?"Off":"On")}function Sa(){ba(!_),c("onToggleMute")}function Ca(){for(const a of d.querySelectorAll("button[data-quality]")){const s=a.dataset.quality===g;a.classList.toggle("is-active",s),a.setAttribute("aria-pressed",s?"true":"false"),a.tabIndex=s?0:-1}}function ha(a){const s=String(a||"").toLowerCase();["low","medium","high"].includes(s)&&(g=s,Ca())}const V=a=>{const s=document.activeElement;return!!(s&&a&&a.contains(s))};function Q(){const a=document.activeElement;a&&d.contains(a)&&typeof a.blur=="function"&&a.blur()}function la(a,s=30){a&&(clearTimeout(a._avFocusT),a._avFocusT=setTimeout(()=>{if(a&&a.isConnected&&a.offsetParent!==null)try{a.focus({preventScroll:!0})}catch{}},s))}function ra(a){a&&clearTimeout(a._avFocusT)}function j(a,s){a.classList.remove(s),a.offsetWidth,a.classList.add(s)}function os(a=0,s){const n=J(k(a,0));s!=null&&String(s)!==i.loadingLabel&&(i.loadingLabel=String(s),t.loadingLabel.textContent=i.loadingLabel||"Gathering the drowned light"),n!==i.loadingProgress&&(i.loadingProgress=n,t.loadingFill.style.transform=`scaleX(${n.toFixed(4)})`,t.loadingPct.textContent=`${Math.round(n*100)}%`),H||(H=!0,t.loading.classList.add("is-visible"),t.loading.setAttribute("aria-hidden","false"))}function ls(){H&&(H=!1,t.loading.classList.remove("is-visible"),t.loading.setAttribute("aria-hidden","true"))}function Aa(){N=!1,clearTimeout(ea),t.title.classList.remove("is-starting")}function rs(){C&&Z(!1),f&&_a(),T&&ga(),y&&B(!1),$&&ma(),Aa(),I=!0,j(t.title,"is-visible"),t.title.setAttribute("aria-hidden","false"),la(t.btnStart,420)}function cs(){Aa(),ra(t.btnStart),y&&A==="title"&&B(!1),I&&(I=!1,t.title.classList.remove("is-visible"),t.title.setAttribute("aria-hidden","true"),V(t.title)&&Q())}function Ea(){$||($=!0,t.hud.classList.add("is-visible"),t.hud.setAttribute("aria-hidden","false"),fa())}function ma(){$&&($=!1,t.hud.classList.remove("is-visible"),t.hud.setAttribute("aria-hidden","true"))}function ds(a){a?Ea():ma()}function Pa(a,s,n){return i[n]===s?!1:(i[n]=s,a.textContent=s,!0)}function Ra(a){if(!a||typeof a!="object")return;const s=Math.max(1,k(a.maxHp,i.maxHp??100)),n=q(k(a.hp,i.hp??s),0,Math.max(s,1));if(n!==i.hp||s!==i.maxHp){const r=J(n/s),w=`scaleX(${r.toFixed(4)})`;t.hpFill.style.transform=w,t.hpLag.style.transform=w,i.hp=n,i.maxHp=s;const x=r<=.28&&n>0;x!==i.lowHp&&(i.lowHp=x,t.hurtLow.classList.toggle("is-low",x))}const l=Math.max(1,k(a.maxStamina,i.maxStamina??100)),b=q(k(a.stamina,i.stamina??l),0,l);if(b!==i.stamina||l!==i.maxStamina){const r=J(b/l);t.staminaFill.style.transform=`scaleX(${r.toFixed(4)})`,t.staminaBar.classList.toggle("is-full",r>=.999),i.stamina=b,i.maxStamina=l}if(a.flasks!==void 0){const r=Math.max(0,Math.round(k(a.flasks,i.flasks??0)));r!==i.flasks&&(i.flasks=r,i.maxFlasks=Math.max(0,Math.round(k(a.maxFlasks,i.maxFlasks??r))),t.flasks.textContent=String(r),t.flask.classList.toggle("is-empty",r<=0),t.flask.classList.toggle("is-low",r===1))}if(a.runes!==void 0){const r=Math.round(k(a.runes,i.runes??0));if(r!==i.runes){const w=i.runes!=null&&r>i.runes;i.runes=r,t.runes.textContent=aa(r),w&&(t.runes.classList.remove("is-pulse"),t.runes.offsetWidth,t.runes.classList.add("is-pulse"))}}if(a.beacons!==void 0||a.beaconsTotal!==void 0){const r=Math.max(0,Math.min(3,Math.round(k(a.beaconsTotal,i.beaconsTotal??3)))),w=q(Math.round(k(a.beacons,i.beacons??0)),0,Math.max(r,0));if(w!==i.beacons||r!==i.beaconsTotal){i.beacons=w,i.beaconsTotal=r;for(let x=0;x<t.embers.length;x++){const D=x<w;t.embers[x].classList.toggle("is-lit",D),t.embers[x].classList.toggle("is-hidden",x>=r)}t.beaconsCount.textContent=`${w} / ${r}`,t.beacons.classList.toggle("is-complete",r>0&&w>=r)}}if(typeof a.areaName=="string"&&a.areaName&&Pa(t.area,a.areaName,"areaName"),typeof a.objective=="string"&&a.objective&&Pa(t.objective,a.objective,"objective"),a.heading!==void 0&&Ta(a.heading),a.markers!==void 0&&is(a.markers),a.player&&typeof a.player=="object"&&(i.playerX=k(a.player.x,0),i.playerZ=k(a.player.z,0)),a.boss&&typeof a.boss=="object"){const r=a.boss;!Ha()||r.name&&i.bossName!==r.name?Fa(r.name,r.hp,r.maxHp):ja(r.hp,r.maxHp)}}function vs(a,s="E"){const n=a==null?"":String(a).trim();if(!n){P&&(P=!1,t.prompt.classList.remove("is-visible"),t.prompt.setAttribute("aria-hidden","true"));return}const l=String(s??"E").trim().toUpperCase()||"E";i.promptText!==n&&(i.promptText=n,t.promptText.textContent=n),i.promptKey!==l&&(i.promptKey=l,t.promptKey.textContent=l,t.promptKey.classList.toggle("is-wide",l.length>1)),P||(P=!0,t.prompt.classList.add("is-visible"),t.prompt.setAttribute("aria-hidden","false"))}function Da(){clearTimeout(R),t.areaTitle.classList.remove("is-visible"),t.areaTitle.setAttribute("aria-hidden","true")}function us(a,s){const n=a==null?"":String(a);if(!n)return;t.areaTitleName.textContent=n;const l=s==null?"":String(s);t.areaTitleSub.textContent=l,t.areaTitleSub.style.display=l?"":"none",clearTimeout(R),j(t.areaTitle,"is-visible"),t.areaTitle.setAttribute("aria-hidden","false"),R=setTimeout(()=>{t.areaTitle.classList.remove("is-visible"),t.areaTitle.setAttribute("aria-hidden","true")},4700)}function ps(a={}){if(!a||typeof a!="object")return;const s=Math.max(1400,k(a.duration,6500));K.push({kicker:a.kicker?String(a.kicker):"",title:a.title?String(a.title):"",body:a.body?String(a.body):"",duration:s}),K.length>6&&K.shift(),E||Na()}function Na(){clearTimeout(sa),clearTimeout(ta);const a=K.shift();if(!a){E=!1;return}E=!0,t.toastKicker.textContent=a.kicker,t.toastKicker.style.display=a.kicker?"":"none",t.toastTitle.textContent=a.title,t.toastTitle.style.display=a.title?"":"none",t.toastBody.textContent=a.body,t.toastBody.style.display=a.body?"":"none",j(t.toast,"is-visible"),t.toast.setAttribute("aria-hidden","false"),sa=setTimeout(()=>{t.toast.classList.remove("is-visible"),t.toast.setAttribute("aria-hidden","true"),ta=setTimeout(()=>Na(),560)},a.duration)}function fs(){K=[],E=!1,clearTimeout(sa),clearTimeout(ta),t.toast.classList.remove("is-visible"),t.toast.setAttribute("aria-hidden","true")}const Ha=()=>t.boss.classList.contains("is-visible");function Ia(a,s){const n=Math.max(1,k(s,i.bossMaxHp??100)),l=q(k(a,i.bossHp??n),0,n);if(l===i.bossHp&&n===i.bossMaxHp)return;const b=J(l/n),r=`scaleX(${b.toFixed(4)})`;t.bossFill.style.transform=r,t.bossLag.style.transform=r,i.bossHp=l,i.bossMaxHp=n,t.boss.classList.toggle("is-low",b<=.25&&b>0),t.boss.classList.toggle("is-dead",b<=0)}function Fa(a,s,n,l){a!=null&&String(a)!==i.bossName?(i.bossName=String(a),t.bossName.textContent=i.bossName):i.bossName||(i.bossName="The Warden",t.bossName.textContent=i.bossName),l!=null&&(i.bossSubtitle=String(l));const b=Ha();i.bossHp=null,i.bossMaxHp=null;const r=Math.max(1,k(n,100)),w=q(k(s,r),0,r);Ia(w,r),b||(t.boss.classList.remove("is-low","is-dead"),j(t.boss,"is-visible"),t.boss.setAttribute("aria-hidden","false")),d.classList.add("has-boss")}function ja(a,s){a!=null&&Ia(a,s??i.bossMaxHp??100)}function bs(){clearTimeout(O),t.boss.classList.remove("is-visible","is-low","is-dead"),t.boss.setAttribute("aria-hidden","true"),t.bossIntro.classList.remove("is-visible"),t.bossIntro.setAttribute("aria-hidden","true"),d.classList.remove("has-boss"),i.bossHp=null,i.bossMaxHp=null,i.bossName=null}function hs(a,s){const n=a==null?"":String(a);if(!n)return;Da(),t.bossIntroName.textContent=n;const l=s==null?"":String(s);t.bossIntroSub.textContent=l,t.bossIntroSub.style.display=l?"":"none",clearTimeout(O),j(t.bossIntro,"is-visible"),t.bossIntro.setAttribute("aria-hidden","false"),O=setTimeout(()=>{t.bossIntro.classList.remove("is-visible"),t.bossIntro.setAttribute("aria-hidden","true")},3600)}function ms(a=.5){const n=.32+.68*J(k(a,.5));(!F||n>=M)&&(M=n,t.hurtFlash.style.opacity=n.toFixed(3)),F=!0,t.hurtFlash.classList.add("is-hit"),clearTimeout(ua),ua=setTimeout(()=>{F=!1,M=0,t.hurtFlash.classList.remove("is-hit"),t.hurtFlash.style.opacity="0"},100)}function gs(a={}){const s=a&&typeof a=="object"?a:{};f&&_a(),C&&Z(!1),y&&B(!1),T=!0;const n=s.message?String(s.message):"Rise, pilgrim.";t.deathMessage&&(t.deathMessage.textContent=n);const l=!!v.onRespawn;t.death.classList.toggle("is-interactive",l),t.deathRise.tabIndex=l?0:-1,t.deathRise.setAttribute("aria-label",l?`${n} — return to the last pyre`:n),t.deathHint.textContent=l?s.deaths!=null?`${Es(s.deaths)} fall · Press E, Enter or click to rise`:"Press E, Enter or click to rise":"The pyres still burn for the faithful",j(t.death,"is-visible"),t.death.setAttribute("aria-hidden","false"),d.classList.add("is-dead"),clearTimeout(R),t.areaTitle.classList.remove("is-visible"),t.bossIntro.classList.remove("is-visible"),Q(),l&&la(t.deathRise,1100)}function ga(){T&&(T=!1,clearTimeout(t.deathRise._avFocusT),t.death.classList.remove("is-visible","is-interactive"),t.death.setAttribute("aria-hidden","true"),d.classList.remove("is-dead"),V(t.death)&&Q())}function _s(a){const s=a.elapsed??a.time,n=a.beacons??i.beacons??0,l=a.beaconsTotal??i.beaconsTotal??3,b=a.kills??a.enemiesSlain??0,r=a.deaths??0,w=a.runes??i.runes??0,x=[["Time in the Vigil",s==null?"—":Ps(s)],["Pyres Kindled",`${Math.round(k(n,0))} / ${Math.round(k(l,3))}`],["Foes Felled",aa(b)],["Deaths",aa(r)],["Runes Gathered",aa(w)]];if(Array.isArray(a.stats))for(const D of a.stats)D&&typeof D=="object"&&D.label!=null&&x.push([String(D.label),String(D.value??"—")]);t.endingStats.innerHTML=x.map(([D,ka],Y)=>`<div class="av-stat" style="--i:${Y}"><span class="av-stat__value">${ka}</span><span class="av-stat__label">${D}</span></div>`).join("")}function ks(a={}){const s=a&&typeof a=="object"?a:{};T&&ga(),C&&Z(!1),y&&B(!1);const n=s.kicker?String(s.kicker):"The Oath Is Kept";t.endingKicker.innerHTML=`<span class="av-hairline"></span><span>${n}</span><span class="av-hairline"></span>`,t.endingTitle.textContent=s.title?String(s.title):"The Eclipse Awakens",t.endingSub.textContent=s.subtitle?String(s.subtitle):"The long dusk breaks, and the drowned bells fall silent at last.",_s(s),f=!0,j(t.ending,"is-visible"),t.ending.setAttribute("aria-hidden","false"),d.classList.add("is-ending"),clearTimeout(na),na=setTimeout(()=>{if(f&&t.btnAnew)try{t.btnAnew.focus({preventScroll:!0})}catch{}},500)}function _a(){f&&(f=!1,clearTimeout(na),ra(t.btnAnew),t.ending.classList.remove("is-visible"),t.ending.setAttribute("aria-hidden","true"),d.classList.remove("is-ending"),V(t.ending)&&Q())}function Ba(){t.pauseArea.textContent=i.areaName||"The Drowned Courtyard",t.pauseObjective.textContent=i.objective||"Kindle the three pyres of the Eclipse";const a=i.beacons??0,s=i.beaconsTotal??3;t.pausePyres.textContent=`${a} / ${s}`,t.pauseHp.textContent=`${Math.round(i.hp??100)} / ${Math.round(i.maxHp??100)}`,t.pauseRunes.textContent=aa(i.runes??0)}function Z(a){const s=!!a;if(s===C){s&&Ba();return}if(s){if(f||T)return;y&&B(!1),Ba(),C=!0,d.classList.add("is-paused"),j(t.pause,"is-visible"),t.pause.setAttribute("aria-hidden","false"),la(t.btnResume,80)}else ra(t.btnResume),C=!1,d.classList.remove("is-paused"),t.pause.classList.remove("is-visible"),t.pause.setAttribute("aria-hidden","true"),y&&A==="pause"&&B(!1),V(t.pause)&&Q()}function ys(){Z(!0)}let W=null;function Oa(a="title",s=null){A=a,W=s||document.activeElement,y=!0,d.classList.add("is-controls"),j(t.controls,"is-visible"),t.controls.setAttribute("aria-hidden","false");const n=t.controls.querySelector(".av-controls__close");la(n,60)}function B(a=!0){if(y){if(ra(t.controls.querySelector(".av-controls__close")),y=!1,d.classList.remove("is-controls"),t.controls.classList.remove("is-visible"),t.controls.setAttribute("aria-hidden","true"),a){const s=W&&W.isConnected?W:A==="pause"?t.btnResume:t.btnStart;if((A==="pause"?t.pause:t.title).classList.contains("is-visible"))try{s.focus({preventScroll:!0})}catch{}}W=null}}function ws(a){return[...a.querySelectorAll("button[data-nav], button[data-quality]")].filter(s=>s.hidden||s.disabled||s.offsetParent===null?!1:s.dataset.quality?s.classList.contains("is-active"):!0)}function z(a,s){const n=ws(s);if(!n.length)return;let l=n.indexOf(document.activeElement),b;l===-1?b=a>0?0:n.length-1:b=(l+a+n.length)%n.length;try{n[b].focus({preventScroll:!0})}catch{}}function Va(a){const s=document.activeElement;if(!s||!s.dataset||!s.dataset.quality||!d.contains(s))return!1;const n=s.closest(".av-seg");if(!n)return!1;const l=[...n.querySelectorAll("button[data-quality]")];let b=l.indexOf(s);b=(b+(a==="ArrowRight"?1:-1)+l.length)%l.length;const r=l[b];if(!r)return!0;try{r.focus({preventScroll:!0})}catch{}return r.dataset.quality!==g&&(ha(r.dataset.quality),h("click"),c("onQuality",r.dataset.quality)),!0}function $s(){return y?"controls":f?"ending":C?"pause":I?"title":""}function ca(a,s){const n=[...s.querySelectorAll('button:not([disabled]):not([hidden]):not([tabindex="-1"]), [href]:not([tabindex="-1"])')].filter(w=>w.offsetParent!==null&&!w.closest("[hidden]"));if(!n.length)return;const l=n[0],b=n[n.length-1],r=document.activeElement;a.shiftKey?(r===l||!s.contains(r))&&(a.preventDefault(),b.focus()):(r===b||!s.contains(r))&&(a.preventDefault(),l.focus())}function qa(a){if(a.metaKey||a.ctrlKey||a.altKey)return;const s=a.key,n=s==="Escape"||s==="Esc",l=$s();if(!l&&T&&v.onRespawn&&(s==="Enter"||s===" "||s==="e"||s==="E")){document.activeElement===t.deathRise&&(s==="Enter"||s===" ")||(a.preventDefault(),a.stopPropagation(),a.repeat||c("onRespawn"));return}if(l){if(s==="m"||s==="M"){a.repeat||Sa(),a.preventDefault(),a.stopPropagation();return}if(l==="controls"){if(n||s==="Backspace"){a.preventDefault(),a.stopPropagation(),B(!0);return}if(s==="Tab"){ca(a,t.controls),a.stopPropagation();return}a.stopPropagation();return}if(l==="title"){if(n){a.stopPropagation();return}if(s==="ArrowDown"||s==="ArrowUp"){a.preventDefault(),a.stopPropagation(),z(s==="ArrowDown"?1:-1,t.title);return}if(s==="ArrowLeft"||s==="ArrowRight"){Va(s)?(a.preventDefault(),a.stopPropagation()):(a.preventDefault(),a.stopPropagation(),z(s==="ArrowRight"?1:-1,t.title));return}if(s==="Tab"){ca(a,t.title),a.stopPropagation();return}if(s==="Enter"||s===" "){V(t.title)||(a.preventDefault(),a.stopPropagation(),Ua());return}a.stopPropagation();return}if(l==="pause"){if(n){a.preventDefault(),a.stopPropagation(),a.repeat||c("onResume");return}if(s==="ArrowDown"||s==="ArrowUp"){a.preventDefault(),a.stopPropagation(),z(s==="ArrowDown"?1:-1,t.pause);return}if(s==="ArrowLeft"||s==="ArrowRight"){Va(s)?(a.preventDefault(),a.stopPropagation()):(a.preventDefault(),a.stopPropagation(),z(s==="ArrowRight"?1:-1,t.pause));return}if(s==="Tab"){ca(a,t.pause),a.stopPropagation();return}if(s==="Enter"||s===" "){V(t.pause)||(a.preventDefault(),a.stopPropagation(),c("onResume"));return}a.stopPropagation();return}if(l==="ending"){if(s==="ArrowDown"||s==="ArrowUp"||s==="ArrowLeft"||s==="ArrowRight"){a.preventDefault(),a.stopPropagation(),z(s==="ArrowDown"||s==="ArrowRight"?1:-1,t.ending);return}if(s==="Tab"){ca(a,t.ending),a.stopPropagation();return}if(s==="Enter"||s===" "){V(t.ending)||(a.preventDefault(),a.stopPropagation(),c("onRestart"));return}a.stopPropagation()}}}function Ua(){!I||N||(N=!0,t.title.classList.add("is-starting"),clearTimeout(ea),ea=setTimeout(()=>{N=!1,t.title.classList.remove("is-starting")},1800),c("onStart"))}function xs(a,s){switch(a){case"start":Ua();break;case"controls":Oa(s&&t.pause.contains(s)?"pause":"title",s);break;case"controls-close":B(!0);break;case"sound":Sa();break;case"resume":c("onResume");break;case"restart":c("onRestart");break;case"quit":c("onQuit");break;case"photo":c("onPhoto");break;case"ending-restart":c("onRestart");break;case"ending-quit":c("onQuit");break;case"respawn":T&&c("onRespawn");break}}function Ga(a){const s=a.target instanceof Element?a.target.closest("[data-action], [data-quality]"):null;if(!(!s||!d.contains(s))&&!s.disabled){if(h("click"),s.dataset.quality){const n=s.dataset.quality;n!==g&&(ha(n),c("onQuality",n));return}xs(s.dataset.action,s)}}let X=null;function Ka(a){const s=a.target instanceof Element?a.target.closest("button"):null;!s||!d.contains(s)||s===X||(X=s,s.disabled||h("move"))}function Qa(a){X&&!X.contains(a.relatedTarget)&&(X=null)}function Za(){fa()}return window.addEventListener("keydown",qa,!0),d.addEventListener("click",Ga),d.addEventListener("pointerover",Ka),d.addEventListener("pointerout",Qa),window.addEventListener("resize",Za),t.pausePhoto&&!v.onPhoto&&(t.pausePhoto.style.display="none"),es(),Ca(),ba(!1),fa(),Ra({hp:100,maxHp:100,stamina:100,maxStamina:100,flasks:3,maxFlasks:3,runes:0,beacons:0,beaconsTotal:3,objective:"Kindle the three pyres of the Eclipse",areaName:"The Drowned Courtyard",heading:0,markers:[]}),{setLoading:os,hideLoading:ls,showTitle:rs,hideTitle:cs,showHUD:Ea,hideHUD:ma,setHUDVisible:ds,updateHUD:Ra,setPrompt:vs,showAreaTitle:us,hideAreaTitle:Da,showToast:ps,showBoss:Fa,updateBoss:ja,hideBoss:bs,showBossIntro:hs,flashDamage:ms,showDeath:gs,hideDeath:ga,showEnding:ks,hideEnding:_a,setPaused:Z,showPause:ys,setMuted:ba,setQuality:ha,getQuality:()=>g,getTitleVisible:()=>I,isHUDVisible:()=>$,isPaused:()=>C,openControls:Oa,closeControls:B,clearToasts:fs,destroy(){clearTimeout(R),clearTimeout(O),clearTimeout(sa),clearTimeout(ta),clearTimeout(ua),clearTimeout(ea),clearTimeout(na),window.removeEventListener("keydown",qa,!0),window.removeEventListener("resize",Za),d.removeEventListener("click",Ga),d.removeEventListener("pointerover",Ka),d.removeEventListener("pointerout",Qa),d.remove()}}}export{Fs as createUI,Fs as default};
