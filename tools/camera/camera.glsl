#version 300 es
// The camera on the front page: a model made of simple solids, lit by three
// lights and path traced. Each light goes to its own picture, so the page can
// dim and mix them. Lens axis = z, front towards +z, 1 unit is about 5 cm.
precision highp float; precision highp int;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3; // o3: aperture blades alone
uniform vec2 uCentre, uSpan;      // part of the picture plane to render, in units
uniform vec2 uRes; uniform float uTurn, uIris; uniform uint uSeed;
const float PI=3.14159265;
uint st; float rnd(){ st^=st<<13; st^=st>>17; st^=st<<5; return float(st>>8)/16777216.; }
uint hashu(uint x){ x=(x^61u)^(x>>16); x*=9u; x^=x>>4; x*=0x27d4eb2du; x^=x>>15; return x; }

float box(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float rect(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float tube(float rho,float z,float R,float a,float b,float r){ return rect(vec2(rho,z-.5*(a+b)),vec2(R,.5*(b-a)),r); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float groove(float x,float w,float d){ return d*(1.-smoothstep(w*.5,w,abs(x))); }

// materials: 1 plastic, 2 leather, 3 satin barrel, 4 rubber, 5 metal, 6 inner black, 7 blades, 8 screen, 9 white paint, 10 grey metal
float md; int mi;
void add(float d,int m){ if(d<md){ md=d; mi=m; } }

float map(vec3 p){
  md=1e5; mi=0;
  // ---- body ----
  vec3 q=p-vec3(-.08,-.1,-.2);
  float body=box(q,vec3(1.5,.93,.48),.2);
  body=smin(body,box(p-vec3(-1.36,-.16,.18),vec3(.32,.86,.5),.27),.2);          // grip
  float k=1.+.62*max(p.y-.62,0.);
  float hump=box(vec3(p.x*k,p.y-.82+.10*p.z*p.z,p.z+.08),vec3(.72,.56,.62),.12);         // prism
  hump=max(hump,dot(p-vec3(0.,1.17,.54),normalize(vec3(0.,.62,.78))))/1.3;             // its sloping forehead
  body=smin(body,hump,.16);
  body=smin(body,tube(length(p.xy),p.z,1.0,-.2,.40,.06),.09);                   // mount
  float front=step(0.,p.z);
  body+=groove(p.y-1.02+.10*p.x*p.x,.016,.014)*step(abs(p.x),.8);              // flash seam
  if(p.z>.3) body+=groove(rect(p.xy-vec2(0.,1.135),vec2(.30,.052),.02),.012,.008);    // name plate
  body+=groove(p.y-.50+.02*p.x,.014,.012)*step(.78,length(p.xy)*step(abs(p.x)-.0,9.))*step(.62,abs(p.x));
  body+=groove(p.y+.84,.014,.012);
  bool skin=p.y<.50-.02*p.x&&p.y>-.84&&length(p.xy)>1.02;
  if(skin&&p.z<-.6) skin=p.x<-.95;
  add(body*.92,skin?2:1);
  // ---- on top ----
  vec3 d=p-vec3(1.0,.95,-.18); float a=atan(d.z,d.x), rr=length(d.xz);
  add(tube(rr-.008*cos(a*44.),d.y,.29,-.14,.15,.02)*.9,3);
  add(tube(rr,d.y,.235,.1,.158,.006),10);
  add(tube(length(p.xz-vec2(-1.33,.30)),p.y,.145,.6,.80,.03),3);
  add(tube(length(p.xz-vec2(-1.33,.30)),p.y,.105,.7,.86,.03),5);
  vec3 w=p-vec3(-1.33,.545,.60); a=atan(w.y,w.z);
  add(tube(length(w.yz)-.007*cos(a*30.),w.x,.115,-.11,.11,.02)*.9,3);
  add(box(p-vec3(0.,1.385,-.14),vec3(.2,.025,.2),.01),5);
  add(box(p-vec3(-.66,.93,-.25),vec3(.09,.05,.13),.03),3);
  for(int i=0;i<2;i++){ float s=i==0?-1.62:1.45; vec3 l=p-vec3(s,.60,-.15); add(length(vec2(length(l.xy)-.09,l.z))-.022,5); }
  // ---- small things on the front ----
  add(tube(length(p.xy-vec2(1.13,-.12)),p.z,.115,.2,.36,.03),3);
  add(tube(length(p.xy-vec2(-.86,.66)),p.z,.062,.1,.31,.02),10);
  add(tube(length(p.xy-vec2(-.86,.66)),p.z,.045,.1,.318,.01),8);
  add(tube(length(p.xy-vec2(1.08,.64)),p.z,.05,.1,.31,.02),3);
  // ---- the back ----
  if(p.z<-.3){
    add(box(p-vec3(.18,-.24,-.70),vec3(.92,.62,.05),.05),3);
    add(box(p-vec3(.18,-.24,-.74),vec3(.84,.56,.025),.02),8);
    float e=box(p-vec3(0.,.95,-.78),vec3(.40,.27,.14),.09);
    e=max(e,-box(p-vec3(0.,.95,-.95),vec3(.25,.14,.16),.05)); add(e,4);
    add(box(p-vec3(0.,.95,-.80),vec3(.27,.16,.02),.01),8);
    vec3 b=p-vec3(-1.14,-.2,-.68); a=atan(b.y,b.x); rr=length(b.xy);
    add(tube(rr-.005*cos(a*50.),b.z,.27,-.06,.05,.02)*.9,3); add(tube(rr,b.z,.12,-.085,.05,.02),10);
    add(tube(length(p.xy-vec2(-1.02,.36)),p.z,.075,-.74,-.6,.02),3);
    add(tube(length(p.xy-vec2(-1.28,.40)),p.z,.075,-.74,-.6,.02),3);
    add(tube(length(p.xy-vec2(-.98,-.68)),p.z,.065,-.73,-.6,.02),3);
    add(tube(length(p.xy-vec2(-1.26,-.68)),p.z,.065,-.73,-.6,.02),3);
    add(tube(length(p.xy-vec2(.9,.58)),p.z,.07,-.73,-.6,.02),3);
    add(tube(length(p.xy-vec2(.66,.58)),p.z,.07,-.73,-.6,.02),3);
  }
  // ---- lens ----
  float rho=length(p.xy), z=p.z; a=atan(p.y,p.x);
  if(z>.1&&rho<1.2){
    float hollow=rho-(z>1.41? .625+.6*(z-1.41)-.009*abs(fract(z*22.)-.5)*2. : .58); hollow*=.8;
    #define LENS(d,m) add(max(d,-hollow),m)
    LENS(tube(rho,z,.80,.3,.60,.02),3);
    LENS(tube(rho,z,.825,.585,.625,.008),5);
    LENS(tube(rho,z,.84,.64,.93,.02),3);
    float rib=smoothstep(-.3,.3,cos(a*72.));
    LENS(tube(rho+.018-.018*rib,z,.885,.95,1.30,.015)*.8,4);
    LENS(tube(rho,z,.86,1.31,1.40,.01),3);
    LENS(tube(rho,z,.93,1.41,1.74,.025),3);
    LENS(tube(rho,z,.936,1.47,1.485,.004),5);
    add(max(tube(rho,z,.80,1.70,1.745,.004),-(rho-.785)),10);
    if(rho<.7){
      add(max(tube(rho,z,.6,1.27,1.33,.01),-(rho-.50)),6);
      add(max(tube(rho,z,.6,1.02,1.07,.01),-(rho-.43)),6);
      add(tube(rho,z,.62,.30,.42,.01),6);
      // aperture: nine blades, each a disc edge turned about its pivot
      float n=9., open=1e5, sw=1e5; 
      for(float i=0.;i<n;i++){ float t=(i+.35*(1.-uIris))*2.*PI/n+uIris*.7; vec2 c=vec2(cos(t),sin(t)); float h=dot(p.xy,c); open=min(open,uIris*.40+.015-h); }
      float id=floor(fract((a-uIris*.7)/(2.*PI)+1.)*n);
      add(max(abs(z-.80-.012*fract((a-uIris*.7-1.9*(rho-.2))/(2.*PI)*n))-.006,max(open,rho-.6))*.7,7);
    }
  }
  return md;
}

vec3 nrm(vec3 p,float e){ vec3 n=vec3(0); for(int i=0;i<4;i++){ vec3 k=.5773*(2.*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.); n+=k*map(p+k*e); } return normalize(n); }

float march(vec3 ro,vec3 rd,float tmax,int steps){
  vec3 lo=vec3(-1.95,-1.15,-1.05),hi=vec3(1.65,1.6,1.85),iv=1./rd,A=(lo-ro)*iv,B=(hi-ro)*iv,mn=min(A,B),mx=max(A,B);
  float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),min(mx.z,tmax)); if(t0>t1) return -1.;
  float t=t0; for(int i=0;i<steps;i++){ float d=map(ro+rd*t); if(d<.0006) return t; t+=d; if(t>t1) return -1.; } return t; }

// ---- lens elements: thin coated surfaces, hit exactly ----
const int NG=5;
vec4 G(int i){ return i==0?vec4(1.50,1.05,.60,1.):i==1?vec4(1.30,-1.5,.52,1.):i==2?vec4(1.14,.62,.46,1.):i==3?vec4(.98,-.9,.42,1.):vec4(.62,.55,.45,1.); } // z, curve, radius
vec3 coat(int i){ return i==0?vec3(.30,.34,1.):i==1?vec3(.12,.36,.34):i==2?vec3(1.,.56,.22):i==3?vec3(.26,.13,.36):vec3(.2,.4,.55); }
float glass(vec3 ro,vec3 rd,float tm,out int gi,out vec3 gn){
  gi=-1; float best=tm;
  for(int i=0;i<NG;i++){ vec4 g=G(i); vec3 c=vec3(0,0,g.x-g.y); vec3 oc=ro-c; float b=dot(oc,rd),h=b*b-dot(oc,oc)+g.y*g.y; if(h<0.) continue; h=sqrt(h);
    for(int s=0;s<2;s++){ float t=s==0?-b-h:-b+h; if(t<.001||t>best) continue; vec3 p=ro+rd*t; if(length(p.xy)>g.z||(p.z-c.z)*g.y<0.) continue; best=t; gi=i; gn=(p-c)/g.y; if(dot(gn,rd)>0.) gn=-gn; } }
  return best; }

// ---- lights, fixed to the viewer ----
void light(int i,out vec3 c,out vec3 u,out vec3 v,out vec3 e){
  vec2 s; if(i==0){ c=vec3(-.85,1.0,.62); s=vec2(.62,.34); e=vec3(.80,.91,1.)*7.; }
  else if(i==1){ c=vec3(1.,.12,-.10); s=vec2(.16,.85); e=vec3(1.,.80,.58)*13.; }
  else { c=vec3(.42,.62,1.); s=vec2(.20,.27); e=vec3(1.,.97,.93)*5.; }
  c=normalize(c); u=normalize(cross(vec3(0,1,0),c)); v=cross(c,u)*s.y; u*=s.x; }
vec3 env(int i,vec3 d){ vec3 c,u,v,e; light(i,c,u,v,e); float k=dot(d,c); if(k<=0.) return vec3(0); d/=k; vec2 q=vec2(dot(d,u)/dot(u,u),dot(d,v)/dot(v,v)); vec2 w=smoothstep(1.,.82,abs(q)); 
  if(i==2){ w.x*=smoothstep(.02,.05,abs(q.x)); w.x*=1.; w.y*=smoothstep(.02,.05,abs(q.y)); } // a window, seen in the glass
  return e*w.x*w.y*(.75+.25*q.y); }

float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float r=0.; for(int k=0;k<8;k++){ vec3 o=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 w=mix(1.-f,f,o); ivec3 q=ivec3(i+o)+512; uint h=hashu(uint(q.x)+uint(q.y)*1973u+uint(q.z)*92773u); r+=w.x*w.y*w.z*float(h&65535u)/65535.; } return r; }
vec3 bump(vec3 p,vec3 n,float f,float s){ vec3 g=vec3(0); float e=.3/f; float c=n3(p*f); g=vec3(n3((p+vec3(e,0,0))*f)-c,n3((p+vec3(0,e,0))*f)-c,n3((p+vec3(0,0,e))*f)-c); return normalize(n-s*(g-n*dot(g,n))); }

