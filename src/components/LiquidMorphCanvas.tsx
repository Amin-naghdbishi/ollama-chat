import React, { useEffect, useRef, useState } from "react";

interface LiquidMorphCanvasProps {
  /** Starting flat color when no sourceUrl is given. Defaults to dark gray so it fits every image/theme. */
  startColor?: string;
  /** Optional starting image URL (e.g. previous version in ImageViewerModal or inpaint source). */
  sourceUrl?: string | null;
  /** Target image URL once generation finishes. Triggers the liquid morph reveal from dark gray/source -> target. */
  revealUrl?: string | null;
  /** Glass ripple intensity (0..2). Default 1.0 */
  glass?: number;
  /** Duration of the reveal morph in ms. Default 1900ms */
  revealDurationMs?: number;
  /** Called once the reveal morph animation finishes completely. */
  onRevealComplete?: () => void;
  /** Aspect ratio hint (width / height) used while waiting for the reveal image. */
  aspectRatio?: number;
  className?: string;
}

const VS = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2. - 1., 0, 1);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform vec2 px;
uniform float asp;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
`;

const FORCE_FS = `uniform sampler2D V,A;uniform float dt,t,env,inten,swirl,visc;
float psi(vec2 p){return n(p*3.+t*1.3)+.45*n(p*7.-t*2.)+.18*n(p*15.+t*3.);}
float lum(vec2 q){return dot(textureLod(A,q,3.).rgb,vec3(.3,.6,.1));}
void main(){
 vec2 s=vec2(1./asp,1);
 vec2 v=texture(V,uv-texture(V,uv).xy*s*dt).xy;
 vec2 avg=.25*(texture(V,uv+vec2(px.x,0)).xy+texture(V,uv-vec2(px.x,0)).xy+texture(V,uv+vec2(0,px.y)).xy+texture(V,uv-vec2(0,px.y)).xy);
 v=mix(v,avg,visc*.7);
 vec2 p=uv*vec2(asp,1),f=vec2(0);
 for(int i=0;i<6;i++){float k=float(i);
  vec2 c=vec2(asp,1)*(.5+.38*vec2(sin(k*2.4+t*(1.+.2*k)),cos(k*4.1+t*1.4)));
  vec2 r=p-c;float R=.13+.1*h(vec2(k,3));
  f+=(mod(k,2.)<1.?1.:-1.)*vec2(-r.y,r.x)/R*exp(-dot(r,r)/(R*R))*3.2*swirl;}
 float e=.01;
 f+=vec2(psi(p+vec2(0,e))-psi(p-vec2(0,e)),psi(p-vec2(e,0))-psi(p+vec2(e,0)))/(2.*e)*.55*inten;
 vec2 g=vec2(lum(uv+vec2(.012,0))-lum(uv-vec2(.012,0)),lum(uv+vec2(0,.012))-lum(uv-vec2(0,.012)));
 f+=vec2(-g.y,g.x)*1.8*inten;
 f*=env*min(1.,.35+.65*max(inten,swirl));
 v=mix(v,f,1.-exp(-dt*mix(26.,7.,visc)));
 o=vec4(v,0,1);}`;

const DIV_FS = `uniform sampler2D V;void main(){
 o=vec4(.5*(texture(V,uv+vec2(px.x,0)).x-texture(V,uv-vec2(px.x,0)).x+texture(V,uv+vec2(0,px.y)).y-texture(V,uv-vec2(0,px.y)).y));}`;

const JAC_FS = `uniform sampler2D P,D;void main(){
 o=vec4(.25*(texture(P,uv+vec2(px.x,0)).x+texture(P,uv-vec2(px.x,0)).x+texture(P,uv+vec2(0,px.y)).x+texture(P,uv-vec2(0,px.y)).x-texture(D,uv).x));}`;

const GRAD_FS = `uniform sampler2D V,P;void main(){
 vec2 g=.5*vec2(texture(P,uv+vec2(px.x,0)).x-texture(P,uv-vec2(px.x,0)).x,texture(P,uv+vec2(0,px.y)).x-texture(P,uv-vec2(0,px.y)).x);
 o=vec4(texture(V,uv).xy-g,0,1);}`;

const MAP_FS = `uniform sampler2D V,M;uniform float dt;void main(){
 vec2 d=texture(V,uv).xy*vec2(1./asp,1)*dt;o=vec4(texture(M,uv-d).xy-d,0,1);}`;

const DRAW_FS = `uniform sampler2D V,M,A,B;uniform float t,time,glass;
float wave(vec2 p,vec2 d,float f,float sp){return exp(sin(dot(p,normalize(d))*f-time*sp)-1.)-.47;}
float H(vec2 p){
 p+=(vec2(n(p*1.6+time*.12),n(p*1.6-time*.1+5.))-.5)*.32;
 return wave(p,vec2(.8,.6),9.,1.3)*.62+wave(p,vec2(-.35,.94),13.,1.05)*.3+wave(p,vec2(.95,-.3),22.,1.9)*.1;}
