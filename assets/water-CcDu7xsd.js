import{P as we,u as b,v as xe,L as j,H as ye,N as Se,k as Fe,w as d,V as s,W as w,t as Z,i as U,e as L,x as Ce,y as Me,M as Re,z as be,G as De,A as Ne,I as We,J as D}from"./index-DChw4PXk.js";import{W as ke,T as O,g as ze,a as Te}from"./natureTextures--m0GYB0u.js";const X=12,Ae=.003,Le=`
  uniform mat4 uTextureMatrix;
  varying vec3 vWorld;
  varying vec4 vRefl;
  varying float vViewDist;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vRefl = uTextureMatrix * wp;
    vec4 mv = viewMatrix * wp;
    vViewDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`,Pe=`
  precision highp float;

  uniform sampler2D tReflection;
  uniform sampler2D tNormal;
  uniform sampler2D tFoam;
  uniform float uTime;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogMode;      // 0 none, 1 exp2, 2 linear
  uniform float uFogDensity;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec4 uRipples[12];   // x, z, birthTime, strength
  uniform vec4 uContacts[12];  // x, z, radius, foam
  uniform vec4 uCauseway;      // halfW, minZ, maxZ, unused
  uniform vec4 uShore;         // sideShoreX, backShoreZ, frontBankZ, stairsZ
  uniform vec2 uBankBlend;     // stairsHalfW, bankHalfW
  uniform float uRain;
  uniform float uReflectStrength;
  uniform float uDistort;
  uniform float uNormalScale;
  uniform float uSparkle;
  uniform vec3 uDeepColor;
  uniform vec3 uScatterColor;
  uniform vec3 uFoamColor;

  varying vec3 vWorld;
  varying vec4 vRefl;
  varying float vViewDist;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 hash22(vec2 p) {
    float n = hash21(p);
    return vec2(n, hash21(p + 17.13 + n * 3.71));
  }

  // Signed distance to the nearest shoreline / obstacle water-contact.
  float shoreDist(vec2 p) {
    float ax = abs(p.x);
    float cwX = ax - uCauseway.x;
    float cwZ = max(uCauseway.y - p.y, p.y - uCauseway.z);
    float sd = max(cwX, cwZ);
    sd = min(sd, uShore.x - ax);
    sd = min(sd, uShore.y - p.y);
    float frontSd = mix(p.y - uShore.w, p.y - uShore.z, smoothstep(uBankBlend.x, uBankBlend.y, ax));
    sd = min(sd, frontSd);
    for (int i = 0; i < 12; i++) {
      vec4 c = uContacts[i];
      sd = min(sd, length(p - c.xy) - c.z);
    }
    return sd;
  }

  // Expanding interactive ripple rings (footsteps, wading, splashes).
  vec2 rippleGrad(vec2 p, float t) {
    vec2 g = vec2(0.0);
    for (int i = 0; i < 12; i++) {
      vec4 rp = uRipples[i];
      float age = t - rp.z;
      if (rp.w > 0.001 && age > 0.0 && age < 5.5) {
        vec2 dv = p - rp.xy;
        float d = length(dv) + 1e-4;
        float fade = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(4.2, 5.5, age));
        float rad = 0.28 + age * 1.15;
        float w = 0.3 + age * 0.26;
        float env = exp(-pow((d - rad) / w, 2.0)) * exp(-age * 0.72) * fade;
        g += (dv / d) * cos((d - rad) * 7.6) * env * rp.w;
        float rad2 = rad * 0.6;
        float env2 = exp(-pow((d - rad2) / (w * 0.82), 2.0)) * exp(-age * 0.92) * fade;
        g += (dv / d) * cos((d - rad2) * 10.4) * env2 * rp.w * 0.5;
      }
    }
    return g;
  }

  // Sparse procedural rain-drop rings on a jittered grid.
  vec2 rainRings(vec2 p, float t, float cell, float seed, float density) {
    vec2 q = p / cell;
    vec2 base = floor(q);
    vec2 g = vec2(0.0);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = base + vec2(float(i), float(j));
        vec2 h = hash22(c + seed);
        if (h.x > density) continue;
        float period = 1.15 + h.y * 1.45;
        float age = mod(t * (0.8 + 0.45 * h.x) + h.x * 23.0 + h.y * 11.0, period);
        vec2 center = (c + 0.2 + 0.62 * hash22(c + seed + 19.7)) * cell;
        vec2 dv = p - center;
        float d = length(dv) + 1e-4;
        float rad = 0.035 + age * 0.6;
        float w = 0.045 + age * 0.08;
        float env = smoothstep(0.0, 0.045, age) * exp(-age * 2.1) * exp(-pow((d - rad) / w, 2.0));
        g += (dv / d) * cos((d - rad) * 36.0) * env;
      }
    }
    return g;
  }

  vec3 sampleRefl(vec2 uv) {
    return texture2D(tReflection, clamp(uv, vec2(0.002), vec2(0.998))).rgb;
  }

  void main() {
    vec2 p = vWorld.xz;
    float t = uTime;

    // ── Wind chop mask: calm mirror-like patches vs wind-roughened water
    float windN = texture2D(tFoam, p * 0.032 + vec2(t * 0.0035, t * 0.002)).r;
    float windN2 = texture2D(tFoam, p * 0.075 - vec2(t * 0.006, 0.0)).g;
    float windMask = clamp(0.32 + 0.95 * windN + 0.22 * windN2, 0.2, 1.35);

    // ── Layered procedural ripple normal field (scrolling tileable gradients)
    vec2 n1 = texture2D(tNormal, p * 0.062 + vec2(t * 0.0095, t * 0.0048)).rg * 2.0 - 1.0;
    vec2 n2 = texture2D(tNormal, p * 0.148 + vec2(-t * 0.0145, t * 0.0098)).rg * 2.0 - 1.0;
    vec2 n3 = texture2D(tNormal, p * 0.335 + vec2(t * 0.026, -t * 0.017)).rg * 2.0 - 1.0;
    vec2 micro = n1 * 0.52 + n2 * 0.31 + n3 * 0.17;

    // ── Long slow swells (gentle, mostly for shading)
    vec2 d1 = normalize(vec2(0.82, 0.42));
    vec2 d2 = normalize(vec2(-0.46, 0.88));
    vec2 d3 = normalize(vec2(0.58, -0.76));
    vec2 swell = d1 * cos(dot(p, d1) * 0.52 - t * 0.62) * 0.05
               + d2 * cos(dot(p, d2) * 0.83 - t * 0.80 + 1.7) * 0.032
               + d3 * cos(dot(p, d3) * 1.37 - t * 1.05 + 4.1) * 0.022;

    // ── Interactive ripples + rain
    vec2 rip = rippleGrad(p, t);
    vec2 rain = vec2(0.0);
    if (uRain > 0.001) {
      rain = rainRings(p, t, 1.18, 3.1, 0.44) * 0.85 + rainRings(p, t * 1.13, 0.79, 17.7, 0.32) * 0.55;
      rain *= uRain;
    }

    float sd = shoreDist(p);
    // Ripple energy is damped in the last half metre against solid contact.
    float openWater = smoothstep(0.05, 0.75, sd);
    float cwInside = step(abs(p.x), uCauseway.x) * step(uCauseway.y, p.y) * step(p.y, uCauseway.z);
    vec2 grad = (micro * 0.9 + swell) * windMask + (rip * 0.5 + rain * 0.42) * (0.3 + 0.7 * openWater);

    vec3 N = normalize(vec3(-grad.x * uNormalScale, 1.0, -grad.y * uNormalScale));
    vec3 V = normalize(uCamPos - vWorld);
    float NdotV = max(dot(N, V), 0.0);

    // ── Reflection lookup (projected from the mirror camera) with ripple distortion
    vec2 uv0 = vRefl.xy / max(vRefl.w, 1e-4);
    float distCam = length(uCamPos.xz - p);
    float nearK = clamp(1.35 - distCam * 0.02, 0.42, 1.12);
    vec2 uv = uv0 + grad * uDistort * nearK;

    // Roughness-weighted soft blur: 5 taps along the local ripple slope.
    vec2 blur = vec2(micro.x * 0.0085, micro.y * 0.0145 + 0.0018) * (0.45 + 0.55 * windMask) * (0.8 + 0.016 * min(distCam, 30.0));
    vec3 refl = sampleRefl(uv) * 0.40;
    refl += sampleRefl(uv + blur) * 0.17;
    refl += sampleRefl(uv - blur) * 0.17;
    refl += sampleRefl(uv + vec2(blur.y, -blur.x) * 0.8) * 0.13;
    refl += sampleRefl(uv - vec2(blur.y, -blur.x) * 0.8) * 0.13;
    // Soft HDR roll-off + slight desaturation: the eclipse glow reads as a rich gold
    // streak rather than a pale sheet, and the water body stays deep teal-black.
    refl = refl / (1.0 + 0.98 * refl);
    float reflLum = dot(refl, vec3(0.2126, 0.7152, 0.0722));
    refl = mix(refl, vec3(reflLum), 0.13) * vec3(1.0, 0.95, 0.9);

    // ── Shoreline foam, algae & contact darkening
    float wob = (texture2D(tFoam, p * 0.11 + vec2(t * 0.006, -t * 0.003)).r - 0.5) * 0.55
              + (texture2D(tFoam, p * 0.36 - vec2(t * 0.012, t * 0.008)).g - 0.5) * 0.26;
    float sdW = sd + wob;
    float contact = smoothstep(2.4, 0.0, sd);
    float edgeBand = smoothstep(0.52, 0.02, sdW);
    float fn1 = texture2D(tFoam, p * 0.58 + vec2(t * 0.016, t * 0.007)).r;
    float fn2 = texture2D(tFoam, p * 1.5 - vec2(t * 0.027, t * 0.011)).g;
    float lace = fn1 * 0.46 + fn2 * 0.54;
    float foam = smoothstep(0.68, 0.95, lace * 0.92 + edgeBand * 0.34) * smoothstep(0.55, 0.03, sdW) * (1.0 - cwInside);
    foam = clamp(foam * 0.95, 0.0, 1.0);

    // Contact darkening / wet AO in the reflection near walls & stone.
    refl *= mix(0.22, 1.0, smoothstep(0.0, 2.4, sd));

    // ── Fresnel
    float F = 0.015 + 0.985 * pow(1.0 - NdotV, 7.2);
    float Fr = clamp(F * uReflectStrength, 0.0, 0.94);
    vec3 reflTint = vec3(0.76, 0.86, 0.9);

    // ── Deep water body + sub-surface scatter + algae / silt near the shore
    float sss = 0.28 + 0.72 * pow(clamp(dot(V, -uSunDir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    vec3 body = uDeepColor + uScatterColor * sss * (0.45 + 0.5 * windMask);
    float algN = texture2D(tFoam, p * 0.115 + vec2(0.07, 0.03)).r;
    float algN2 = texture2D(tFoam, p * 0.34 + vec2(t * 0.004, 0.0)).g;
    float algae = smoothstep(0.56, 0.84, algN * 0.7 + algN2 * 0.3) * smoothstep(4.2, 0.6, sd);
    body = mix(body, vec3(0.006, 0.011, 0.004), algae * 0.7);
    body = mix(body, vec3(0.002, 0.0028, 0.0024), contact * 0.6);

    vec3 col = refl * reflTint * Fr + body * (1.0 - Fr * 0.85);

    // ── Eclipse specular glints (sparkle from high-frequency normal detail)
    vec2 nHi = texture2D(tNormal, p * 0.86 + vec2(t * 0.061, t * 0.043)).rg * 2.0 - 1.0;
    vec3 Ns = normalize(vec3(-(grad.x + nHi.x * 0.4 * windMask) * uNormalScale, 1.0, -(grad.y + nHi.y * 0.4 * windMask) * uNormalScale));
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(Ns, H), 0.0);
    float spec = pow(NdotH, 420.0) * 5.6 + pow(NdotH, 72.0) * 0.58 + pow(NdotH, 15.0) * 0.095;
    float specMask = (0.3 + 0.7 * windMask) * smoothstep(0.0, 1.7, sd) * uSparkle;
    col += uSunColor * spec * specMask;

    // ── Shore foam / scum (lit softly by sky + eclipse rim)
    vec3 foamLit = uFoamColor * (0.6 + 0.42 * max(dot(N, L), 0.0)) + uSunColor * 0.014;
    col = mix(col, foamLit, clamp(foam * 0.58, 0.0, 0.6));

    // ── Scene fog
    float fogF = 0.0;
    if (uFogMode > 1.5) {
      fogF = smoothstep(uFogNear, uFogFar, vViewDist);
    } else if (uFogMode > 0.5) {
      fogF = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
    }
    col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

    gl_FragColor = vec4(max(col, 0.0), 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;function He({quality:N="high",renderer:q=null}={}){const G=b[N]||b.high;let P=b[N]?N:"high",W=q;const K=76,Y=62,J=23,S=new we(K,Y,1,1);S.rotateX(-Math.PI/2),S.translate(0,0,J);let u=G.reflection,p=Math.max(256,Math.round(u*9/16));const n=new xe(u,p,{type:ye,minFilter:j,magFilter:j,depthBuffer:!0,stencilBuffer:!1,generateMipmaps:!1});n.texture.name="WaterReflection",n.texture.colorSpace=Se,n.texture.wrapS=n.texture.wrapT=Fe;const V=Array.from({length:X},()=>new d(0,0,-1e3,0)),Q=Array.from({length:12},(t,e)=>{const r=ke[e];return r?new d(r.x,r.z,r.r,r.foam??1):new d(0,0,0,0)}),$=new s(w.keyLightDir.x,w.keyLightDir.y,w.keyLightDir.z).normalize(),a={tReflection:{value:n.texture},tNormal:{value:Te()},tFoam:{value:ze()},uTextureMatrix:{value:new L},uTime:{value:0},uCamPos:{value:new s},uSunDir:{value:$.clone()},uSunColor:{value:new s(1.55,.95,.44)},uFogColor:{value:new U(1385516)},uFogMode:{value:0},uFogDensity:{value:0},uFogNear:{value:10},uFogFar:{value:200},uRipples:{value:V},uContacts:{value:Q},uCauseway:{value:new d(w.causeway.halfWidth-.02,w.causeway.minZ,w.causeway.maxZ+.06,0)},uShore:{value:new d(O.sideShoreX,O.backShoreZ,-7.25,-6.05)},uBankBlend:{value:new Z(7.8,8.6)},uRain:{value:.42},uReflectStrength:{value:.78},uDistort:{value:.072},uNormalScale:{value:.6},uSparkle:{value:1},uDeepColor:{value:new s(.0012,.0052,.0066)},uScatterColor:{value:new s(.0038,.0145,.0165)},uFoamColor:{value:new s(.062,.076,.072)}},k=new Ce({name:"AshenWater",uniforms:a,vertexShader:Le,fragmentShader:Pe,transparent:!1,depthWrite:!0,depthTest:!0,side:Me,fog:!1}),i=new Re(S,k);i.name="FloodedCourtWater",i.frustumCulled=!1,i.layers.set(be.FX),i.renderOrder=2,i.matrixAutoUpdate=!1,i.updateMatrix(),i.matrixWorld.copy(i.matrix);const z=new De;z.name="Water",z.add(i);const l=new Ne;l.layers.set(0),l.matrixAutoUpdate=!0;const v=new We,F=new s(0,1,0),x=new s(0,0,0),ee=new s,_=new s,H=new s,B=new s,T=new L,f=new d,y=new d,te=new L().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),ae=new d,oe=new d,o={time:0,hasElapsed:!1,rippleSlot:0,lastAspect:0,reflectionMs:0,reflectionWidth:u,reflectionHeight:p,reflectionEnabled:!0,debugDisableReflection:!1};function E(t){const e=t&&t.fog;if(!e){a.uFogMode.value=0;return}a.uFogColor.value.copy(e.color),e.isFogExp2?(a.uFogMode.value=1,a.uFogDensity.value=e.density):e.isFog?(a.uFogMode.value=2,a.uFogNear.value=e.near,a.uFogFar.value=e.far):a.uFogMode.value=0}function A(t){let e=t||o.lastAspect||1.7777777777777777;e>.01||(e=16/9),p=D(Math.round(u/e),200,1200),(n.width!==u||n.height!==p)&&n.setSize(u,p),o.reflectionWidth=u,o.reflectionHeight=p,o.lastAspect=e}function re(t,e,r,C){const g=performance.now();t.parent===null&&t.updateMatrixWorld();const m=ee.setFromMatrixPosition(t.matrixWorld);a.uCamPos.value.copy(m);const h=t.aspect&&t.aspect>.01?t.aspect:16/9;if(Math.abs(h-o.lastAspect)>.002&&A(h),m.y<=.015)return;_.subVectors(x,m).reflect(F).negate().add(x),T.extractRotation(t.matrixWorld),B.set(0,0,-1).applyMatrix4(T).add(m),H.subVectors(x,B).reflect(F).negate().add(x),l.position.copy(_),l.up.set(0,1,0).applyMatrix4(T).reflect(F),l.lookAt(H),l.near=t.near,l.far=t.far,l.updateMatrixWorld(),l.projectionMatrix.copy(t.projectionMatrix),a.uTextureMatrix.value.copy(te).multiply(l.projectionMatrix).multiply(l.matrixWorldInverse),v.setFromNormalAndCoplanarPoint(F,x),v.applyMatrix4(l.matrixWorldInverse),f.set(v.normal.x,v.normal.y,v.normal.z,v.constant);const c=l.projectionMatrix;y.x=(Math.sign(f.x)+c.elements[8])/c.elements[0],y.y=(Math.sign(f.y)+c.elements[9])/c.elements[5],y.z=-1,y.w=(1+c.elements[10])/c.elements[14],f.multiplyScalar(2/f.dot(y)),c.elements[2]=f.x,c.elements[6]=f.y,c.elements[10]=f.z+1-Ae,c.elements[14]=f.w;const I=e.getRenderTarget(),fe=e.getActiveCubeFace(),de=e.getActiveMipmapLevel(),me=e.xr.enabled,ve=e.shadowMap.autoUpdate,ge=e.autoClear,M=e.getViewport(ae),R=e.getScissor(oe),he=e.getScissorTest();e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.autoClear=!0,e.setRenderTarget(n),e.state.buffers.depth.setMask(!0),e.render(r,l),e.setRenderTarget(I,fe,de),e.xr.enabled=me,e.shadowMap.autoUpdate=ve,e.autoClear=ge,I===null&&(e.setViewport(M.x,M.y,M.z,M.w),e.setScissor(R.x,R.y,R.z,R.w),e.setScissorTest(he)),o.reflectionMs=performance.now()-g,o.reflectionEnabled=!0,o.time=C}function le(t=.016,e,r,C,g){const m=C||W,h=e!==void 0?e:o.time+t;if(o.time=h,a.uTime.value=h,!(!r||!m||!g)){if(i.updateMatrixWorld(),o.debugDisableReflection){o.reflectionEnabled=!1,a.uCamPos.value.setFromMatrixPosition(r.matrixWorld),E(g);return}E(g),re(r,m,g,h)}}function ne(t,e,r=1){V[o.rippleSlot].set(t,e,o.time,D(r,.05,4)),o.rippleSlot=(o.rippleSlot+1)%X}function se(t,e){if(t&&a.uSunDir.value.copy(t).normalize(),e!=null){if(e.isColor)a.uSunColor.value.set(e.r,e.g,e.b).multiplyScalar(1.7);else if(Array.isArray(e))a.uSunColor.value.set(e[0],e[1],e[2]);else if(typeof e=="number"){const r=new U(e);a.uSunColor.value.set(r.r,r.g,r.b).multiplyScalar(1.7)}}}function ie(t){a.uRain.value=D(t,0,2)}function ue(t){a.uReflectStrength.value=t}function ce(t){const e=b[t];e&&(P=t,u=e.reflection,A())}function pe(){n.dispose(),S.dispose(),k.dispose()}if(W){const t=W.getSize(new Z);if(t.y>0){const e=t.x/t.y;p=D(Math.round(u/e),200,1200),n.setSize(u,p),o.reflectionHeight=p,o.lastAspect=e}}return{group:z,mesh:i,material:k,uniforms:a,reflectionRT:n,virtualCamera:l,update:le,addRipple:ne,setSun:se,setRain:ie,setReflectStrength:ue,setQuality:ce,resize:A,dispose:pe,get quality(){return P},stats:o,state:o}}export{He as createWater};
