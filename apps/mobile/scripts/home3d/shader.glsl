precision highp float; precision highp int;
// Home's 3D pieces, path traced: one #if ID==NAME block each (names in render.mjs).
// y is up and the table is y=0.
uniform vec2 uRes; uniform uint uSeed; uniform vec3 uTgt; uniform vec4 uCam; uniform float uCatch;
out vec4 o;
#define PI 3.14159265
#define TAU 6.2831853
uint rs;
float rnd(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; w=(w>>22u)^w; return float(w)/4294967296.; }
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float sat(float x){return clamp(x,0.,1.);}
float dot2(vec2 v){return dot(v,v);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.))-r;}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float rbox2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
// a flat shape given thickness 2h with its edges rounded by r
float extr(float d,float y,float h,float r){vec2 w=vec2(d+r,abs(y)-h+r);return min(max(w.x,w.y),0.)+length(max(w,0.))-r;}
float star2(vec2 p,float r,float rf){const vec2 k1=vec2(.809016994,-.587785252),k2=vec2(-k1.x,k1.y);p.x=abs(p.x);p-=2.*max(dot(k1,p),0.)*k1;p-=2.*max(dot(k2,p),0.)*k2;p.x=abs(p.x);p.y-=r;vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1);float h=clamp(dot(p,ba)/dot(ba,ba),0.,r);return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);}
float tri2(vec2 p,vec2 a,vec2 b,vec2 c){vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c;vec2 q0=v0-e0*sat(dot(v0,e0)/dot(e0,e0)),q1=v1-e1*sat(dot(v1,e1)/dot(e1,e1)),q2=v2-e2*sat(dot(v2,e2)/dot(e2,e2));float s=sign(e0.x*e2.y-e0.y*e2.x);vec2 d=min(min(vec2(dot(q0,q0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),s*(v2.x*e2.y-v2.y*e2.x)));return -sqrt(d.x)*sign(d.y);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}

vec3 gC;float gR;int gM;   // colour, roughness, 0 painted / 1 metal / 2 light / 3 tinted glass
#define P(dd,cc,rr) {float _d=(dd);if(_d<d){d=_d;gC=(cc);gR=(rr);gM=0;}}
#define ME(dd,cc,rr) {float _d=(dd);if(_d<d){d=_d;gC=(cc);gR=(rr);gM=1;}}
#define EM(dd,cc) {float _d=(dd);if(_d<d){d=_d;gC=(cc);gR=.3;gM=2;}}
#define GL(dd,cc,rr) {float _d=(dd);if(_d<d){d=_d;gC=(cc);gR=(rr);gM=3;}}
const vec3 GOLD=vec3(1.,.79,.32),PORC=vec3(.955,.96,.975),INK=vec3(.10,.115,.16),SLATE=vec3(.16,.185,.235);
const vec3 VIO=vec3(.47,.33,.96),VIO2=vec3(.32,.20,.80),NIGHT=vec3(.17,.24,.50);

// the app's own pawn (render/pieceLight), 1.36 tall
float disc(vec2 q,float cy,float R,float h,float rd){vec2 d=vec2(q.x-(R-rd),abs(q.y-cy)-(h-rd));return min(max(d.x,d.y),0.)+length(max(d,0.))-rd;}
float flareR(float y){return .142+.2*pow(max(.68-y,0.)/.58,2.3)+.10*pow(max(y-.70,0.),1.4);}
float pawn(vec3 p){vec2 q=vec2(length(p.xz),p.y);if(length(q-vec2(0,.68))>1.1)return length(q-vec2(0,.68))-.85;
 float d=smin(disc(q,.075,.405,.075,.05),disc(q,.17,.325,.05,.045),.03);float y=clamp(q.y,.1,.82);
 d=smin(d,max((q.x-flareR(y))*.82,max(.1-q.y,q.y-.82)),.05);d=smin(d,disc(q,.815,.24,.047,.044),.025);return min(d,length(q-vec2(0,1.08))-.278);}
// the four seats
const vec3 T0=vec3(.91,.24,.26),T1=vec3(.15,.68,.40),T2=vec3(.94,.60,.07),T3=vec3(.21,.38,.90);
float coin(vec3 p,float R,float h){float r=length(p.xz);float a=extr(r-R,p.y,h,h*.45);return smax(a,-extr(r-R*.80,abs(p.y)-h,h*.38,h*.1),h*.2);}
float coinS(vec3 p,float R,float h){return extr(star2(p.xz*vec2(1,-1),R*.50,.50)-R*.05,p.y,h*1.05,h*.30);}

// a die, half-width 1; the numbers on its three seen sides are top, front, right
float pipd(vec2 q,int n){vec2 mid=q;const float a=.52;float d=9.;q=abs(n==2||n==3?(q.x*q.y<0.?vec2(9):q):q);if(n==1||n==5)d=length(q);if(n==3)d=length(mid);if(n==2||n==3||n==4||n==5||n==6)d=min(d,length(q-a));if(n==6)d=min(d,length(q-vec2(a,0)));return d-.185;}
float dieB(vec3 p){return smax(rbox(p,vec3(1),.20),length(p)-1.52,.10);}
void die(vec3 p,float s,ivec3 n,vec3 face,inout float d){p/=s;p.y-=1.;float b=dieB(p);if(b>.3){if(b*s<d){d=b*s;gC=face;gM=0;gR=.1;}return;}
 vec3 a=abs(p);int k=a.y>a.x&&a.y>a.z?n.x:a.z>a.x?n.y:n.z;vec2 q=a.y>a.x&&a.y>a.z?p.xz:a.z>a.x?p.xy:p.zy;if(a.y>a.x&&a.y>a.z&&k==6)q=q.yx;
 float pd=pipd(q,k);float e=smax(b,-smax(pd,-(b+.07),.03),.03);
 if(e*s<d){d=e*s;bool in_=pd<.012;gC=in_?vec3(1.):face;gR=in_?.18:.07;gM=0;}}
// ---- the game windows: the seats a little brighter, the robot, coins in piles
const vec3 CR=vec3(.93,.25,.28),CG=vec3(.16,.70,.43),CY=vec3(.96,.70,.13),CB=vec3(.26,.44,.95);
void robot(vec3 q,vec3 ac,inout float d){vec2 s=vec2(length(q.xz),q.y);if(length(q-vec3(0,1.,0))>1.5){float e=length(q-vec3(0,1.,0))-1.2;if(e<d){d=e;gC=PORC;gR=.2;gM=0;}return;}
 float b=smin(disc(s,.09,.56,.09,.06),disc(s,.21,.44,.06,.05),.04);b=smin(b,max((s.x-(.17+.27*pow(max(.62-s.y,0.)/.5,2.)))*.8,max(.1-s.y,s.y-.70)),.06);P(b,ac,.12)
 ME(disc(s,.70,.30,.055,.05),vec3(.78,.83,.92),.2)
 vec3 h=q-vec3(0,1.27,0);h.xz=rot(-.16)*h.xz;float hd=smax(rbox(h,vec3(.70,.50,.54),.26),length(h*vec3(.85,1.,1.))-.80,.1);P(hd,PORC,.10)
 float vz=rbox2(h.xy,vec2(.55,.335),.20);P(smax(extr(vz,h.z-.50,.09,.05),length(h*vec3(.85,1.,1.))-.90,.05),vec3(.045,.055,.11),.05)
 {vec3 e=vec3(abs(h.x)-.235,h.y-.02,h.z-.585);EM(length(vec3(e.x*1.15,max(abs(e.y)-.06,0.),e.z*1.6))-.082,vec3(.30,.90,1.)*1.25)}
 {vec3 e=vec3(abs(h.x)-.72,h.y,h.z);ME(extr(length(e.yz)-.20,e.x,.07,.04),vec3(.78,.83,.92),.18) P(extr(length(e.yz)-.12,e.x-.05,.05,.03),ac,.12)}
 ME(cap(h,vec3(0,.46,0),vec3(0,.70,0),.035),vec3(.78,.83,.92),.2) P(length(h-vec3(0,.78,0))-.105,ac,.08)}
// n coins on top of each other, not quite straight
void pile(vec3 p,float n,float seed,inout float d){const float R=.46,h=.075;float b=max(length(p.xz)-R-.08,p.y-n*h*2.-.05);if(b>.25){if(b<d){d=b;gC=GOLD;gR=.2;gM=1;}return;}
 for(float k=-1.;k<=1.;k++){float i=clamp(floor(p.y/(2.*h))+k,0.,n-1.);vec3 q=p-vec3((hash(vec2(i,seed))-.5)*.09,(2.*i+1.)*h,(hash(vec2(i,seed+3.))-.5)*.09);ME(coin(q,R,h),vec3(1.,.76,.24),.18) if(i>n-1.5)P(coinS(q,R,h),vec3(1.,.93,.62),.12)}}
void coinAt(vec3 p,float rx,float rz,inout float d){p.yz=rot(rx)*p.yz;p.xy=rot(rz)*p.xy;ME(coin(p,.46,.075),vec3(1.,.76,.24),.18) P(coinS(p,.46,.075),vec3(1.,.93,.62),.12)}
float heart2(vec2 p){p.x=abs(p.x);if(p.y+p.x>1.)return sqrt(dot2(p-vec2(.25,.75)))-sqrt(2.)/4.;return sqrt(min(dot2(p-vec2(0,1.)),dot2(p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y);}
float bolt2(vec2 p){const int N=6;vec2 v[6]=vec2[6](vec2(.22,1.05),vec2(-.62,-.10),vec2(-.08,-.10),vec2(-.24,-1.05),vec2(.62,.18),vec2(.06,.18));float d=dot2(p-v[0]);float s=1.;for(int i=0,j=N-1;i<N;j=i,i++){vec2 e=v[j]-v[i],w=p-v[i];vec2 b=w-e*sat(dot(w,e)/dot(e,e));d=min(d,dot2(b));bvec3 c=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}return s*sqrt(d);}
void dieC(vec3 p,vec3 at,float s,vec3 r,ivec3 n,vec3 c,inout float d){p-=at;p.xz=rot(r.y)*p.xz;p.xy=rot(r.z)*p.xy;p.yz=rot(r.x)*p.yz;p.y+=s;die(p,s,n,c,d);}
float gemF(vec3 q){float d1=-1e3;for(int i=0;i<8;i++){float a=(float(i)+.5)*TAU/8.;vec2 n=vec2(sin(a),cos(a));float x=dot(q.xz,n);d1=max(d1,(x*.62+(q.y-.36)*.785)-.62);d1=max(d1,(x*.80-q.y*.60)-.70);a=float(i)*TAU/8.;n=vec2(sin(a),cos(a));x=dot(q.xz,n);d1=max(d1,(x*.46+(q.y-.36)*.888)-.555);d1=max(d1,x-1.06);}return max(d1,q.y-.80);}
void gemAt(vec3 p,vec3 c,float s,float yaw,float tilt,inout float d){vec3 q=(p-c)/s;float b=length(q)-1.25;if(b>.3){if(b*s<d){d=b*s;gC=vec3(.44,.30,1.);gR=.1;gM=0;}return;}q.xz=rot(yaw)*q.xz;q.yz=rot(-tilt)*q.yz;float e=gemF(q)*s;if(e<d){d=e;gC=vec3(.44,.30,1.);gR=.02;gM=4;}}

float U;      // how big a "small step" is here
float map(vec3 p){
 float d=1e3;gC=vec3(.8);gR=.3;gM=0;
#if ID==CHEST_SHUT||ID==CHEST_OPEN||ID==GEMS3 // the daily chest, shut and open, and one full of gems
 {const vec3 W1=vec3(.50,.23,.10),W2=vec3(.66,.33,.14);
 vec3 q=p;float bx=rbox(q-vec3(0,.50,0),vec3(1.10,.50,.72),.09);
#if ID==CHEST_OPEN||ID==GEMS3
 bx=smax(bx,-rbox(q-vec3(0,.98,0),vec3(.96,.62,.58),.05),.03);
#endif
 {float pl=smoothstep(.0,.10,abs(fract(q.y*3.+.0)-.5)*2.*.33);P(bx-.012*pl+.012,mix(W1,W2,noise(vec2(q.x*2.5,q.y*16.))),.28)}
 // straps and corners
 {vec3 a=vec3(abs(q.x),q.yz);float f=rbox(q-vec3(0,.50,0),vec3(1.145,.525,.765),.10);
  ME(smax(f,abs(a.x-.70)-.11,.02),GOLD,.22)
  ME(smax(f,-min(q.y-.17,.0)*0.+(q.y-.17),.02),GOLD,.22)
  ME(smax(f,.86-q.y,.02),GOLD,.22)
#if ID==CHEST_OPEN||ID==GEMS3
  d=max(d,-rbox(q-vec3(0,1.1,0),vec3(.955,.74,.575),.05));
#endif
  vec3 r=a-vec3(.70,.52,.775);ME(length(vec3(r.xy,r.z*1.3))-.050,GOLD*1.02,.15) r=a-vec3(.70,.17,.775);ME(length(vec3(r.xy,r.z*1.3))-.045,GOLD,.15)}
 // lid
 {vec3 l=q-vec3(0,1.02,-.66);
#if ID==CHEST_OPEN||ID==GEMS3
 l.yz=rot(-1.22)*l.yz;
#endif
 l.z-=.66;float ra=.72;float ly=l.y;float cyl=length(vec2(max(l.y,0.)*1.12,l.z))-ra;cyl=max(cyl,-l.y);float ld=smax(cyl,abs(l.x)-1.10,.10);
#if ID==CHEST_OPEN||ID==GEMS3
 ld=smax(ld,-max(max(length(vec2(max(l.y,0.)*1.12,l.z))-ra+.12,abs(l.x)-.97),-l.y-.2),.03);
#endif
 float an=atan(l.z,l.y+.001);float pl=smoothstep(.0,.12,abs(fract(an*2.2+.5)-.5)*.9);
 P(ld-.012*pl+.012,mix(W1,W2,noise(vec2(l.x*2.5,an*9.)))*1.08,.26)
 float f=smax(length(vec2(max(l.y,0.)*1.12,l.z))-ra-.045,abs(l.x)-1.145,.08);f=max(f,-l.y-.01);
#if ID==CHEST_OPEN||ID==GEMS3
 f=max(f,-max(max(length(vec2(max(l.y,0.)*1.12,l.z))-ra+.12,abs(l.x)-.97),-l.y-.2));
#endif
 ME(smax(f,abs(abs(l.x)-.70)-.11,.02),GOLD,.22) ME(smax(f,l.y-.15,.02),GOLD,.22) ME(smax(f,1.02-abs(l.x),.02),GOLD,.24)
 // hasp
 vec3 h=l-vec3(0,-.02,.80);ME(extr(rbox2(h.xy-vec2(0,-.05),vec2(.20,.24),.10),h.z,.055,.03),GOLD*1.03,.16)
 float kh=min(length(h.xy-vec2(0,.0))-.055,rbox2(h.xy-vec2(0,-.09),vec2(.026,.09),.01));P(max(kh,abs(h.z)-.062),vec3(.16,.08,.04),.4)}
#if ID==GEMS3
 // full of gems, some spilt
 {float hp=ell(q-vec3(0,.66,0),vec3(1.0,.42,.60));P(max(hp,rbox(q-vec3(0,1.,0),vec3(.95,.8,.57),.05)),vec3(.24,.14,.66),.3)
 const vec4 G[8]=vec4[8](vec4(-.66,1.10,.20,.3),vec4(-.18,1.16,.28,-.4),vec4(.34,1.12,.26,.6),vec4(.72,1.06,.16,-.7),vec4(-.46,1.30,-.18,-.2),vec4(.08,1.42,-.10,.2),vec4(.56,1.30,-.20,.5),vec4(.10,1.10,.44,0.));
 for(int i=0;i<8;i++)gemAt(q,G[i].xyz,.33,G[i].w,.55+.35*hash(vec2(float(i),3.)),d);
 gemAt(p,vec3(-.72,.235,1.16),.35,.5,.965,d);gemAt(p,vec3(.30,.20,1.30),.30,-.6,.965,d);}
#elif ID==CHEST_OPEN
 // the coins
 {float hp=ell(q-vec3(0,.72,0),vec3(1.02,.50,.62));ME(max(hp,rbox(q-vec3(0,1.,0),vec3(.95,.8,.57),.05)),GOLD*.9,.35)
 if(hp<.30){for(int i=0;i<26;i++){float f=float(i);vec2 c=vec2(hash(vec2(f,1.))-.5,hash(vec2(f,2.))-.5)*vec2(1.62,.86);float h=.72+.50*sqrt(max(1.-c.x*c.x/1.04-c.y*c.y/.38,0.));vec3 e=q-vec3(c.x,h-.03+.05*hash(vec2(f,5.)),c.y);e.yz=rot((hash(vec2(f,3.))-.35)*1.3)*e.yz;e.xy=rot((hash(vec2(f,4.))-.5)*1.4)*e.xy;ME(coin(e,.215,.042),vec3(1.,.80,.30),.16)}}
 {vec3 e=q-vec3(.60,1.16,.42);e.xy=rot(.5)*e.xy;float g=max(abs(e.y)*.8+max(abs(e.x),max(abs(e.x*.5+e.z*.866),abs(e.x*.5-e.z*.866)))-.17,e.y-.09);GL(g,vec3(.55,.36,1.),.04)}}
#endif
 }
#elif ID==VS // against the computer: your pawn and a robot built like one
 {P(pawn((p-vec3(-.78,0,.10))/1.18)*1.18,vec3(.93,.25,.28),.09)
 vec3 q=p-vec3(.50,0,-.10);vec2 s=vec2(length(q.xz),q.y);
 float b=smin(disc(s,.09,.56,.09,.06),disc(s,.21,.44,.06,.05),.04);b=smin(b,max((s.x-(.17+.27*pow(max(.62-s.y,0.)/.5,2.)))*.8,max(.1-s.y,s.y-.70)),.06);P(b,PORC,.12)
 ME(disc(s,.70,.30,.055,.05),vec3(.78,.83,.92),.2)
 vec3 h=q-vec3(0,1.27,0);h.xz=rot(-.30)*h.xz;float hd=smax(rbox(h,vec3(.70,.50,.54),.26),length(h*vec3(.85,1.,1.))-.80,.1);P(hd,PORC,.10)
 float vz=rbox2(h.xy-vec2(0,.0),vec2(.55,.335),.20);P(smax(extr(vz,h.z-.50,.09,.05),length(h*vec3(.85,1.,1.))-.90,.05),vec3(.045,.055,.11),.05)
 {vec3 e=vec3(abs(h.x)-.235,h.y-.02,h.z-.585);EM(length(vec3(e.x*1.15,max(abs(e.y)-.06,0.),e.z*1.6))-.082,vec3(.30,.90,1.)*1.25)}
 {vec3 e=vec3(abs(h.x)-.72,h.y,h.z);ME(extr(length(e.yz)-.20,e.x,.07,.04),vec3(.78,.83,.92),.18) P(extr(length(e.yz)-.12,e.x-.05,.05,.03),VIO,.12)}
 ME(cap(h,vec3(0,.46,0),vec3(0,.70,0),.035),vec3(.78,.83,.92),.2) P(length(h-vec3(0,.78,0))-.105,VIO,.08)}
#elif ID==PASS // pass and play: one phone, two arrows going round it
 {vec3 q=p-vec3(0,1.24,0);q.yz=rot(.10)*q.yz;q.xz=rot(-.22)*q.xz;vec3 f=q;f.xy=rot(-.14)*f.xy;f/=.82;f.z-=.10;d/=.82;
 P(extr(rbox2(f.xy,vec2(.56,.95),.17),f.z,.105,.06),vec3(.20,.225,.30),.14) ME(extr(abs(rbox2(f.xy,vec2(.545,.935),.16))-.028,f.z,.112,.03),vec3(.86,.90,.98),.16)
 {vec2 s=f.xy;float sc=rbox2(s,vec2(.485,.87),.11);float z=extr(sc,f.z-.10,.012,.006);if(z<d){d=z;gM=2;gR=.1;vec2 b=s/.42;vec3 c=vec3(.16,.22,.46);if(max(abs(b.x),abs(b.y))<1.02){c=vec3(.95,.96,.98);vec2 a=abs(b);if(min(a.x,a.y)>.22){c=b.x<0.?(b.y>0.?T0:T3):(b.y>0.?T1:T2);if(length(a-.61)<.20)c=vec3(1);}if(max(a.x,a.y)<.22)c=a.x>a.y?(b.x<0.?T0:T2):(b.y>0.?T1:T3);}
   else if(abs(s.y)>.60&&rbox2(vec2(s.x,abs(s.y)-.70),vec2(.30,.055),.05)<0.)c=vec3(.94,.95,.98);gC=c*.62;}}
 d*=.82;
 vec3 g=q;float sg=g.x>0.?1.:-1.;g.xy*=sg;float a=atan(g.y,g.x);const float R=1.08,A0=-1.02,A1=.72;float ca=clamp(a,A0,A1);vec3 on=vec3(cos(ca),sin(ca),0)*R;vec3 e=g-on;const vec3 AC=vec3(1.,.72,.20);
 P(extr(length(e.xy)-.135,e.z,.12,.08),AC,.12)
 {vec3 c=vec3(cos(A1),sin(A1),0)*R;vec2 n1=vec2(cos(A1),sin(A1)),tg=vec2(-sin(A1),cos(A1));vec3 u=g-c;vec2 k=vec2(dot(u.xy,n1),dot(u.xy,tg));P(extr(tri2(k,vec2(-.27,-.02),vec2(.27,-.02),vec2(-.02,.36))-.06,u.z,.12,.08),AC,.12)}}
#elif ID==ROOM // a room of friends: three pawns round a small table, one of them talking
 {float r=length(p.xz);P(extr(r-1.36,p.y-.11,.11,.06),vec3(.25,.19,.62),.14) ME(length(vec2(r-1.34,p.y-.14))-.055,GOLD,.16) P(extr(r-1.12,p.y-.23,.02,.01),vec3(.34,.27,.78),.5)
 P(pawn((p-vec3(-.62,.24,.20))/1.12)*1.12,vec3(.96,.73,.16),.09) P(pawn((p-vec3(.05,.24,-.52))/1.12)*1.12,vec3(.16,.70,.43),.09) P(pawn((p-vec3(.60,.24,.30))/1.12)*1.12,vec3(.26,.44,.95),.09)
 vec3 q=p-vec3(.86,2.30,-.10);q.xz=rot(-.25)*q.xz;float b=extr(rbox2(q.xy,vec2(.52,.33),.26),q.z,.13,.10);b=smin(b,extr(tri2(q.xy,vec2(-.32,-.22),vec2(.02,-.26),vec2(-.34,-.58))-.03,q.z,.10,.07),.06);P(b,PORC,.12)
 {vec3 e=q;e.x=abs(e.x)>.12?abs(e.x)-.24:e.x;P(length(e-vec3(0,.0,.12))-.070,VIO,.12)}}
#elif ID==HOME // home
 {P(rbox(p-vec3(0,.52,0),vec3(.72,.54,.60),.08),PORC,.18)
 {vec3 q=p-vec3(0,.98,0);vec2 a=vec2(abs(q.x),q.y);float r=cap(vec3(a,0),vec3(.98,.0,0),vec3(0,.80,0),.0);float g=tri2(q.xy,vec2(-.86,.0),vec2(.86,.0),vec2(0,.70));P(extr(g,q.z,.56,.04),PORC,.18) P(extr(r-.105,q.z,.74,.08),VIO,.12)}
 P(rbox(p-vec3(.46,1.62,-.10),vec3(.13,.28,.13),.04),PORC*.94,.2)
 ME(extr(min(rbox2(p.xy-vec2(0,.34),vec2(.20,.36),.06),length(p.xy-vec2(0,.62))-.20),p.z-.60,.05,.03),GOLD,.24) P(length(p-vec3(.11,.42,.665))-.035,vec3(.35,.20,.06),.2)
 P(rbox(p-vec3(0,.05,0),vec3(1.02,.06,.86),.05),vec3(.34,.27,.78),.3)}
#elif ID==SHOP // the shop: a bag with a star
 {float t=1.-.10*p.y;vec3 q=vec3(p.x/t,p.y,p.z/t);P(rbox(q-vec3(0,.74,0),vec3(.86,.74,.44),.12)*.9,mix(VIO2,VIO,sat(p.y/1.4)),.14)
 P(rbox(q-vec3(0,1.40,0),vec3(.89,.11,.47),.07)*.9,VIO*1.12,.12)
 {vec3 h=p-vec3(0,1.42,0);for(int i=0;i<2;i++){vec3 e=h-vec3(0,0,i==0?.30:-.30);float a=length(vec2(length(vec2(e.x,max(e.y,0.)))-.40,e.z));a=e.y<0.?length(vec2(abs(e.x)-.40,e.z))+max(-e.y-.25,0.):a;ME(a-.062,GOLD,.18)}}
 vec3 s=p-vec3(0,.74,.425);s.yz=rot(-.02)*s.yz;ME(extr(star2(s.xy,.36,.50)-.04,s.z,.075,.05),GOLD,.18)}
#elif ID==FRIENDS // friends: two together
 {P(pawn((p-vec3(-.34,0,.18))/1.36)*1.36,PORC,.10) P(pawn((p-vec3(.46,0,-.30))/1.22)*1.22,VIO,.10)}
#elif ID==YOU // you: one pawn on a gold ring
 {P(pawn((p-vec3(0,.14,0))/1.36)*1.36,PORC,.10) float r=length(p.xz);P(extr(r-.80,p.y-.08,.08,.04),VIO2,.14) ME(length(vec2(r-.78,p.y-.12))-.06,GOLD,.16)}
#elif ID==COIN // coin
 {vec3 q=p-vec3(0,1.,0);q.yz=rot(-1.571)*q.yz;q.xy=rot(.0)*q.xy;ME(coin(q,1.,.17),vec3(1.,.74,.20),.20) P(coinS(q*vec3(1,1,-1),1.,.17),vec3(1.,.93,.62),.12)}
#elif ID==GEM // gem
 {vec3 q=p-vec3(0,1.02,0);float d1=-1e3;for(int i=0;i<8;i++){float a=(float(i)+.5)*TAU/8.;vec2 n=vec2(sin(a),cos(a));float x=dot(q.xz,n);d1=max(d1,(x*.62+(q.y-.36)*.785)-.62);d1=max(d1,(x*.80-q.y*.60)-.70);}
 for(int i=0;i<8;i++){float a=float(i)*TAU/8.;vec2 n=vec2(sin(a),cos(a));float x=dot(q.xz,n);d1=max(d1,(x*.46+(q.y-.36)*.888)-.555);d1=max(d1,x*1.-1.06);}
 d1=max(d1,q.y-.80);if(d1<d){d=d1;gC=vec3(.44,.30,1.);gR=.02;gM=4;}}
#elif ID==GEAR // settings
 {vec3 q=p-vec3(0,1.,0);float a=atan(q.y,q.x),r=length(q.xy);float st=TAU/8.;float b=a-st*floor(a/st+.5);vec2 e=r*vec2(cos(b),sin(b));float g=smin(r-.70,rbox2(e-vec2(.80,0),vec2(.20,.17-.10*(e.x-.8)),.05),.07);g=smax(g,-(r-.30),.05);ME(extr(g,q.z,.21,.09),vec3(.83,.87,.95),.24) ME(length(vec2(r-.36,q.z-.20))-.05,vec3(.90,.93,1.),.16)}
#elif ID==PEOPLE2||ID==PEOPLE3||ID==PEOPLE4||ID==BOTS2||ID==BOTS3||ID==BOTS4 // who is playing: people, or you and robots
 {
#if ID==PEOPLE2||ID==BOTS2
 const int N=2;vec3 at[2]=vec3[2](vec3(-.62,0,.12),vec3(.62,0,-.12));vec3 c[2]=vec3[2](CR,CY);
#elif ID==PEOPLE3||ID==BOTS3
 const int N=3;vec3 at[3]=vec3[3](vec3(-.98,0,.30),vec3(0,0,-.42),vec3(.98,0,.30));vec3 c[3]=vec3[3](CR,CG,CY);
#else
 const int N=4;
#if ID==BOTS4
 vec3 at[4]=vec3[4](vec3(-1.62,0,.40),vec3(-.62,0,-.42),vec3(.52,0,.40),vec3(1.60,0,-.42));
#else
 vec3 at[4]=vec3[4](vec3(-1.38,0,.34),vec3(-.47,0,-.38),vec3(.47,0,.34),vec3(1.38,0,-.38));
#endif
 vec3 c[4]=vec3[4](CR,CG,CY,CB);
#endif
 for(int i=0;i<N;i++){
#if ID==BOTS2||ID==BOTS3||ID==BOTS4
  if(i>0){robot((p-at[i])/.92,c[i],d);continue;}
#endif
  P(pawn((p-at[i])/1.24)*1.24,c[i],.09)}
 }
#elif ID==COINS1||ID==COINS2||ID==COINS3||ID==HOARD // the entry: a few coins, some stacks, a hoard
 {
#if ID==COINS1
 pile(p-vec3(-.16,0,0),3.,1.,d);coinAt(p-vec3(.52,.34,.16),.18,-.92,d);
#elif ID==COINS2
 pile(p-vec3(-.50,0,-.10),7.,1.,d);pile(p-vec3(.50,0,-.22),5.,2.,d);pile(p-vec3(.10,0,.62),2.,4.,d);
#else
 pile(p-vec3(-.95,0,-.30),7.,1.,d);pile(p-vec3(0,0,-.55),12.,2.,d);pile(p-vec3(.98,0,-.34),9.,3.,d);pile(p-vec3(-.48,0,.50),5.,4.,d);pile(p-vec3(.52,0,.46),3.,5.,d);coinAt(p-vec3(1.18,.36,.62),.16,-.95,d);coinAt(p-vec3(-1.30,.075,.62),0.,0.,d);
#endif
 }
#elif ID==FREE // a friendly game: no coins, a heart
 {vec3 q=p-vec3(0,1.0,0);q.xz=rot(-.30)*q.xz;q.xy=rot(.10)*q.xy;float h=heart2(q.xy/1.62+vec2(0,.52))*1.62;P(extr(h,q.z,.38,.34),vec3(.98,.24,.38),.09)}
#elif ID==CLASSIC // classic: four pawns home
 {vec3 q=p;q.xz=rot(.785)*q.xz;P(extr(rbox2(q.xz,vec2(1.22),.24),q.y-.12,.12,.07),PORC,.14)
 {vec2 g=q.xz;vec2 a=abs(g);int k=a.x>a.y?(g.x<0.?0:2):(g.y<0.?1:3);vec3 c=k==0?CR:k==1?CG:k==2?CY:CB;P(extr(rbox2(g,vec2(1.02),.12),q.y-.25,.04,.025),abs(a.x-a.y)<.05?PORC:c,.12)}
 for(int i=0;i<4;i++){float a=float(i)*PI*.5;P(pawn((p-vec3(cos(a)*.72,.28,sin(a)*.72))/.96)*.96,CR,.09)}}
#elif ID==BLITZ // blitz: a bolt
 {vec3 q=p-vec3(0,1.12,0);q.xz=rot(-.34)*q.xz;q.xy=rot(-.10)*q.xy;P(extr(bolt2(q.xy)-.10,q.z,.24,.14),vec3(1.,.70,.10),.09)}
#elif ID==FRENZY // frenzy: everybody's die at once
 {dieC(p,vec3(-1.02,.46,-.10),.46,vec3(.0,.42,.0),ivec3(6,4,5),CR,d);dieC(p,vec3(1.02,.46,-.14),.46,vec3(.0,-.38,.0),ivec3(3,6,5),CB,d);dieC(p,vec3(.0,.46,.52),.46,vec3(.0,.10,.0),ivec3(2,3,1),CG,d);dieC(p,vec3(.02,1.42,.0),.46,vec3(.42,.5,.38),ivec3(5,6,4),CY,d);}
#elif ID==DAY1||ID==DAY2||ID==DAY3||ID==DAY4||ID==DAY5||ID==DAY6 // the daily coins: a little more every day
 {
#if ID==DAY1
 pile(p-vec3(-.12,0,0),1.,1.,d);coinAt(p-vec3(.42,.24,.20),.10,-.62,d);
#elif ID==DAY2
 pile(p,3.,1.,d);
#elif ID==DAY3
 pile(p-vec3(-.18,0,0),4.,1.,d);coinAt(p-vec3(.50,.34,.18),.18,-.92,d);
#elif ID==DAY4
 pile(p-vec3(-.50,0,-.06),5.,1.,d);pile(p-vec3(.50,0,.10),3.,2.,d);
#elif ID==DAY5
 pile(p-vec3(-.50,0,-.12),7.,1.,d);pile(p-vec3(.50,0,.02),5.,2.,d);
#else
 pile(p-vec3(-.52,0,-.20),8.,1.,d);pile(p-vec3(.50,0,-.26),6.,2.,d);pile(p-vec3(.04,0,.56),3.,4.,d);
#endif
 }
#elif ID==GEMS1||ID==GEMS2 // gems for sale: a few, a heap
 {
#if ID==GEMS1
 gemAt(p,vec3(-.62,.42,.18),.63,.55,.965,d);gemAt(p,vec3(.66,.38,.10),.57,-.60,.965,d);gemAt(p,vec3(.04,1.02,-.30),.66,.05,.42,d);
#else
 gemAt(p,vec3(-1.12,.40,.20),.60,.7,.965,d);gemAt(p,vec3(-.02,.42,.52),.63,.05,.965,d);gemAt(p,vec3(1.12,.40,.16),.60,-.7,.965,d);gemAt(p,vec3(-.56,.50,-.55),.6,.3,.8,d);gemAt(p,vec3(.58,.50,-.55),.6,-.3,.8,d);
 gemAt(p,vec3(-.52,1.08,-.02),.62,.45,.62,d);gemAt(p,vec3(.56,1.06,-.04),.62,-.40,.62,d);gemAt(p,vec3(.02,1.72,-.22),.66,.10,.36,d);
#endif
 }
#elif ID==AD_SCREEN // a screen with a play sign
 {vec3 q=p-vec3(0,1.06,0);q.xz=rot(-.34)*q.xz;P(extr(rbox2(q.xy,vec2(1.30,.86),.26),q.z,.20,.12),PORC,.10) P(extr(rbox2(q.xy,vec2(1.10,.66),.16),q.z-.17,.07,.04),VIO,.10)
 {vec2 g=q.xy;float t=max(-g.x-.24,dot(vec2(g.x,abs(g.y))-vec2(.44,0.),normalize(vec2(.42,.68))));P(extr(t-.05,q.z-.28,.10,.06),vec3(1.,.78,.20),.10)}
 vec3 f=p;f.xz=rot(-.34)*f.xz;P(disc(vec2(length(f.xz*vec2(.62,1.)),f.y),.07,.42,.07,.04),SLATE*1.6,.2) P(cap(f,vec3(0,.1,0),vec3(0,.3,0),.12),SLATE*1.6,.2)}
#elif ID==SOUND // sound: a loudspeaker and two waves
 {vec3 q=p-vec3(-.12,1.02,0);q.xz=rot(-.42)*q.xz;P(rbox(q-vec3(-.66,0,0),vec3(.30,.36,.34),.12),PORC,.12)
 {float r=length(q.yz),x=q.x;float w=.32+.50*sat((x+.50)/.74);float c=smax((r-w)*.82,abs(x+.13)-.37,.05);c=smax(c,-ell(q-vec3(.30,0,0),vec3(.24,.66,.66)),.04);P(c,VIO,.12) ME(length(vec2(r-.79,x-.22))-.075,GOLD,.16) P(length(q-vec3(.10,0,0))-.20,PORC,.10)}
 for(int i=0;i<2;i++){float R=.80+.34*float(i);vec2 e=vec2(q.x-.16,q.y);float a=clamp(atan(e.y,e.x),-.72,.72);P(length(vec3(e-R*vec2(cos(a),sin(a)),q.z))-.095,vec3(1.,.72,.20),.12)}}
#elif ID==MUSIC // music: two notes tied together
 {vec3 q=p-vec3(-.10,1.05,0);q.xz=rot(-.30)*q.xz;const vec3 C=vec3(.98,.28,.50);
 {vec3 e=q-vec3(-.50,-.62,0);e.xy=rot(.38)*e.xy;P(ell(e,vec3(.36,.26,.24)),C,.10) e=q-vec3(.52,-.42,0);e.xy=rot(.38)*e.xy;P(ell(e,vec3(.36,.26,.24)),C,.10)}
 P(cap(q,vec3(-.23,-.55,0),vec3(-.23,.66,0),.085),C,.10) P(cap(q,vec3(.79,-.35,0),vec3(.79,.86,0),.085),C,.10)
 {vec2 e=q.xy-vec2(.28,.74);e.y-=e.x*.196;P(extr(rbox2(e,vec2(.595,.19),.06),q.z,.15,.07)*.94,C,.10)}}
#elif ID==BUZZ // vibration: a phone that shakes
 {vec3 q=p-vec3(0,1.05,0);q.xz=rot(-.22)*q.xz;vec3 f=q;f.xy=rot(-.16)*f.xy;P(extr(rbox2(f.xy,vec2(.50,.86),.17),f.z,.13,.07),SLATE*1.3,.14) ME(extr(abs(rbox2(f.xy,vec2(.49,.85),.16))-.03,f.z,.135,.03),vec3(.86,.90,.98),.16)
 {float z=extr(rbox2(f.xy,vec2(.42,.77),.10),f.z-.128,.012,.006);if(z<d){d=z;gM=2;gR=.1;gC=length(f.xy-vec2(0,.10))<.20?vec3(1.,.74,.22):mix(vec3(.18,.38,.90),vec3(.34,.60,1.),sat(f.y+.5));}}
 {vec3 g=q;g.x=abs(g.x);for(int i=0;i<2;i++){float R=.86+.30*float(i);float a=clamp(atan(g.y,g.x),-.42+.06*float(i),.42-.06*float(i));P(length(vec3(g.xy-R*vec2(cos(a),sin(a))-vec2(.03,0),g.z))-.082,vec3(1.,.72,.20),.12)}}}
#elif ID==MOVES // movement: a pawn in the middle of a hop
 {float r=length((p-vec3(-.80,0,.05)).xz);P(extr(r-.46,p.y-.07,.07,.04),PORC,.14) r=length((p-vec3(.86,0,.05)).xz);P(extr(r-.46,p.y-.07,.07,.04),PORC,.14)
 vec3 q=p-vec3(.34,.92,0);q.xy=rot(-.26)*q.xy;P(pawn(q/.98)*.98,CG,.09)
 for(int i=0;i<4;i++){float f=float(i);vec3 c=vec3(-.82+.27*f,.34+.42*f-.055*f*f,.05);P(length(p-c)-(.075+.028*f),vec3(1.,.72,.20),.12)}}
#elif ID==BELL // the bell
 {vec3 q=p-vec3(0,1.10,0);q.xy=rot(.20)*q.xy;float r=length(q.xz),y=q.y;float b=smin(ell(q-vec3(0,.26,0),vec3(.47,.50,.47)),max((r-(.44+.40*pow(sat((.32-y)/.84),2.3)))*.72,abs(y+.12)-.44),.10);b=smax(b,-ell(q-vec3(0,-.62,0),vec3(.70,.42,.70)),.04);ME(b,GOLD,.20) ME(length(vec2(r-.82,y+.54))-.095,vec3(1.,.83,.42),.16)
 ME(length(vec2(length(q.xy-vec2(0,.86))-.15,q.z))-.060,GOLD,.16) P(length(q-vec3(0,-.70,0))-.20,VIO,.10)}
#elif ID==GLOBE // languages: a globe on a stand
 {vec3 q=p-vec3(0,1.16,0);vec3 s=q;s.xy=rot(-.36)*s.xy;s.xz=rot(.5)*s.xz;vec3 u=normalize(s);float l=noise(u.xy*2.3+u.z*1.7+3.1)*.6+noise(u.yz*4.6+u.x*2.1+9.)*.4;float k=smoothstep(.47,.53,l);P((length(s)-.74-.035*k)*.8,k>.5?vec3(.20,.74,.42):vec3(.20,.46,.98),.12)
 {vec3 e=q;e.xy=rot(-.36)*e.xy;e.xz=rot(-.35)*e.xz;float R=length(e.xy);float g=length(vec2(R-.94,e.z))-.055;ME(e.x<-.35&&false?9.:g,GOLD,.16) ME(length(vec3(e.x,abs(e.y)-.92,e.z))-.09,GOLD,.16)}
 vec2 t=vec2(length(p.xz),p.y);P(smin(disc(t,.08,.56,.08,.06),disc(t,.20,.18,.14,.05),.10),VIO2,.14)}
#elif ID==BOOK // how to play: a book with a question mark
 {vec3 q=p-vec3(0,1.02,0);q.xz=rot(-.46)*q.xz;q.yz=rot(.10)*q.yz;P(rbox(q-vec3(.05,0,0),vec3(.66,.84,.19),.04),vec3(.97,.95,.90),.4) {vec3 e=q;e.z=abs(e.z)-.23;P(rbox(e,vec3(.76,.95,.055),.05),CR,.12)} P(rbox(q-vec3(-.70,0,0),vec3(.10,.95,.27),.09),CR*.92,.12)
 {vec2 e=q.xy-vec2(.04,.20);float a=atan(e.x,e.y);a=clamp(a,-1.75,2.30);float g=length(vec3(e-.28*vec2(sin(a),cos(a)),(q.z-.29)))-.085;vec2 k=.28*vec2(sin(2.30),cos(2.30));vec3 h=vec3(e,q.z-.29);g=smin(g,cap(h,vec3(k,0),vec3(.01,-.44,0),.085),.03);g=min(g,length(h-vec3(.01,-.70,0))-.105);ME(g,GOLD,.16)}}
#elif ID==WRITE // write to us
 {vec3 q=p-vec3(0,1.16,0);q.xz=rot(-.30)*q.xz;float b=extr(rbox2(q.xy,vec2(.98,.64),.46),q.z,.25,.18);b=smin(b,extr(tri2(q.xy,vec2(-.62,-.40),vec2(-.02,-.52),vec2(-.70,-1.06))-.05,q.z,.18,.12),.10);P(b,PORC,.12) {vec3 e=q;e.x=abs(e.x)>.21?abs(e.x)-.42:e.x;P(length(e-vec3(0,.0,.23))-.135,VIO,.12)}}
#elif ID==BARS // numbers: three bars
 {vec3 q=p;q.xz=rot(-.34)*q.xz;P(rbox(q-vec3(0,.07,0),vec3(1.12,.07,.46),.05),PORC,.14) P(rbox(q-vec3(-.68,.48,0),vec3(.27,.38,.27),.09),CB,.10) P(rbox(q-vec3(0,.76,0),vec3(.27,.66,.27),.09),CY,.10) P(rbox(q-vec3(.68,1.06,0),vec3(.27,.96,.27),.09),CR,.10)}
#elif ID==LETTER // a request: a letter with a seal
 {vec3 q=p-vec3(0,1.0,0);q.xz=rot(-.30)*q.xz;q.xy=rot(.10)*q.xy;float b=extr(rbox2(q.xy,vec2(1.10,.74),.12),q.z,.13,.07);vec2 e=vec2(abs(q.x),q.y);float l=abs(dot(e-vec2(0,-.10),normalize(vec2(-.80,1.06))));float g=max(l-.028,-(q.z-.02));P(smax(b,-max(g,q.z>0.?-1.:1.),.03),PORC,.14) P(extr(length(q.xy-vec2(0,-.06))-.27,q.z-.14,.08,.05),CR,.10) {vec2 h=(q.xy-vec2(0,-.19))/.30;P(extr(heart2(h)*.30,q.z-.215,.03,.02),PORC,.14)}}
#elif ID==CUP // games won: a cup
 {vec3 q=p;q.xz=rot(-.22)*q.xz;float r=length(q.xz);float b=smax(ell(q-vec3(0,1.66,0),vec3(.66,.90,.66)),q.y-1.74,.03);b=smax(b,-ell(q-vec3(0,1.76,0),vec3(.56,.72,.56)),.03);ME(b,GOLD,.18) ME(length(vec2(r-.63,q.y-1.74))-.065,vec3(1.,.85,.45),.14)
 {vec3 e=vec3(abs(q.x)-.70,q.y-1.38,q.z);e.y*=.86;ME((length(vec2(length(e.xy)-.27,e.z))-.075)*.9,GOLD,.18)} ME(cap(q,vec3(0,.40,0),vec3(0,.90,0),.115),GOLD,.18) ME(disc(vec2(r,q.y),.66,.21,.06,.05),GOLD,.16) ME(disc(vec2(r,q.y),.40,.38,.06,.05),GOLD,.18) P(rbox(q-vec3(0,.18,0),vec3(.56,.18,.50),.08),VIO2,.14)
 {vec3 s=q-vec3(0,1.38,.62);s.yz=rot(.22)*s.yz;P(extr(star2(s.xy,.25,.50)-.03,s.z,.07,.04),PORC,.12)}}
#elif ID==SAFE // kept safe: a shield with a tick
 {vec3 q=p-vec3(0,1.22,0);q.xz=rot(-.32)*q.xz;vec2 e=vec2(abs(q.x),q.y);float s=e.y>0.?max(e.x-.66,e.y-.64):length(vec2(e.x+.62,e.y))-1.28;s-=.10;ME(extr(s,q.z,.20,.12),GOLD,.18) P(extr(s+.15,q.z-.12,.14,.07),CB,.10)
 {vec3 h=vec3(q.xy,q.z-.27);float t=min(cap(h,vec3(-.30,.04,0),vec3(-.07,-.22,0),.095),cap(h,vec3(-.07,-.22,0),vec3(.34,.30,0),.095));P(t,PORC,.10)}}
#elif ID==CLOCK // games you played: a clock
 {vec3 q=p-vec3(0,1.06,0);q.xz=rot(-.32)*q.xz;float r=length(q.xy);P(extr(r-.92,q.z,.24,.14),VIO,.12) P(extr(r-.74,q.z-.14,.13,.03),PORC,.14) {float a=atan(q.x,q.y);float st=TAU/12.;float k=floor(a/st+.5);float b=a-k*st;vec3 e=vec3(r*sin(b),r*cos(b)-.60,q.z-.27);bool m=mod(k+12.,3.)<.5;P(cap(e,vec3(0,m?-.06:0.,0),vec3(0,.03,0),m?.045:.028),SLATE,.2)}
 vec3 h=vec3(q.xy,q.z-.29);P(cap(h,vec3(0),vec3(-.26,.18,0),.060),SLATE,.18) P(cap(h,vec3(0),vec3(.12,.46,0),.048),SLATE,.18) ME(length(h)-.095,GOLD,.16)}
#elif ID==GIFT // for bringing a friend: a present
 {vec3 q=p;q.xz=rot(-.42)*q.xz;P(rbox(q-vec3(0,.50,0),vec3(.76,.50,.66),.07),CR,.12) P(rbox(q-vec3(0,1.06,0),vec3(.87,.17,.77),.07),CR*1.04,.12)
 ME(rbox(q-vec3(0,.50,0),vec3(.17,.505,.685),.03),GOLD,.20) ME(rbox(q-vec3(0,.50,0),vec3(.785,.505,.17),.03),GOLD,.20) ME(rbox(q-vec3(0,1.065,0),vec3(.17,.185,.795),.03),GOLD,.18) ME(rbox(q-vec3(0,1.065,0),vec3(.895,.185,.17),.03),GOLD,.18)
 {vec3 e=vec3(abs(q.x)-.31,q.y-1.50,q.z);e.xy=rot(.42)*e.xy;e.y*=1.45;float t=length(vec2(length(e.xy)-.27,max(abs(e.z)-.08,0.)))-.065;ME(t*.68,GOLD,.18) ME(ell(q-vec3(0,1.36,0),vec3(.17,.15,.19)),vec3(1.,.85,.45),.16)}}
#elif ID==ADD // someone new: a pawn and a plus
 {P(pawn((p-vec3(-.22,0,-.10))/1.42)*1.42,PORC,.10) vec3 q=p-vec3(.62,.58,.56);P(extr(length(q.xy)-.50,q.z,.13,.08),vec3(.16,.72,.40),.11) float g=min(rbox2(q.xy,vec2(.29,.085),.05),rbox2(q.xy,vec2(.085,.29),.05));P(extr(g,q.z-.13,.05,.03),PORC,.12)}
#elif ID==SEAT_RED||ID==SEAT_GREEN||ID==SEAT_YELLOW||ID==SEAT_BLUE||ID==SEAT_FREE // a seat at the table: taken, or waiting
 {float r=length(p.xz);
#if ID==SEAT_FREE
 P(extr(r-1.10,p.y-.12,.12,.08),vec3(.20,.26,.46),.2) P(extr(r-.88,p.y-.24,.05,.03),vec3(.14,.18,.34),.4)
#else
 const vec3 SC=ID==SEAT_RED?vec3(1.,.34,.48):ID==SEAT_GREEN?vec3(.18,.76,.52):ID==SEAT_YELLOW?vec3(1.,.66,.20):vec3(.30,.56,1.);
 P(extr(r-1.10,p.y-.12,.12,.08),SC*.72,.14) P(length(vec2(r-1.04,p.y-.22))-.055,PORC,.12) P(extr(r-.94,p.y-.24,.05,.03),SC,.3)
#endif
 }
#elif ID==CHAT||ID==TALK // a speech bubble: green sends it in a chat, blue is the chat of this room
 {vec3 q=p-vec3(0,1.12,0);q.xz=rot(-.26)*q.xz;q.xy=rot(.05)*q.xy;float b=rbox2(q.xy-vec2(0,.10),vec2(1.10,.80),.52);b=smin(b,tri2(q.xy,vec2(-.72,-.45),vec2(-.10,-.60),vec2(-.86,-1.08))-.05,.10);P(extr(b,q.z,.24,.15),ID==CHAT?vec3(.13,.74,.38):vec3(.30,.50,1.),.10)
 for(int i=-1;i<2;i++)P(ell(q-vec3(float(i)*.50,.10,.24),vec3(.155,.155,.09)),PORC,.12)}
#elif ID==LINK // a link
 {vec3 q=p-vec3(0,1.06,0);q.xz=rot(-.25)*q.xz;q.xy=rot(.72)*q.xy;vec3 a=q-vec3(-.52,0,0);a.yz=rot(.62)*a.yz;vec3 g=vec3(max(abs(a.x)-.34,0.),a.y,a.z);P(length(vec2(length(g.xy)-.40,g.z))-.155,CB,.09)
 a=q-vec3(.52,0,0);a.yz=rot(-.62)*a.yz;g=vec3(max(abs(a.x)-.34,0.),a.y,a.z);P(length(vec2(length(g.xy)-.40,g.z))-.155,PORC,.10)}
#elif ID==BOT // a computer player
 {vec3 q=p;q.xz=rot(.10)*q.xz;robot(q,CB,d);}
#elif ID==PAIR // two friends, for a white key
 {P(pawn((p-vec3(-.34,0,.18))/1.36)*1.36,CB,.10) P(pawn((p-vec3(.46,0,-.30))/1.22)*1.22,CG,.10)}
#elif ID==FIND // find a player
 {vec3 q=p-vec3(-.16,1.24,0);q.xz=rot(-.30)*q.xz;ME(length(vec2(length(q.xy)-.60,q.z))-.105,GOLD,.16) GL(ell(q,vec3(.56,.56,.10)),vec3(.62,.82,1.),.04) vec2 n=normalize(vec2(.70,-.72));vec3 a=vec3(n*.70,0),b=vec3(n*1.46,0);ME(cap(q,a,vec3(n*.90,0),.10),GOLD,.18) P(cap(q,vec3(n*.98,0),b,.155),VIO,.12)}
#elif ID==CROWN // the winner's crown
 {vec3 q=p;q.xz=rot(.18)*q.xz;q.yz=rot(-.10)*q.yz;float r=length(q.xz),a=atan(q.x,q.z);float k=TAU/5.;float w=abs(mod(a+k*.5,k)-k*.5)/(k*.5);float top=mix(1.34,.62,pow(w,.85));float rr=.80+.20*q.y;
 float band=max(abs(r-rr)-.05,max(q.y-top,.10-q.y));P(band*.62,vec3(1.,.72,.16),.10) ME(length(vec2(r-.84,q.y-.14))-.115,vec3(1.,.85,.45),.15)
 P(max(ell(q-vec3(0,.20,0),vec3(.74,.60,.74)),.10-q.y),vec3(.78,.12,.22),.45)
 for(int i=0;i<5;i++){float t=float(i)*k;vec3 c=vec3(sin(t)*1.075,1.42,cos(t)*1.075);ME(length(q-c)-.135,vec3(1.,.87,.50),.14)
  float u=t+k*.5;vec3 j=vec3(sin(u)*.93,.36,cos(u)*.93);int m=i%4;P(length((q-j)*vec3(1.,1.,1.))-.105,m==0?CB:m==1?CG:m==2?CR:CY,.05)}}
#endif
 return d;}

vec3 nrm(vec3 p){vec2 e=vec2(1,-1)*.0012*U;return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
const vec3 KEY=normalize(vec3(-.58,.95,.42));
vec3 lin(vec3 c){return pow(max(c,0.),vec3(2.2));}
// the room: dim and blue, a big soft lamp up and to the left, a cool strip on the right
vec3 envM(vec3 d);
vec3 env(vec3 d,bool sp){
 vec3 c=mix(vec3(.10,.13,.30),vec3(.74,.80,1.),smoothstep(-.35,.95,d.y))*.72;
 c+=vec3(1.,.90,.78)*2.2*smoothstep(.78,.95,dot(d,normalize(vec3(.80,.30,-.55))));
 c+=vec3(.55,.70,1.)*2.0*smoothstep(.80,.96,dot(d,normalize(vec3(-.90,.12,-.42))));
 if(sp){vec3 u=normalize(cross(vec3(0,1,0),KEY)),v=cross(KEY,u);float z=dot(d,KEY);if(z>0.){vec2 q=vec2(dot(d,u),dot(d,v))/z;float b=max(abs(q.x)-.40,abs(q.y)-.30);c+=vec3(1.,.97,.92)*8.*smoothstep(.08,-.04,b);}
  vec3 k2=normalize(vec3(.62,.62,.48));u=normalize(cross(vec3(0,1,0),k2));v=cross(k2,u);z=dot(d,k2);if(z>0.){vec2 q=vec2(dot(d,u),dot(d,v))/z;float b=max(abs(q.x)-.10,abs(q.y)-.42);c+=vec3(.80,.88,1.)*2.6*smoothstep(.08,-.04,b);}}
 return c;}
vec3 envM(vec3 d){vec3 c=env(d,true)*.80;c+=mix(vec3(.80,.66,.52),vec3(1.05,1.,.95),smoothstep(-.6,.6,d.y))*.92;c*=1.-.45*smoothstep(.10,.0,abs(d.y+.10-.25*d.x));return c;}
const vec3 FELT=vec3(.045,.070,.200);
float march(vec3 ro,vec3 rd,float tm){float t=0.;for(int i=0;i<150;i++){float d=map(ro+rd*t);if(d<.0008*U)return t;t+=d*.90;if(t>tm)break;}return -1.;}
vec3 cosdir(vec3 n){float a=TAU*rnd(),z=2.*rnd()-1.;float s=sqrt(max(0.,1.-z*z));return normalize(n*1.0005+vec3(s*cos(a),s*sin(a),z));}
// light coming back up off the felt
vec3 miss(vec3 rd,bool sp,bool mm){if(mm)return rd.y<-.02?mix(envM(rd),FELT*2.,smoothstep(-.02,-.9,rd.y)*.7):envM(rd);if(rd.y<-.02)return FELT*1.6;return env(rd,sp);}

void main(){
 rs=uSeed*719393u+uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u;rnd();rnd();
 vec2 px=(gl_FragCoord.xy+vec2(rnd()+rnd()-1.,rnd()+rnd()-1.)*.75-.5*uRes)/uRes.x*2.;
 float pi=uCam.x,ya=uCam.y,D=uCam.z,H=uCam.w;U=H/1.5;
 vec3 b0=vec3(cos(pi)*sin(ya),sin(pi),cos(pi)*cos(ya));vec3 rt=vec3(cos(ya),0,-sin(ya)),up=cross(b0,rt);
 vec3 ro=uTgt+b0*D;vec3 rd=normalize(uTgt+(rt*px.x+up*px.y)*H-ro);float FAR=D+H*4.;
 vec3 thr=vec3(1),col=vec3(0);bool sp=true,mm=false;
 for(int b=0;b<5;b++){
  float t=march(ro,rd,b==0?FAR:H*4.);
  if(t<0.||(b==0&&uCatch>.5&&(ro+rd*t).y<.0)){
   if(b==0){ // the felt itself is see-through: only the shadow on it is kept
    if(uCatch<.5||rd.y>-.01){o=vec4(0);return;}
    vec3 p=ro+rd*(-ro.y/rd.y);p.y+=.004*U;vec3 L=normalize(KEY+.20*(vec3(rnd(),rnd(),rnd())*2.-1.));float k=march(p,L,H*3.)>0.?1.:0.;float a=march(p,cosdir(vec3(0,1,0)),H*.55)>0.?1.:0.;
    vec2 eg=1.-abs(px)*vec2(1,uRes.x/uRes.y);float al=(.52*k+.42*a)*smoothstep(0.,.16,min(eg.x,eg.y));o=vec4(vec3(.004,.007,.028)*al,al);return;}
   col+=thr*miss(rd,sp,mm);break;}
  vec3 p=ro+rd*t;map(p);vec3 c0=gC;float r2=gR;int mt=gM;vec3 n=nrm(p);if(dot(n,rd)>0.)n=normalize(n-rd*dot(n,rd)*1.02);
  vec3 al=lin(min(c0,1.));float nv=max(dot(n,-rd),0.);float ep=.004*U;
  if(mt==2){col+=thr*lin(c0)*1.25;if(b==0&&rnd()<.93)break;if(b>0)break;thr*=.07/.07*vec3(.6)*max(pow(1.-nv,3.),.08);rd=reflect(rd,n);ro=p+n*ep;continue;}
  if(mt==1){thr*=al+(1.-al)*pow(1.-nv,5.);rd=normalize(reflect(rd,n)+r2*r2*3.*cosdir(n)*rnd());if(dot(rd,n)<0.)rd=reflect(rd,n);ro=p+n*ep;sp=true;mm=true;continue;}
  mm=false;if(mt==4){float fr=.08+.92*pow(1.-nv,5.);if(rnd()<.30){thr*=fr/.30;rd=reflect(rd,n);ro=p+n*ep;sp=true;continue;}vec3 rf=refract(rd,n,1./2.2);vec2 k2=p.xy*1.1+rf.xy*1.9;float k=dot(sin(k2.xyx*vec3(2.1,2.6,1.4)+n.zxy*4.),vec3(.34))+.45;k=sat(k);col+=thr/.70*(1.-fr)*(mix(lin(vec3(.30,.13,.90)),lin(vec3(.66,.50,1.)),smoothstep(.10,.95,k))*(.60+.70*max(dot(n,KEY),0.))+vec3(1)*pow(k,5.)*.55);break;}
  float fr=.045+.955*pow(1.-nv,5.);if(r2>.25)fr*=.55;float pk=clamp(fr,.12,.85);
  if(rnd()<pk){thr*=fr/pk;vec3 h=reflect(rd,n);rd=normalize(h+r2*r2*4.*(cosdir(h)-h)*.5);if(dot(rd,n)<0.)rd=h;ro=p+n*ep;sp=true;}
  else{thr*=al*(1.-fr)/(1.-pk);
   // tinted glass is painted from inside: light arrives through it, brighter away from the lamp
   if(mt==3){vec3 rf=refract(rd,n,1./1.45);float back=.35+.9*pow(max(dot(rf,normalize(KEY*vec3(-1,-1,-1)+vec3(0,.2,0))),0.),2.);col+=thr*back*.62*vec3(1.,1.02,1.08);thr*=.80;}
   vec3 L=normalize(KEY+.20*(vec3(rnd(),rnd(),rnd())*2.-1.));float nl=dot(n,L);float ss=mt==3?.6:.12;float w=mix(max(nl,0.),max((nl+.35)/1.35,0.),ss);
   if(w>0.){float vis=1.;if(nl>-.05)vis=march(p+n*ep*3.,L,H*3.)<0.?1.:0.;else vis=ss;col+=thr*w*mix(vec3(mt==3?.30:.03),vec3(1),vis)*vec3(1.,.965,.91)*1.95;}
   rd=cosdir(n);ro=p+n*ep;sp=false;}
  if(b>1){float s=max(thr.x,max(thr.y,thr.z));if(rnd()>s)break;thr/=max(s,.05);}
 }
 o=vec4(min(col,vec3(10.)),1.);
}