void main(){
 float G=glass*(1.-smoothstep(.72,.98,t));
 vec2 wp=uv*vec2(asp,1);
 float z=H(wp);
 vec2 gr=vec2(H(wp+vec2(.004,0))-H(wp-vec2(.004,0)),H(wp+vec2(0,.004))-H(wp-vec2(0,.004)))/.008;
 vec2 ref=gr*.0034*G;
 float wet=smoothstep(0.,.18,t)*(1.-smoothstep(.72,.96,t));
 float keep=1.-smoothstep(.64,.96,t);
 float prog=mix(-.12,1.14,smoothstep(.16,.84,t));
 vec2 v=texture(V,uv).xy*vec2(1./asp,1);
 vec2 dir=v/(length(v)+.15);
 vec3 c=vec3(0);float W=0.;
 for(int i=-3;i<=3;i++){
  vec2 q=uv+ref+dir*float(i)*.0065*wet;
  vec2 d=texture(M,q).xy*keep;
  vec2 ripple=(vec2(n(q*18.+t*6.),n(q*18.-t*6.+9.))-.5)*.016*wet;
  vec2 m=q+d+ripple;
  float th=.65*n(m*vec2(asp,1)*5.)+.35*n(m*vec2(asp,1)*13.+7.);
  th=clamp((th-.5)*1.7+.5,0.,1.);
  float s=smoothstep(th-.09,th+.09,prog);
  float w=1.-abs(float(i))/4.;
  c+=w*mix(texture(A,m).rgb,texture(B,m).rgb,s);W+=w;
 }
 c/=W;
 float l=dot(c,vec3(.3,.6,.1));
 c=mix(vec3(l),c,1.+.16*wet);
 c+=clamp((dFdx(l)-dFdy(l))*1.4,-.1,.14)*wet;
 vec3 N=normalize(vec3(-gr*.11,1)),L=normalize(vec3(-.45,.6,.66));
 float nl=max(dot(reflect(-L,N),vec3(0,0,1)),0.);
 float fres=pow(1.-N.z,1.4);
 vec3 iri=.5+.5*cos(6.283*(fres*1.8+z*.35+vec3(0,.33,.67)));
 c*=1.+G*.28*(dot(N,L)-L.z);
 c+=G*(vec3(pow(nl,90.)*.65+pow(nl,14.)*.14)+fres*(.2+.38*iri)+smoothstep(.12,.55,z)*.06);
 o=vec4(c,1);}`;

interface TexRT {
  t: WebGLTexture;
  f: WebGLFramebuffer;
  w: number;
  h: number;
}

interface CompiledProgram {
  p: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
}

function makeFlatCanvas(hexColor: string, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = hexColor;
    ctx.fillRect(0, 0, w, h);
    // Very subtle radial depth from dark gray center so liquid ripples catch light beautifully
    const g = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
    g.addColorStop(0, "rgba(255,255,255,0.06)");
    g.addColorStop(1, "rgba(0,0,0,0.22)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  return c;
}

function loadBitmap(url: string): Promise<ImageBitmap | HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = async () => {
      if (typeof createImageBitmap === "function") {
        try {
          const bmp = await createImageBitmap(img);
          resolve(bmp);
          return;
        } catch {
          // fallback to HTMLImageElement
        }
      }
      resolve(img);
    };
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

/**
 * GPU-accelerated WebGL2 Liquid Morph shader (adapted & optimized from liquid-morph.html).
 * Defaults to a neutral dark-gray starting canvas so it blends with every photo and theme.
 * Falls back gracefully to a smooth CSS liquid shimmer if WebGL2 float textures or reduced motion apply.
 */
export const LiquidMorphCanvas: React.FC<LiquidMorphCanvasProps> = ({
  startColor = "#24262b",
  sourceUrl = null,
  revealUrl = null,
  glass = 1.0,
  revealDurationMs = 1900,
  onRevealComplete,
  aspectRatio = 1,
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);

  const revealUrlRef = useRef<string | null>(revealUrl);
  const onRevealCompleteRef = useRef(onRevealComplete);
  const glassRef = useRef(glass);
  const revealDurationRef = useRef(revealDurationMs);

  useEffect(() => {
    revealUrlRef.current = revealUrl;
  }, [revealUrl]);
  useEffect(() => {
    onRevealCompleteRef.current = onRevealComplete;
  }, [onRevealComplete]);
  useEffect(() => {
    glassRef.current = glass;
  }, [glass]);
  useEffect(() => {
    revealDurationRef.current = revealDurationMs;
  }, [revealDurationMs]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setFallback(true);
      if (revealUrl) {
        const t = window.setTimeout(() => onRevealCompleteRef.current?.(), 150);
        return () => window.clearTimeout(t);
      }
      return;
    }

    const view = canvasRef.current;
    if (!view) return;

    const gl = view.getContext("webgl2", {
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    });

    if (!gl || !gl.getExtension("EXT_color_buffer_float")) {
      setFallback(true);
      return;
    }

    let disposed = false;
    const programs: WebGLProgram[] = [];
    const createdTextures: WebGLTexture[] = [];
    const createdFramebuffers: WebGLFramebuffer[] = [];

    const compile = (fs: string): CompiledProgram | null => {
      const p = gl.createProgram();
      if (!p) return null;
      for (const [type, src] of [
        [gl.VERTEX_SHADER, VS],
        [gl.FRAGMENT_SHADER, HEAD + fs],
      ] as const) {
        const sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          gl.deleteShader(sh);
          gl.deleteProgram(p);
          return null;
        }
        gl.attachShader(p, sh);
        gl.deleteShader(sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        gl.deleteProgram(p);
        return null;
      }
      programs.push(p);
      return { p, loc: {} };
    };

    const forceP = compile(FORCE_FS);
    const divP = compile(DIV_FS);
    const jacP = compile(JAC_FS);
    const gradP = compile(GRAD_FS);
    const mapP = compile(MAP_FS);
    const drawP = compile(DRAW_FS);

    if (!forceP || !divP || !jacP || !gradP || !mapP || !drawP) {
      setFallback(true);
      return;
    }

    const createRT = (w: number, h: number, fmt: number, wrap: number): TexRT => {
      const t = gl.createTexture()!;
      createdTextures.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      const levels = fmt === gl.RGBA8 ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
      gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        fmt === gl.RGBA8 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
      );
      const f = gl.createFramebuffer()!;
      createdFramebuffers.push(f);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    };

    const makePair = (w: number, h: number) => ({
      a: createRT(w, h, gl.RGBA16F, gl.CLAMP_TO_EDGE),
      b: createRT(w, h, gl.RGBA16F, gl.CLAMP_TO_EDGE),
      swap() {
        const tmp = this.a;
        this.a = this.b;
        this.b = tmp;
      },
    });

    const uploadImg = (img: CanvasImageSource, imgW: number, imgH: number, w: number, h: number): TexRT => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      if (ctx) {
        const k = Math.max(w / Math.max(1, imgW), h / Math.max(1, imgH));
        ctx.drawImage(img, (w - imgW * k) / 2, (h - imgH * k) / 2, imgW * k, imgH * k);
      }
      const rt = createRT(w, h, gl.RGBA8, gl.MIRRORED_REPEAT);
      gl.bindTexture(gl.TEXTURE_2D, rt.t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      return rt;
    };

    const clampedAsp = Math.min(2.5, Math.max(0.4, aspectRatio || 1));
    const maxView = Math.min(640, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 640);
    const maxSim = 96; // lightweight for mobile & shared RTX 2050 VRAM
    const sizeFor = (m: number): [number, number] =>
      clampedAsp >= 1 ? [m, Math.max(32, Math.round(m / clampedAsp))] : [Math.max(32, Math.round(m * clampedAsp)), m];

    const [vw, vh] = sizeFor(maxView);
    const [sw, sh] = sizeFor(maxSim);
    view.width = vw;
    view.height = vh;

    const V = makePair(sw, sh);
    const M = makePair(sw, sh);
    const P = makePair(sw, sh);
    const D = createRT(sw, sh, gl.RGBA16F, gl.CLAMP_TO_EDGE);

    const flatCanvas = makeFlatCanvas(startColor, vw, vh);
    let texA: TexRT = uploadImg(flatCanvas, vw, vh, vw, vh);
    let texB: TexRT = uploadImg(flatCanvas, vw, vh, vw, vh);

    // Clear simulation buffers
    for (const pair of [V, M, P]) {
      for (const rt of [pair.a, pair.b]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, rt.f);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    }

    const run = (
      prog: CompiledProgram,
      target: TexRT | null,
      texs: Record<string, TexRT>,
      uni: Record<string, number> = {}
    ) => {
      gl.useProgram(prog.p);
      const getLoc = (k: string) =>
        prog.loc[k] !== undefined ? prog.loc[k] : (prog.loc[k] = gl.getUniformLocation(prog.p, k));
      let idx = 0;
      for (const [k, rt] of Object.entries(texs)) {
        gl.activeTexture(gl.TEXTURE0 + idx);
        gl.bindTexture(gl.TEXTURE_2D, rt.t);
        gl.uniform1i(getLoc(k), idx);
        idx++;
      }
      for (const k in uni) {
        gl.uniform1f(getLoc(k), uni[k]);
      }
      gl.uniform1f(getLoc("asp"), clampedAsp);
      gl.uniform2f(getLoc("px"), 1 / V.a.w, 1 / V.a.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
      gl.viewport(0, 0, target ? target.w : vw, target ? target.h : vh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    // Optional starting source image (e.g. previous image version in ImageViewerModal)
    if (sourceUrl) {
      void loadBitmap(sourceUrl)
        .then((img) => {
          if (disposed) return;
          const iw = img instanceof ImageBitmap ? img.width : img.naturalWidth || vw;
          const ih = img instanceof ImageBitmap ? img.height : img.naturalHeight || vh;
          texA = uploadImg(img, iw, ih, vw, vh);
          if (!revealStarted) {
            texB = texA;
          }
          if (img instanceof ImageBitmap) img.close();
        })
        .catch(() => {});
    }

    let rafId = 0;
    let lastNow = performance.now();
    let revealStarted = false;
    let revealDone = false;
    let revealProgress = 0;
    let loadedRevealUrl: string | null = null;
    let simClock = 0;

    const ease = (a: number, b: number, x: number) => {
      const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };

    const simulateStep = (tNorm: number, dt: number, env: number) => {
      run(forceP, V.b, { V: V.a, A: texA }, { dt, t: tNorm, env, inten: 1.0, swirl: 1.0, visc: 0.35 });
      V.swap();
      run(divP, D, { V: V.a });
      for (let i = 0; i < 10; i++) {
        run(jacP, P.b, { P: P.a, D });
        P.swap();
      }
      run(gradP, V.b, { V: V.a, P: P.a });
      V.swap();
      run(mapP, M.b, { V: V.a, M: M.a }, { dt });
      M.swap();
    };

    const tick = (now: number) => {
      if (disposed) return;
      const elapsed = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      simClock += elapsed;

      const wantedReveal = revealUrlRef.current;
      if (wantedReveal && wantedReveal !== loadedRevealUrl) {
        loadedRevealUrl = wantedReveal;
        void loadBitmap(wantedReveal)
          .then((img) => {
            if (disposed || wantedReveal !== revealUrlRef.current) {
              if (img instanceof ImageBitmap) img.close();
              return;
            }
            const iw = img instanceof ImageBitmap ? img.width : img.naturalWidth || vw;
            const ih = img instanceof ImageBitmap ? img.height : img.naturalHeight || vh;
            texB = uploadImg(img, iw, ih, vw, vh);
            if (img instanceof ImageBitmap) img.close();
            revealStarted = true;
            revealProgress = 0;
          })
          .catch(() => {
            onRevealCompleteRef.current?.();
          });
      }

      if (revealStarted) {
        revealProgress = Math.min(1, revealProgress + (elapsed * 1000) / Math.max(400, revealDurationRef.current));
        const env = ease(0, 0.18, revealProgress) * (1 - ease(0.6, 0.94, revealProgress));
        simulateStep(revealProgress * 6.0, elapsed * 0.65, env);
        run(drawP, null, { V: V.a, M: M.a, A: texA, B: texB }, {
          t: revealProgress,
          time: (now / 1000) % 3600,
          glass: glassRef.current,
        });

        if (revealProgress >= 1 && !revealDone) {
          revealDone = true;
          onRevealCompleteRef.current?.();
          return;
        }
      } else {
        // Live dark-gray swirling liquid glass waiting state
        simulateStep((simClock * 0.55) % 6.0, elapsed * 0.12, 0.35);
        run(drawP, null, { V: V.a, M: M.a, A: texA, B: texA }, {
          t: 0.35,
          time: (now / 1000) % 3600,
          glass: glassRef.current,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    view.addEventListener("webglcontextlost", onContextLost);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      view.removeEventListener("webglcontextlost", onContextLost);
      createdTextures.forEach((t) => gl.deleteTexture(t));
      createdFramebuffers.forEach((f) => gl.deleteFramebuffer(f));
      programs.forEach((p) => gl.deleteProgram(p));
    };
  }, [startColor, sourceUrl, aspectRatio]);

  if (fallback) {
    return (
      <div
        className={`relative overflow-hidden ${className}`}
        style={{ backgroundColor: startColor }}
      >
        <div className="absolute inset-0 gemini-edit-aurora opacity-60" />
        <div className="absolute inset-y-0 left-0 w-1/2 gemini-edit-sheen pointer-events-none" />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className={`block w-full h-full object-cover ${className}`}
    />
  );
};