void main(){
  uvec2 px=uvec2(gl_FragCoord.xy); st=hashu(px.x+px.y*8191u+hashu(uSeed)); if(st==0u) st=1u; rnd();
  vec2 f=(gl_FragCoord.xy+vec2(rnd()+rnd()-1.,rnd()+rnd()-1.)*.75)/uRes-.5;
  vec3 eye=vec3(0,0,17), at=vec3(uCentre+f*uSpan,1.0);
  float c=cos(uTurn),s=sin(uTurn); mat3 R=mat3(c,0,s, 0,1,0, -s,0,c); // view -> object
  vec3 piv=vec3(-.1*sin(uTurn*.5),0,.35*sin(uTurn*.5));
  vec3 ro=R*(eye)+piv, rd=R*normalize(at-eye);
  vec3 L[3]; L[0]=L[1]=L[2]=vec3(0); vec3 blades=vec3(0); vec3 T=vec3(1); bool spec=true; float cov=0.; int b=0;
  for(int it=0;it<11;it++){
    float t=march(ro,rd,40.,it==0?150:90); int gi; vec3 gn; float tg=glass(ro,rd,t<0.?1e4:t,gi,gn);
    if(gi>=0){ cov=1.; vec3 p=ro+rd*tg; float co=abs(dot(gn,rd)); vec3 F=coat(gi)*(gi==0?.075:.06)+.9*pow(1.-co,5.); float pr=it<3?.4:.12;
      if(rnd()<pr){ T*=F/pr; rd=reflect(rd,gn); spec=true; } else T*=(1.-F)/(1.-pr); ro=p+rd*.0015; continue; }
    if(t<0.){ if(spec) for(int i=0;i<3;i++) L[i]+=T*env(i,transpose(R)*rd); break; }
    cov=1.; if(++b>4) break;
    vec3 p=ro+rd*t; map(p); int m=mi; vec3 n=nrm(p,.0008); if(dot(n,rd)>0.) n=normalize(n-1.02*dot(n,rd)*rd);
    if(m==7){ float bl=fract((atan(p.y,p.x)-uIris*.7-1.9*(length(p.xy)-.2))/(2.*PI)*9.); if(it<7&&b==1) blades=T*vec3(.92,.95,1.)*(.035+.16*bl*bl+.10*pow(1.-bl,12.))*(.6+.8*smoothstep(-.4,.4,p.y-p.x)); break; }
    vec3 al=vec3(.022),f0=vec3(.04); float ro2=.38;
    if(m==1){ ro2=.44; n=bump(p,n,70.,.10); }
    else if(m==2){ al=vec3(.017); ro2=.50; n=bump(p,n,24.,.34); n=bump(p,n,52.,.2); }
    else if(m==3){ al=vec3(.016); ro2=.30; n=bump(p,n,90.,.04); }
    else if(m==4){ al=vec3(.014); ro2=.58; }
    else if(m==5){ al=vec3(0); f0=vec3(.80,.79,.77); ro2=.24; }
    else if(m==6){ al=vec3(.008); ro2=.40; f0=vec3(.03); }
    else if(m==7){ al=vec3(.02); f0=vec3(.20,.20,.215); ro2=.36; }
    else if(m==8){ al=vec3(.003); ro2=.06; }
    else if(m==10){ al=vec3(.01); f0=vec3(.22); ro2=.34; }
    float nv=max(dot(n,-rd),.02);
    // soft light straight from a lamp
    int li=min(int(rnd()*3.),2); vec3 lc,lu,lv,le; light(li,lc,lu,lv,le); vec3 ld=lc+lu*(2.*rnd()-1.)+lv*(2.*rnd()-1.); float r=length(ld); ld/=r; vec3 lo=R*ld; float nl=dot(n,lo);
    if(nl>0.&&al.x>0.&&march(p+n*.004,lo,40.,60)<0.) L[li]+=T*al/PI*env(li,ld)*nl*4.*length(lu)*length(lv)/(r*r*r)*3.;
    // next bounce: a glint or soft scatter
    float ps=.65;
    if(rnd()<ps){ float a2=ro2*ro2; a2*=a2; float u=rnd(),ct=sqrt((1.-u)/(1.+(a2-1.)*u)),sn=sqrt(1.-ct*ct),ph=2.*PI*rnd(); vec3 tx=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))),ty=cross(n,tx); vec3 h=normalize(tx*sn*cos(ph)+ty*sn*sin(ph)+n*ct);
      float vh=dot(-rd,h); if(vh<=0.) break; vec3 o=reflect(rd,h); float no=dot(n,o); if(no<=0.) break; vec3 F=f0+(1.-f0)*pow(1.-vh,5.)*(1.-ro2*.6); 
      float gk=a2,gv=2.*nv/(nv+sqrt(gk+(1.-gk)*nv*nv)),gl=2.*no/(no+sqrt(gk+(1.-gk)*no*no)); T*=F*gv*gl*vh/(nv*max(ct,.001))/ps; rd=o; spec=true; }
    else { float u=rnd(),ph=2.*PI*rnd(); vec3 tx=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))),ty=cross(n,tx); rd=normalize(tx*sqrt(u)*cos(ph)+ty*sqrt(u)*sin(ph)+n*sqrt(1.-u)); T*=al/(1.-ps); spec=false; }
    ro=p+n*.003; if(max(T.x,max(T.y,T.z))<.002) break;
  }
  for(int i=0;i<3;i++) L[i]=min(L[i],vec3(3.));
  o0=vec4(L[0],cov); o1=vec4(L[1],1); o2=vec4(L[2],1); o3=vec4(min(blades,vec3(1.)),1);
}
