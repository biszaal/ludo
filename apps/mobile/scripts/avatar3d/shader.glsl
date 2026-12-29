// The avatars, one 3D model each, path-traced by gen-avatars.mjs. ID is the
// character being drawn; the names it is compared with (LEO, ONYX_II) are put in
// front of this file by the generator, from its list.
precision highp float; precision highp int;
uniform float uPhase,uShut,uHalf; uniform vec2 uRes; uniform uint uSeed; uniform vec2 uYaw;
out vec4 o;
#define PI 3.14159265
#define TAU 6.2831853
uint rs;
float rnd(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; w=(w>>22u)^w; return float(w)/4294967296.; }

mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/b;}
float ell2(vec2 p,vec2 r){float a=length(p/r),b=length(p/(r*r));return b<1e-5?-min(r.x,r.y):a*(a-1.)/b;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.))-r;}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float rbox2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float rcone(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 ba=b-a;float l2=dot(ba,ba),rr=r1-r2,a2=l2-rr*rr,il2=1./l2;vec3 pa=p-a;float y=dot(pa,ba),z=y-l2;vec3 xx=pa*l2-ba*y;float x2=dot(xx,xx),y2=y*y*l2,z2=z*z*l2,k=sign(rr)*rr*rr*x2;
 if(sign(z)*a2*z2>k)return sqrt(x2+z2)*il2-r2; if(sign(y)*a2*y2<k)return sqrt(x2+y2)*il2-r1; return (sqrt(x2*a2*il2)+y*rr)*il2-r1;}
// centre line of an arc opening downwards (a hill), half-angle ap, radius ra, crest at the origin
float hill(vec2 p,float ap,float ra){p.y+=ra;vec2 sc=vec2(sin(ap),cos(ap));p.x=abs(p.x);return (sc.y*p.x>sc.x*p.y)?length(p-sc*ra):abs(length(p)-ra);}
float star2(vec2 p,float r,float rf){const vec2 k1=vec2(.809016994,-.587785252),k2=vec2(-k1.x,k1.y);p.x=abs(p.x);p-=2.*max(dot(k1,p),0.)*k1;p-=2.*max(dot(k2,p),0.)*k2;p.x=abs(p.x);p.y-=r;vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1);float h=clamp(dot(p,ba)/dot(ba,ba),0.,r);return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);}
float star(vec3 p,float s){p/=s;float d=star2(p.xy,1.,.5);return (length(vec2(max(d+.22,0.),p.z))-.24)*s*.85;}
// four-point sparkle
float spark(vec3 p,float s){p=abs(p/s);float d=pow(pow(p.x+.0001,.6)+pow(p.y+.0001,.6),1./.6)-1.;return max(d*.35,p.z-.12)*s;}
float drop(vec3 p,float s){p/=s;return rcone(p,vec3(0,-.2,0),vec3(0,.75,0),.42,.03)*s;}

// move into the frame of a point on the head, z pointing out of the skin
vec3 at(vec3 q,float x,float y){float yaw=asin(clamp(x/sqrt(1.-y*y),-1.,1.)),pi=asin(y);
 float cx=cos(yaw),sx=sin(yaw);q=vec3(q.x*cx-q.z*sx,q.y,q.x*sx+q.z*cx);
 float cy=cos(pi),sy=sin(pi);q=vec3(q.x,q.y*cy-q.z*sy,q.y*sy+q.z*cy);q.z-=1.;return q;}
vec3 bend(vec3 l){l.z+=.5*dot(l.xy,l.xy)*(1.+.25*dot(l.xy,l.xy));return l;}

float closed(vec3 q,float x,float y,float ang,float ap,float ra,float th,float flip){vec3 l=bend(at(q,x,y));l.xy=rot(ang)*l.xy;l.y*=flip;return (length(vec2(hill(l.xy,ap,ra),l.z))-th)*.95;}
// ---- characters: one block each in map(). q is model space, h the same with the
// head as a unit ball, ha/qa mirrored left to right
vec3 gC; float gR,gE; int gM; mat3 Rm; vec3 Off; float Sc;
#define P(dd,cc,rr) {float _d=(dd); if(_d<d){d=_d;gC=cc;gR=rr;gM=0;gE=0.;}}
#define GLD(dd) {float _d=(dd); if(_d<d){d=_d;gC=vec3(1.,.77,.28);gR=.22;gM=1;gE=0.;}}
float ln(float d,float w){return 1.-smoothstep(w-.008,w+.008,d);}
float sat(float x){return clamp(x,0.,1.);}
vec3 blush(vec3 c,vec3 q,float x,float y,vec3 b,float k){vec2 u=(vec2(abs(q.x),q.y)-vec2(x,y))*vec2(1.,1.25);return mix(c,b,k*exp(-dot(u,u)*22.)*step(0.,q.z));}
void paintEye(vec2 u,vec3 ir){gM=0;gR=.05;float r=length(u);gC=mix(vec3(.030,.022,.028),ir,smoothstep(.15,-.95,u.y)*.8);
 gE=max(1.-smoothstep(.27,.32,length(u-vec2(-.27,.36))),.85*(1.-smoothstep(.12,.16,length(u-vec2(.32,-.30)))));}
void eye(vec3 h,float x,float y,vec2 r,vec3 ir,inout float d){vec3 l=at(h,x,y);float e=ell(l+vec3(0,0,.05),vec3(r,.15));if(e<d){d=e;paintEye(l.xy/r,ir);}}
void eyes(vec3 h,float x,float y,vec2 r,vec3 ir,inout float d){eye(h,-x,y,r,ir,d);eye(h,x,y,r,ir,d);}
float wm(vec2 p,float s){p.x=abs(p.x);return p.y<0.?abs(length(p-vec2(s,0.))-s):min(length(p),length(p-vec2(2.*s,0.)));}
float smile(vec2 p,float ap,float ra){return hill(vec2(p.x,-p.y),ap,ra);}
float ellp(vec2 p,vec2 r){return length(p/r);}
float eb(vec2 p,vec2 c,float a,float len,float cur){p-=c;p=rot(a)*p;p.y+=cur*p.x*p.x;return length(vec2(p.x-clamp(p.x,-len,len),p.y));}
const vec3 INKC=vec3(.20,.10,.08), PNK=vec3(1.,.45,.48), CRM=vec3(1.,.95,.86), WHT=vec3(.985,.98,.97);
const vec3 BRN=vec3(.50,.27,.12);

void setPose(float t){vec3 r=vec3(.02,0,0);Off=vec3(0);Sc=1.;
#if ID==RIBBIT
 Off.y=-.10;r=vec3(-.02,.10,.03);
#elif ID==GAJU
 Sc=.85;r=vec3(.0,-.12,0);Off.y=.02;
#elif ID==MOCHI
 Sc=.87;Off.y=-.40;r=vec3(.0,.08,-.02);
#elif ID==RUSTY||ID==KITO
 Sc=1.0;Off.y=-.16;r=vec3(.0,-.10,.02);
#elif ID==LOTL
 Sc=.87;r=vec3(-.02,.06,.03);Off.y=-.10;
#elif ID==PIXIE
 Sc=.92;Off=vec3(.04,-.26,0);r=vec3(.02,.26,.02);
#elif ID==YAKKU
 Sc=.90;Off.y=-.16;r=vec3(.04,.08,0);
#elif ID==LEO
 Sc=.94;Off.y=-.24;r=vec3(.0,.08,0);
#elif ID==ZARA
 Sc=1.0;Off.y=-.20;r=vec3(.0,-.12,.02);
#elif ID==BOLT
 Sc=.96;Off.y=-.14;r=vec3(.02,.14,0);
#elif ID==DRACO
 Sc=.90;Off.y=-.10;r=vec3(.03,.16,0);
#elif ID==HOOT
 Sc=1.0;Off.y=-.08;r=vec3(.0,.08,0);
#elif ID==CHIKU
 Sc=1.02;r=vec3(0,-.08,.04);
#elif ID==BAO||ID==SHERU||ID==TASHI
 Sc=1.05;Off.y=-.06;r=vec3(0,.10,-.03);
#elif ID==PIP
 Sc=1.04;Off.y=-.02;r=vec3(0,.08,.02);
#elif ID==SUNNY
 Sc=float(0.96);Off.y=float(-0.26);r=vec3(0,0.12,-0.03);
#elif ID==COCO
 Sc=float(0.86);Off.y=float(-0.26);r=vec3(0,-0.08,0.03);
#elif ID==REX
 Sc=float(1.0);Off.y=float(-0.14);r=vec3(-0.02,0.16,0.02);
#elif ID==NINA
 Sc=float(0.96);Off.y=float(-0.2);r=vec3(0,-0.1,-0.04);
#elif ID==MILO
 Sc=float(1.02);Off.y=float(-0.1);r=vec3(0,-0.12,0.03);
#elif ID==IVY
 Sc=float(0.92);Off.y=float(-0.24);r=vec3(0,0.1,0.04);
#elif ID==ACE
 Sc=float(0.98);Off.y=float(-0.12);r=vec3(0,-0.14,0.02);
#elif ID==RUBY
 Sc=float(0.98);Off.y=float(-0.2);r=vec3(0,0.12,-0.03);
#elif ID==BRUNO
 Sc=float(1.0);Off.y=float(-0.1);r=vec3(0,-0.1,0.02);
#elif ID==NOVA
 Sc=float(0.96);Off.y=float(-0.26);r=vec3(0,0.14,0.03);
#elif ID==ONYX
 Sc=float(1.0);Off.y=float(-0.12);r=vec3(-0.02,-0.1,-0.03);
#elif ID==LAUREL
 Sc=float(1.0);Off.y=float(-0.1);r=vec3(0,0.14,0.02);
#elif ID==SAGA
 Sc=float(0.85);Off.y=float(-0.18);r=vec3(0,-0.1,0.02);
#elif ID==PHARO
 Sc=float(0.92);Off.y=float(-0.12);r=vec3(0,0.08,0);
#elif ID==REGIS
 Sc=float(0.84);Off.y=float(-0.12);r=vec3(0,0.12,-0.02);
#elif ID==ASTRA
 Sc=float(0.96);Off.y=float(-0.12);r=vec3(0,-0.12,0.03);
#elif ID==SELENE
 Sc=float(0.92);Off.y=float(-0.12);r=vec3(0,0.12,-0.02);
#elif ID==SOLIS
 Sc=float(0.86);Off.y=float(-0.14);r=vec3(0,-0.06,0);
#elif ID==RANA
 Sc=float(0.92);Off.y=float(-0.2);r=vec3(0,0.12,0.0);
#elif ID==MIRA
 Sc=float(1.0);Off.y=float(-0.08);r=vec3(0,-0.1,-0.03);
#elif ID==SYLVA
 Sc=float(1.0);Off.y=float(-0.1);r=vec3(0,0.1,0.03);
#elif ID==VEGA
 Sc=float(0.8);Off.y=float(-0.1);r=vec3(0,0.12,0);
#elif ID==FROST
 Sc=float(0.96);Off.y=float(-0.2);r=vec3(0,-0.1,0.02);
#elif ID==DIYA
 Sc=float(0.88);Off.y=float(-0.16);r=vec3(0,0.08,0);
#elif ID==EMBER
 Sc=float(0.86);Off.y=float(-0.18);r=vec3(0,-0.12,0.02);
#elif ID==RANI
 Sc=float(0.84);Off.y=float(-0.12);r=vec3(0,0.1,0);
#elif ID==ONYX_II
 Sc=float(1.0);Off.y=float(-0.14);r=vec3(-0.02,0.16,0.02);
#elif ID==RAJA
 Sc=float(0.8);Off.y=float(-0.12);r=vec3(0,0.1,0);
#elif ID==HIMAL
 Sc=float(0.93);Off.y=float(-0.06);r=vec3(0,-0.12,0.02);
#elif ID==MAYUR
 Sc=float(0.82);Off.y=float(-0.14);r=vec3(0,0.1,0);
#elif ID==SHADOW
 Sc=float(0.88);Off.y=float(-0.12);r=vec3(0,0.14,-0.02);
#elif ID==PRINCE_RIBBIT
 Sc=float(0.86);Off.y=float(-0.12);r=vec3(-0.02,-0.1,0.02);
#elif ID==MAHARAJA
 Sc=float(0.86);Off.y=float(-0.14);r=vec3(0,0.12,0);
#elif ID==MOMO
 Off.y=-.06;r=vec3(.02,.08,-.03);
#endif
 r.xy+=uYaw;
 mat3 X=mat3(1,0,0, 0,cos(r.x),-sin(r.x), 0,sin(r.x),cos(r.x));
 mat3 Y=mat3(cos(r.y),0,sin(r.y), 0,1,0, -sin(r.y),0,cos(r.y));
 mat3 Z=mat3(cos(r.z),-sin(r.z),0, sin(r.z),cos(r.z),0, 0,0,1);
 Rm=X*Y*Z;}

float body(vec3 q,float w){return ell(q-vec3(0,-1.72,-.10),vec3(w,.86,.62));}
vec3 belly(vec3 q,vec3 a,vec3 b){return mix(a,b,1.-smoothstep(.40,.46,ellp(q.xy-vec2(0,-1.55),vec2(1.,1.25))));}

// ---- each person: skin, hair, clothes, brows, lips, eye colour, and which kit
// EY eyes: 0 round, 1 lashes, 2 half-closed, 3 half-closed with lashes, 9 hidden
// MO mouth: 0 smile, 1 open, 2 smirk, 3 lips. EA ears: 0 none, 1 round, 2 pointed.
// BA brow tilt, BT brow thickness.
#if ID==SUNNY // sunny
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.99,.40,.10),SH=vec3(.96,.66,.22),BC=vec3(.78,.30,.10),LP=vec3(.72,.22,.20),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 1
#define EA 1
#define BA float(-0.1)
#define BT float(0.03)
#elif ID==COCO // coco
const vec3 SK=vec3(.70,.45,.28),HR=vec3(.17,.10,.08),SH=vec3(.22,.68,.50),BC=vec3(.13,.08,.06),LP=vec3(.62,.16,.16),IR=vec3(.50,.27,.12);
#define EY 1
#define MO 1
#define EA 1
#define BA float(-0.12)
#define BT float(0.03)
#elif ID==REX // rex
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.46,.28,.16),SH=vec3(.25,.42,.86),BC=vec3(.40,.24,.14),LP=vec3(.72,.26,.22),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 0
#define EA 1
#define BA float(-0.06)
#define BT float(0.03)
#elif ID==NINA // nina
const vec3 SK=vec3(.70,.45,.28),HR=vec3(.14,.09,.08),SH=vec3(.52,.34,.82),BC=vec3(.12,.07,.06),LP=vec3(.66,.18,.22),IR=vec3(.50,.27,.12);
#define EY 1
#define MO 0
#define EA 1
#define BA float(-0.12)
#define BT float(0.028)
#elif ID==MILO // milo
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.84,.54,.24),SH=vec3(.20,.66,.60),BC=vec3(.66,.40,.18),LP=vec3(.72,.26,.22),IR=vec3(.20,.42,.30);
#define EY 0
#define MO 0
#define EA 1
#define BA float(-0.12)
#define BT float(0.03)
#elif ID==IVY // ivy
const vec3 SK=vec3(1.,.80,.64),HR=vec3(.55,.28,.14),SH=vec3(.46,.66,.36),BC=vec3(.42,.22,.12),LP=vec3(.74,.26,.24),IR=vec3(.22,.45,.20);
#define EY 0
#define MO 0
#define EA 1
#define BA float(-0.12)
#define BT float(0.028)
#elif ID==ACE // ace
const vec3 SK=vec3(1.,.80,.64),HR=vec3(.54,.34,.84),SH=vec3(.28,.30,.66),BC=vec3(.40,.24,.62),LP=vec3(.72,.26,.22),IR=vec3(.50,.27,.12);
#define EY 9
#define MO 2
#define EA 1
#define BA float(0.0)
#define BT float(0.03)
#elif ID==RUBY // ruby
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.38,.20,.13),SH=vec3(.90,.36,.44),BC=vec3(.30,.15,.10),LP=vec3(.84,.24,.32),IR=vec3(.50,.27,.12);
#define EY 1
#define MO 3
#define EA 0
#define BA float(-0.16)
#define BT float(0.028)
#elif ID==BRUNO // bruno
const vec3 SK=vec3(.93,.68,.46),HR=vec3(.24,.14,.10),SH=vec3(.72,.52,.28),BC=vec3(.18,.10,.07),LP=vec3(.66,.20,.18),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 1
#define EA 1
#define BA float(0.02)
#define BT float(0.046)
#elif ID==NOVA // nova
const vec3 SK=vec3(1.,.80,.64),HR=vec3(.72,.62,.95),SH=vec3(.42,.32,.76),BC=vec3(.48,.40,.68),LP=vec3(.72,.26,.26),IR=vec3(.45,.34,.80);
#define EY 0
#define MO 2
#define EA 1
#define BA float(0.1)
#define BT float(0.032)
#elif ID==ONYX // onyx
const vec3 SK=vec3(.80,.53,.30),HR=vec3(.14,.10,.09),SH=vec3(.17,.18,.22),BC=vec3(.16,.13,.10),LP=vec3(.52,.20,.18),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 0
#define EA 1
#define BA float(0.02)
#define BT float(0.04)
#elif ID==LAUREL // laurel
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.90,.66,.32),SH=vec3(.95,.92,.86),BC=vec3(.66,.46,.22),LP=vec3(.78,.26,.24),IR=vec3(.50,.27,.12);
#define EY 3
#define MO 0
#define EA 1
#define BA float(-0.14)
#define BT float(0.026)
#elif ID==SAGA // saga
const vec3 SK=vec3(.93,.68,.46),HR=vec3(.90,.64,.30),SH=vec3(.32,.38,.52),BC=vec3(.70,.46,.20),LP=vec3(.70,.22,.20),IR=vec3(.25,.45,.70);
#define EY 0
#define MO 1
#define EA 1
#define BA float(0.08)
#define BT float(0.04)
#elif ID==PHARO // pharo
const vec3 SK=vec3(.90,.63,.40),HR=vec3(.10,.07,.08),SH=vec3(.14,.24,.56),BC=vec3(.12,.08,.07),LP=vec3(.74,.26,.30),IR=vec3(.50,.27,.12);
#define EY 3
#define MO 3
#define EA 0
#define BA float(0.0)
#define BT float(0.034)
#elif ID==REGIS // regis
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.45,.27,.16),SH=vec3(.80,.14,.20),BC=vec3(.36,.20,.12),LP=vec3(.72,.24,.22),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 0
#define EA 1
#define BA float(-0.04)
#define BT float(0.034)
#elif ID==ASTRA // astra
const vec3 SK=vec3(1.,.84,.73),HR=vec3(.56,.42,.88),SH=vec3(.34,.26,.58),BC=vec3(.42,.30,.66),LP=vec3(.84,.28,.46),IR=vec3(.50,.34,.85);
#define EY 1
#define MO 3
#define EA 0
#define BA float(-0.14)
#define BT float(0.028)
#elif ID==SELENE // selene
const vec3 SK=vec3(.53,.33,.22),HR=vec3(.25,.17,.42),SH=vec3(.24,.34,.56),BC=vec3(.13,.08,.12),LP=vec3(.66,.22,.36),IR=vec3(.50,.27,.12);
#define EY 3
#define MO 3
#define EA 0
#define BA float(-0.14)
#define BT float(0.028)
#elif ID==SOLIS // solis
const vec3 SK=vec3(.90,.64,.41),HR=vec3(.26,.16,.10),SH=vec3(.92,.66,.20),BC=vec3(.20,.12,.08),LP=vec3(.70,.24,.18),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 0
#define EA 1
#define BA float(-0.08)
#define BT float(0.032)
#elif ID==RANA // rana
const vec3 SK=vec3(.88,.62,.40),HR=vec3(.12,.08,.07),SH=vec3(.84,.28,.20),BC=vec3(.12,.08,.07),LP=vec3(.66,.20,.18),IR=vec3(.50,.27,.12);
#define EY 2
#define MO 0
#define EA 1
#define BA float(0.04)
#define BT float(0.05)
#elif ID==MIRA // mira
const vec3 SK=vec3(.88,.61,.40),HR=vec3(.13,.08,.09),SH=vec3(.92,.26,.52),BC=vec3(.13,.08,.07),LP=vec3(.82,.20,.34),IR=vec3(.50,.27,.12);
#define EY 1
#define MO 3
#define EA 1
#define BA float(-0.12)
#define BT float(0.032)
#elif ID==SYLVA // sylva
const vec3 SK=vec3(.99,.87,.73),HR=vec3(.20,.66,.44),SH=vec3(.24,.54,.38),BC=vec3(.14,.42,.28),LP=vec3(.78,.28,.28),IR=vec3(.20,.65,.35);
#define EY 3
#define MO 0
#define EA 2
#define BA float(-0.14)
#define BT float(0.026)
#elif ID==VEGA // vega
const vec3 SK=vec3(.70,.45,.28),HR=vec3(.18,.28,.46),SH=vec3(.93,.95,.98),BC=vec3(.13,.08,.06),LP=vec3(.60,.18,.18),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 0
#define EA 1
#define BA float(-0.08)
#define BT float(0.03)
#elif ID==FROST // frost
const vec3 SK=vec3(1.,.88,.82),HR=vec3(.80,.92,1.),SH=vec3(.36,.60,.86),BC=vec3(.52,.70,.88),LP=vec3(.74,.36,.56),IR=vec3(.25,.60,.98);
#define EY 3
#define MO 3
#define EA 0
#define BA float(-0.12)
#define BT float(0.026)
#elif ID==DIYA // diya
const vec3 SK=vec3(.80,.53,.34),HR=vec3(.17,.10,.08),SH=vec3(.62,.20,.48),BC=vec3(.14,.08,.06),LP=vec3(.80,.20,.30),IR=vec3(.50,.27,.12);
#define EY 1
#define MO 3
#define EA 1
#define BA float(-0.12)
#define BT float(0.032)
#elif ID==EMBER // ember
const vec3 SK=vec3(.93,.68,.46),HR=vec3(.92,.24,.08),SH=vec3(.62,.20,.16),BC=vec3(.62,.18,.08),LP=vec3(.82,.18,.22),IR=vec3(.75,.20,.05);
#define EY 1
#define MO 3
#define EA 0
#define BA float(0.06)
#define BT float(0.032)
#elif ID==RANI // rani
const vec3 SK=vec3(.88,.61,.40),HR=vec3(.12,.08,.09),SH=vec3(.70,.12,.40),BC=vec3(.13,.08,.07),LP=vec3(.74,.12,.24),IR=vec3(.50,.27,.12);
#define EY 1
#define MO 3
#define EA 1
#define BA float(-0.1)
#define BT float(0.034)
#elif ID==ONYX_II // onyx-ii
const vec3 SK=vec3(.53,.33,.22),HR=vec3(.12,.09,.08),SH=vec3(.17,.18,.22),BC=vec3(.09,.06,.05),LP=vec3(.42,.14,.14),IR=vec3(.50,.27,.12);
#define EY 0
#define MO 2
#define EA 1
#define BA float(0.12)
#define BT float(0.04)
#endif
#define SLV(dd) {float _d=(dd); if(_d<d){d=_d;gC=vec3(.86,.89,.96);gR=.22;gM=1;gE=0.;}}
#define PRL(dd) P(dd,vec3(.98,.96,.95),.06)
#define TWO(dd,cond,cc,rr) {float _d=(dd); if(_d<d){d=_d;gE=0.;if(cond){gC=vec3(1.,.77,.28);gR=.25;gM=1;}else{gC=cc;gR=rr;gM=0;}}}
const vec3 GEMR=vec3(.90,.08,.18),GEMP=vec3(.48,.20,.85),GEMB=vec3(.14,.40,.92);
float strand(vec3 q){return .010*sin(atan(q.x,q.z+.35)*24.);}
// hair that follows the skull; line = hairline in front, back = where it stops behind the ears
float hcap(vec3 q,float line,float back,float k){float cp=length((q-vec3(0,.09,-.11))/vec3(1.065,1.04,1.045))-1.;return smax(cp,-(q.y-mix(line,back,smoothstep(.55,-.05,q.z))),k)*.9;}
// long hair: volume behind the neck and a lock on each side
float longh(vec3 q,vec3 qa,float z,float len){float b=ell(q-vec3(0,-.34,-.42),vec3(1.06,1.12,.58));float l=smin(rcone(qa,vec3(.70,.62,z-.02),vec3(.94,-.05,z+.04),.17,.21),rcone(qa,vec3(.94,-.05,z+.04),vec3(.93,-len,z+.16),.21,.19),.10);return smin(b,l,.16)-.012*sin(q.x*30.+3.*sin(q.y*2.));}
float band(vec3 q,float k,float w){float cp=length((q-vec3(0,.09,-.11))/vec3(1.105,1.08,1.085))-1.;return smax(abs(cp)-.022,abs(dot(q,vec3(0,.970,-.243))-k)-w,.03)*.85;}
// a point on that band, at angle a
vec3 onband(float a,float k){float y=k/.970+.243/.970*(cos(a)*.95-.11);float rr=sqrt(max(0.,1.-pow((y-.09)/1.08,2.)));return vec3(sin(a)*1.105*rr,y,cos(a)*1.085*rr-.11);}
float beardf(vec3 q){float x=abs(q.x);float bl=mix(-.20,.12,smoothstep(.40,.95,x));float b=smax(ell(q-vec3(0,-.24,.02),vec3(1.04,1.00,1.03)),q.y-bl,.09);b=smax(b,-(ellp(q.xy-vec2(0,-.50),vec2(.23,.115))-1.)*.13,.04);return (b-.012*sin(q.x*26.)*sin(q.y*9.+1.))*.9;}
float jhumka(vec3 e){float t=length(e-vec3(0,.10,0))-.085;float b=smax(ell(e-vec3(0,-.16,0),vec3(.15,.20,.15)),-(e.y+.16),.02);return min(t,b);}

#define CROWN(cc2,R0,N,H,GA,GB,GC,MET) {vec3 c2=cc2;float an=atan(c2.x,c2.z),r=length(c2.xz);float k=abs(fract(an/TAU*N+.5)-.5)*2.;float rr=R0+.12*c2.y;float tp=H-(H-.06)*pow(k,.80);MET(smax(smax(abs(r-rr)-.035,c2.y-tp,.04),-(c2.y+.18),.03)*.6);MET(length(vec2(r-R0+.01,c2.y+.17))-.058);MET(length(vec2(r-R0-.015,c2.y-.05))-.035); \
 float ia=floor(an/TAU*N+.5);float af=an-ia*TAU/N;vec3 g=vec3(r*sin(af),c2.y,r*cos(af));MET(length(g-vec3(0,H+.0,R0+.055))-.050);PRL(length(g-vec3(0,H+.075,R0+.060))-.082);P(ell(g-vec3(0,-.06,R0+.03),vec3(.090,.078,.06)),mod(ia+12.,2.)<.5?GA:GB,.05); \
 float ag=an-(floor(an/TAU*N)+.5)*TAU/N;vec3 g2=vec3(r*sin(ag),c2.y,r*cos(ag));PRL(length(g2-vec3(0,-.06,R0+.03))-.050);P(ell(g-vec3(0,.20,R0+.055),vec3(.060,.095,.04)),GC,.05);}
// a brilliant-cut stone facing +z
float dia(vec3 p,float s){p/=s;float a=atan(p.y,p.x);float r=length(p.xy);float k=TAU/8.;float a1=mod(a+k*.5,k)-k*.5,a2=mod(a,k)-k*.5;float x=r*cos(a1),y=r*cos(a2);
 float d=max(p.z-.42,x*.62+p.z*.785-.76);d=max(d,y*.80+p.z*.60-.90);d=max(d,max(x-1.,x*.70-p.z*.71-.62));return d*s*.9;}
vec3 diac(vec3 p,float s){p/=s;float a=atan(p.y,p.x);float f=floor(a/TAU*16.);float v=.62+.38*fract(sin(f*12.99+floor(length(p.xy)*3.1)*4.7)*43.7);vec3 c=mix(vec3(.72,.88,1.),vec3(1.,.97,1.),fract(sin(f*7.3+1.7)*91.3));return length(p.xy)<.42&&p.z>.35?vec3(.97,1.,1.):c*v;}
#define DIA(pp,ss) {vec3 _p=(pp);float _d=dia(_p,ss);if(_d<d){d=_d;gC=diac(_p,ss);gR=.02;gM=1;gE=0.;}}
#define NECK(GA,GB) {vec3 e=q-vec3(0,-1.00,.02);e.y+=.22*e.z;float a=atan(e.x,e.z),r=length(e.xz);GLD(length(vec2(r-.42,e.y))-.050);GLD(length(vec2(r-.62,e.y+.16))-.040);float n=18.,id=floor(a/TAU*n+.5),a2=a-id*TAU/n;vec3 g=vec3(r*sin(a2),e.y,r*cos(a2));GLD(ell(g-vec3(0,-.25,.66),vec3(.090,.110,.045)));P(ell(g-vec3(0,-.25,.69),vec3(.058,.075,.045)),mod(abs(id),2.)<.5?GA:GB,.05);PRL(length(g-vec3(0,-.09,.55))-.050);PRL(length(g-vec3(0,-.39,.68))-.036);}
// velvet robe, spotted fur collar, gold chain with a stone
#define KING(vel,st) {P(ell(q-vec3(0,-1.78,-.10),vec3(1.16,.98,.74)),vel,.6);vec3 e=q-vec3(0,-1.00,.02);e.y+=.26*e.z;float an=atan(e.x,e.z),r=length(e.xz);float tb=length(vec2(r-.60,e.y));vec2 g=vec2(an*4.6,atan(e.y,r-.60)*1.55);g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g)-.5;P((tb-.185-.010*sin(an*50.)*sin(atan(e.y,r-.60)*9.))*.85,mix(WHT,vec3(.10,.09,.11),1.-smoothstep(.13,.19,length(f*vec2(1.25,.80)))),.6); \
 float cx=abs(q.x);for(int i=0;i<5;i++){float t=float(i)/4.;GLD(length(vec3(cx,q.yz)-vec3(.16+.44*t,-1.40+.20*t*t,.80-.20*t))-.062);}GLD(ell(q-vec3(0,-1.44,.80),vec3(.215,.215,.07)));st}

float map(vec3 p,out int mm){
 mm=0;p-=Off;p=Rm*p;p/=Sc;vec3 q=p;float d=1e5;vec3 HS=vec3(1.);
#if ID==RIBBIT // ================= frog
 HS=vec3(1.18,.86,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 gr=vec3(.42,.80,.30),lt=vec3(.86,.96,.58);
 vec3 c=mix(gr,lt,1.-smoothstep(-.42,-.16,h.y-.16*h.x*h.x));
 c=mix(c,vec3(.33,.70,.24),.7*(1.-smoothstep(.09,.12,min(length(q.xy-vec2(-.18,.62)),length(q.xy-vec2(.10,.70))*1.3))));
 c=blush(c,h,.70,-.14,vec3(1.,.50,.45),.85);
 float mo=smile(q.xy-vec2(0,-.40),.98,.66);c=mix(c,vec3(.16,.34,.13),ln(mo,.026)*step(0.,q.z));
 c=mix(c,vec3(.16,.40,.14),ln(length(vec2(abs(q.x)-.085,q.y-.10))-.022,.004)*step(0.,q.z));
 float hd=(length(h)-1.)*.86;hd=smin(hd,length(qa-vec3(.56,.76,.30))-.36,.22);
 P(hd,c,.22);
 P(body(q,.80),belly(q,gr,lt),.25);
 vec3 e=vec3(q.x-sign(q.x)*.57,q.y-.82,q.z-.46);float ey=length(e)-.262;if(ey<d){d=ey;vec2 u=(e.xy-vec2(-sign(q.x)*.02,-.01))/.262;float r=length(u);
  if(r<.80&&e.z>0.){paintEye(u/.80,vec3(.25,.16,.05));}else{gC=WHT;gR=.08;gM=0;gE=0.;}}
 // a water lily behind one eye
 vec3 f=q-vec3(.98,.98,.10);f.xy=rot(-.5)*f.xy;for(int i=0;i<6;i++){float a=TAU*float(i)/6.;vec3 g=f;g.xy=rot(a)*g.xy;P(ell(g-vec3(0,.17,.05),vec3(.085,.17,.05)),mix(vec3(1.,.42,.62),vec3(1.,.80,.88),sat(length(f.xy)*3.2)),.3);}
 P(length(f-vec3(0,0,.09))-.085,vec3(1.,.82,.25),.3);
 }
#elif ID==BAO // ================= panda
 HS=vec3(1.12,.95,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 bk=vec3(.13,.13,.17);vec3 c=WHT;
 vec2 u=ha.xy-vec2(.385,.045);u=rot(-.55)*u;c=mix(c,bk,(1.-smoothstep(.96,1.02,ellp(u,vec2(.225,.30))))*step(0.,h.z));
 c=blush(c,h,.66,-.32,PNK,.75);
 float mz=ell(q-vec3(0,-.34,.80),vec3(.36,.26,.28));float mo=wm(q.xy-vec2(0,-.40),.085);c=mix(c,INKC,ln(mo,.020)*step(.8,q.z));
 P(smin((length(h)-1.)*.95,mz,.16),c,.26);
 P((length((qa-vec3(.80,.74,-.08))*vec3(1,1,1.5))-.33)/1.5,mix(bk,vec3(.30,.27,.33),1.-smoothstep(.15,.20,length(qa.xy-vec2(.80,.72)))),.3);
 P(ell(q-vec3(0,-.25,1.065),vec3(.105,.072,.06)),bk,.08);
 eyes(h,.365,.075,vec2(.125,.150),BRN,d);
 P(body(q,.86),bk,.3);
 // bamboo sprig
 vec3 b=q-vec3(.55,-.92,.62);b.xy=rot(-.55)*b.xy;P(cap(b,vec3(0,-.5,0),vec3(0,.42,0),.062),vec3(.46,.74,.28),.2);P(length(vec2(length(b.xz)-.062,b.y-.02))-.018,vec3(.34,.60,.20),.2);
 vec3 l1=b-vec3(.15,.46,0);l1.xy=rot(.9)*l1.xy;P(ell(l1,vec3(.065,.21,.022)),vec3(.36,.70,.24),.25);l1=b-vec3(-.13,.52,0);l1.xy=rot(-.6)*l1.xy;P(ell(l1,vec3(.065,.21,.022)),vec3(.44,.78,.30),.25);
 }
#elif ID==SHERU // ================= tiger
 HS=vec3(1.12,.95,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 og=vec3(1.,.60,.16),st=vec3(.24,.12,.08);vec3 c=og;
 c=mix(c,WHT,(1.-smoothstep(.95,1.05,ellp(ha.xy-vec2(.40,.36),vec2(.17,.13))))*step(0.,h.z));
 c=mix(c,WHT,(1.-smoothstep(.95,1.03,ellp(ha.xy-vec2(.30,-.52),vec2(.56,.40)))));
 float s=eb(h.xy,vec2(0,.76),PI*.5,.17,0.)-.030;s=min(s,eb(ha.xy,vec2(.19,.80),1.25,.13,0.)-.026);
 s=min(s,eb(ha.xy,vec2(.92,.10),.12,.15,.4)-.040);s=min(s,eb(ha.xy,vec2(.90,-.16),-.16,.15,.4)-.040);s=min(s,eb(ha.xy,vec2(.86,.36),.34,.13,.4)-.034);
 c=mix(c,st,1.-smoothstep(-.008,.012,s));
 c=blush(c,h,.62,-.24,PNK,.65);
 float mz=length(qa-vec3(.15,-.36,.86))-.225;float mo=wm(q.xy-vec2(0,-.385),.095);c=mix(c,INKC,ln(mo,.021)*step(.8,q.z));
 P(smin((length(h)-1.)*.95,mz,.14),c,.24);
 P((length((qa-vec3(.80,.74,-.06))*vec3(1,1,1.5))-.33)/1.5,mix(mix(og,st,smoothstep(.78,.98,q.y)),WHT,1.-smoothstep(.16,.20,length(qa.xy-vec2(.79,.70)))),.3);
 P(ell(q-vec3(0,-.23,1.09),vec3(.115,.080,.06)),vec3(.98,.48,.50),.10);
 eyes(h,.36,.075,vec2(.135,.165),vec3(.62,.36,.08),d);
 P(body(q,.86),belly(q,og,WHT),.3);}
#elif ID==GAJU // ================= elephant
 HS=vec3(1.05,.98,.96);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 gy=vec3(.56,.70,.90),pk=vec3(1.,.70,.76);vec3 c=mix(gy,vec3(.68,.80,.96),smoothstep(-.3,.9,q.y));c=blush(c,h,.62,-.22,PNK,.6);
 float t1=rcone(q,vec3(0,-.10,.82),vec3(0,-.50,1.16),.30,.21);t1=smin(t1,rcone(q,vec3(0,-.50,1.16),vec3(.04,-.86,1.24),.21,.165),.05);t1=smin(t1,rcone(q,vec3(.04,-.86,1.24),vec3(.30,-1.00,1.30),.165,.15),.05);t1=smin(t1,rcone(q,vec3(.30,-1.00,1.30),vec3(.50,-.82,1.34),.15,.145),.05);
 float rg=.010*sin(q.y*38.)*smoothstep(-.35,-.55,q.y)*step(-.92,q.y);
 {float mo=smile(vec2(abs(q.x)-.30,q.y+.52),.75,.17);c=mix(c,vec3(.32,.40,.62),ln(mo,.020)*step(.3,q.z));}float hd=smin((length(h)-1.)*.95,t1+rg,.16);c=mix(c,vec3(.95,.62,.68),1.-smoothstep(.07,.10,length(q-vec3(.56,-.72,1.38))));P(hd,c,.28);
 vec3 er=qa-vec3(1.20,.12,-.20);er.xz=rot(-.35)*er.xz;float ea=ell(er,vec3(.62,.72,.13));P(ea,mix(gy,pk,(1.-smoothstep(.70,.78,ellp(er.xy-vec2(.02,-.02),vec2(.60,.70))))*step(0.,er.z)),.3);
 eyes(h,.42,.10,vec2(.130,.160),vec3(.24,.22,.40),d);
 {float b=eb(ha.xy,vec2(.42,.42),-.12,.09,2.);if(d<.02&&b<.03&&h.z>0.&&gM==0)gC=mix(gC,vec3(.30,.40,.60),ln(b,.022));}
 vec3 tf=q-vec3(0,1.0,.05);P(smin(cap(tf,vec3(0,-.05,0),vec3(-.10,.18,.02),.045),cap(tf,vec3(.04,-.05,0),vec3(.12,.16,.02),.04),.04),vec3(.36,.46,.66),.3);
 P(body(q,.90),gy,.3);}
#elif ID==PIP // ================= penguin
 HS=vec3(1.08,.98,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 nv=vec3(.17,.24,.42);vec3 c=nv;float f=smin(length(ha.xy-vec2(.33,.06))-.40,ellp(h.xy-vec2(0,-.36),vec2(.70,.50))*.5-.5,.12);c=mix(c,WHT,(1.-smoothstep(-.01,.015,f))*step(0.,h.z));
 c=blush(c,h,.52,-.26,PNK,.8);P((length(h)-1.)*.96,c,.22);
 {vec3 b=q-vec3(0,-.17,1.02);float u=ell(b-vec3(0,.02,0),vec3(.20,.085,.22));P(u,vec3(1.,.66,.14),.15);P(ell(b-vec3(0,-.06,-.03),vec3(.15,.07,.17)),vec3(.95,.48,.10),.2);}
 eyes(h,.345,.085,vec2(.125,.155),vec3(.30,.22,.20),d);
 vec3 tf=q-vec3(0,.97,0);P(smin(cap(tf,vec3(0,-.05,0),vec3(-.12,.18,0),.05),cap(tf,vec3(0,-.05,0),vec3(.10,.20,0),.05),.05),nv,.25);
 P(body(q,.88),belly(q,nv,WHT),.3);
 // scarf
 vec3 s=q-vec3(0,-.98,0);float sc=length(vec2(length(s.xz*vec2(1.,1.18))-.70,s.y))-.185;vec3 rd=vec3(.93,.22,.24);float an=atan(s.x,s.z);rd=mix(rd,WHT,step(.62,fract(an*2.2+.1))*.95);P(sc*.9,rd,.5);
 vec3 tl=q-vec3(.42,-1.28,.64);tl.xy=rot(.16)*tl.xy;P(rbox(tl,vec3(.155,.30,.075),.07),mix(vec3(.93,.22,.24),WHT,step(.62,fract(tl.y*3.4))),.5);}
#elif ID==RUSTY // ================= fox
 HS=vec3(1.14,.92,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 og=vec3(.98,.46,.14),dk=vec3(.24,.13,.12);vec3 c=og;float w=h.y+.10-.62*pow(ha.x,1.35)+.30*(1.-sat(ha.x*2.6))*0.;
 c=mix(c,WHT,1.-smoothstep(-.02,.02,h.y+.16-.50*ha.x*ha.x*1.3));
 float brg=ellp(q.xy-vec2(0,.02),vec2(.17,.42));c=mix(c,og,(1.-smoothstep(.92,1.04,brg))*step(-.22,q.y));
 c=blush(c,h,.62,-.20,PNK,.55);
 float mz=rcone(q,vec3(0,-.30,.70),vec3(0,-.30,1.13),.36,.15);float mo=wm(q.xy-vec2(0,-.395),.075);c=mix(c,INKC,ln(mo,.018)*step(.9,q.z));
 P(smin((length(h)-1.)*.92,mz,.16),c,.26);
 vec3 er=qa-vec3(.66,.52,-.05);float e1=rcone(er,vec3(0),vec3(.20,.78,0),.36,.055)*.98;e1=smax(e1,-(er.z+.20),.08);P(smax(e1,er.z-.17,.10),mix(mix(og,dk,smoothstep(.42,.52,er.y)),vec3(1.,.86,.76),(1.-smoothstep(.0,.03,rcone(er,vec3(.02,.04,0),vec3(.15,.52,0),.20,.02)))*step(.05,er.z)),.3);
 P(ell(q-vec3(0,-.235,1.27),vec3(.10,.078,.07)),dk,.07);
 eyes(h,.37,.10,vec2(.125,.158),vec3(.55,.30,.06),d);
 P(body(q,.82),belly(q,og,WHT),.3);}
#elif ID==MOCHI // ================= bunny
 HS=vec3(1.12,.96,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 w=vec3(1.,.965,.95),pk=vec3(1.,.66,.72);vec3 c=blush(w,h,.62,-.24,PNK,.85);
 float mz=length(qa-vec3(.13,-.34,.86))-.20;float mo=wm(q.xy-vec2(0,-.345),.085);c=mix(c,vec3(.62,.30,.32),ln(mo,.019)*step(.8,q.z));
 P(smin((length(h)-1.)*.96,mz,.14),c,.3);
 for(int i=0;i<2;i++){float s=i==0?-1.:1.;vec3 e=q-vec3(s*.40,.80,-.05);e.xy=rot(s*.16)*e.xy;if(i==1){float k=smoothstep(.55,1.2,e.y);e.x-=.55*k*k;e.y+=.12*k;}
 float el=ell(e-vec3(0,.62,0),vec3(.245,.74,.15));P(el*.8,mix(w,pk,(1.-smoothstep(.84,.96,ellp(e.xy-vec2(0,.60),vec2(.155,.60))))*step(0.,e.z)),.3);}
 P(rbox(q-vec3(0,-.485,.99),vec3(.082,.085,.035),.03),WHT,.1);{float g=abs(q.x);if(d<.004&&q.y<-.42&&q.y>-.58&&q.z>.98&&g<.09)gC=mix(gC,vec3(.72,.66,.66),ln(g,.008));}
 P(ell(q-vec3(0,-.235,1.06),vec3(.085,.062,.055)),vec3(1.,.48,.56),.10);
 eyes(h,.37,.06,vec2(.140,.180),vec3(.55,.25,.35),d);
 P(body(q,.82),w,.3);
 vec3 b=q-vec3(0,-.98,.66);vec3 ba=vec3(abs(b.x),b.yz);ba.xy-=vec2(.20,0.);ba.xy=rot(.12)*ba.xy;P(ell(ba,vec3(.20,.14,.08)),vec3(.45,.62,.98),.3);P(length(b)-.085,vec3(.35,.52,.94),.25);}
#elif ID==CHIKU // ================= monkey
 HS=vec3(1.06,.98,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 br=vec3(.55,.32,.18),tn=vec3(1.,.82,.62);vec3 c=br;float f=smin(length(ha.xy-vec2(.29,.12))-.37,(ellp(h.xy-vec2(0,-.36),vec2(.66,.46))-1.)*.46,.10);c=mix(c,tn,(1.-smoothstep(-.012,.012,f))*step(0.,h.z));
 c=blush(c,h,.52,-.22,PNK,.75);
 float mz=ell(q-vec3(0,-.38,.78),vec3(.50,.32,.30));float mo=smile(q.xy-vec2(0,-.55),1.05,.27);c=mix(c,vec3(.50,.18,.14),ln(mo,.024)*step(.6,q.z));
 c=mix(c,vec3(.42,.20,.12),ln(ellp(vec2(abs(q.x)-.065,q.y+.21),vec2(.032,.024))-1.,.05)*step(.8,q.z));
 P(smin((length(h)-1.)*.97,mz,.14),c,.28);
 P((length((qa-vec3(1.12,.02,-.08))*vec3(1,1,1.6))-.35)/1.6,mix(br,tn,(1.-smoothstep(.20,.235,length(qa.xy-vec2(1.13,.02))))*step(-.1,q.z)),.3);
 eyes(h,.30,.13,vec2(.125,.158),BRN,d);
 vec3 tf=q-vec3(0,.96,.12);float t2=1e5;for(int i=0;i<3;i++){float s=float(i)-1.;t2=smin(t2,rcone(tf,vec3(s*.05,-.08,0),vec3(s*.17+.04,.22-.05*abs(s),.02),.09,.035),.03);}P(t2,br,.3);
 P(body(q,.84),belly(q,br,tn),.3);}
#elif ID==HOOT // ================= owl
 HS=vec3(1.12,.96,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 pr=vec3(.52,.40,.74),lt=vec3(.80,.70,.94);vec3 c=mix(pr,lt,(1.-smoothstep(.94,1.04,ellp(h.xy-vec2(0,-.62),vec2(.62,.42))))*step(0.,h.z));c=blush(c,h,.66,-.36,PNK,.8);
 P((length(h)-1.)*.96,c,.32);
 {vec3 e=qa-vec3(.76,.62,.02);P(rcone(e,vec3(-.14,-.10,0),vec3(.12,.36,-.02),.28,.075),mix(pr,vec3(.38,.27,.60),smoothstep(.1,.4,e.y)),.32);}
 {vec3 l=at(ha,.375,.09);float dk=ell(l+vec3(0,0,.03),vec3(.375,.385,.13));float ri=length(l.xy);P(dk,mix(CRM,vec3(1.,.84,.60),smoothstep(.22,.40,ri+.012*sin(atan(l.y,l.x)*18.))),.4);}
 for(int i=0;i<2;i++){float s=i==0?-1.:1.;vec3 l=at(h,s*.36,.09);float e=ell(l+vec3(0,0,-.02),vec3(.225,.235,.15));if(e<d){d=e;vec2 u=l.xy/.23;float r=length(u);if(r<.74)paintEye(u/.74,vec3(.30,.18,.10));else{gC=vec3(1.,.70,.12);gR=.08;gM=0;gE=0.;}}}
 P(rcone(q,vec3(0,-.13,1.02),vec3(0,-.29,1.09),.105,.035),vec3(1.,.62,.14),.15);
 {vec3 bc=lt;vec2 u=q.xy*vec2(5.2,5.2);u.x+=.5*mod(floor(u.y),2.);vec2 g=fract(u)-vec2(.5,1.);float sc=length(g*vec2(1.,.9));bc=mix(bc,vec3(.62,.50,.82),ln(abs(sc-.46),.07));P(body(q,.88),mix(pr,bc,1.-smoothstep(.60,.64,ellp(q.xy-vec2(0,-1.6),vec2(1.,1.35)))),.35);}}
#elif ID==LOTL // ================= axolotl
 HS=vec3(1.08,.86,.98);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 pk=vec3(1.,.72,.80),mg=vec3(.93,.30,.52);vec3 c=mix(vec3(1.,.84,.88),pk,smoothstep(-.6,.3,h.y));c=blush(c,h,.60,-.22,vec3(1.,.42,.52),.8);
 float mo=smile(q.xy-vec2(0,-.24),.85,.42);c=mix(c,vec3(.62,.20,.32),ln(mo,.024)*step(0.,q.z));
 c=mix(c,vec3(1.,.55,.68),.8*(1.-smoothstep(.03,.045,min(length(ha.xy-vec2(.22,.62)),min(length(ha.xy-vec2(.36,.52))+.012,length(ha.xy-vec2(.12,.50))+.015)))));
 P((length(h)-1.)*.86,c,.20);
 for(int i=0;i<3;i++){float a=i==0?1.02:i==1?.16:-.66;vec3 g=qa-(i==0?vec3(.60,.68,.02):i==1?vec3(.98,.20,.02):vec3(.90,-.30,.02));g.xy=rot(-a)*g.xy;float L=i==1?.66:.62;float st=rcone(g,vec3(-.1,0,0),vec3(L,.0,0),.125,.075);
  float k=clamp(g.x,.12,L);float sg=(floor(k/.17)+.5)*.17;float w2=.21*(1.-.45*sg/L);float fr=rcone(vec3(g.x,abs(g.y),g.z),vec3(sg-.06,0,0),vec3(sg+.05,w2,0),.075,.060);P(smin(st,fr,.04)*.9,mix(mg,vec3(1.,.50,.66),sat(abs(g.y)*4.)),.28);}
 eyes(h,.52,.10,vec2(.105,.150),vec3(.35,.12,.25),d);
 P(body(q,.76),belly(q,pk,vec3(1.,.90,.92)),.25);}
#elif ID==PIXIE // ================= unicorn
 HS=vec3(.98,1.0,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 w=vec3(1.,.975,.985);vec3 c=blush(w,h,.60,-.18,PNK,.75);
 float mz=ell(q-vec3(0,-.46,.66),vec3(.50,.40,.46));c=mix(c,vec3(1.,.80,.86),smoothstep(-.20,-.34,q.y)*step(.2,q.z));
 c=mix(c,vec3(.75,.36,.48),ln(ellp(vec2(abs(q.x)-.17,q.y+.40),vec2(.040,.030))-1.,.05)*step(.6,q.z));float mo=smile(q.xy-vec2(0,-.66),.9,.22);c=mix(c,vec3(.70,.28,.42),ln(mo,.021)*step(.6,q.z));
 P(smin((length(h)-1.)*.98,mz,.22),c,.24);
 {vec3 e=qa-vec3(.62,.72,-.10);P(rcone(e,vec3(0,0,0),vec3(.14,.44,0),.20,.04),mix(w,vec3(1.,.72,.80),(1.-smoothstep(.06,.10,abs(e.x-.05)))*step(.08,e.z)*step(e.y,.34)),.3);}
 {vec3 e=q-vec3(0,.84,.42);e.yz=rot(-.32)*e.yz;float y=sat(e.y/.84);float r=.205*(1.-y)+.025;float tw=.016*sin(atan(e.x,e.z)+e.y*30.);GLD(smax((length(e.xz)-r-tw*(1.-y*.5))*.75,max(-e.y,e.y-.84),.03));}
 {vec3 c1=vec3(1.,.50,.70),c2=vec3(.66,.50,.98),c3=vec3(.42,.82,.94);
 float a=atan(q.y,q.x);if(a<-1.4)a+=6.2832;float t=sat((a-1.05)/2.95);float aa=1.05+2.95*t;float R=.97+.16*t*t;
 vec3 c0=vec3(R*cos(aa),R*sin(aa),.42-.34*t);vec3 e=q-c0;vec3 rd=vec3(cos(aa),sin(aa),0);float ph=atan(e.z,dot(e,rd));
 float w=ph*3.+aa*5.2;float th=mix(.19,.33,smoothstep(0.,.45,t))*mix(1.,.30,smoothstep(.72,1.,t));
 float dm=(length(e)-th-.045*cos(w)*(th/.33))*.62;float k=mod(floor((w+3.14159)/6.28318),3.);
 P(dm,k<.5?c1:k<1.5?c2:c3,.26);
 P(rcone(q,vec3(.02,.92,.52),vec3(-.46,.52,.80),.20,.05)*.95,c1,.26);P(rcone(q,vec3(.12,.94,.48),vec3(.42,.62,.76),.17,.045)*.95,c2,.26);}
 eyes(h,.40,.09,vec2(.130,.170),vec3(.42,.28,.75),d);
 {vec3 l=at(ha,.40,.09);float a=closed(ha,.40,.20,-.05,.95,.155,.020,1.);P(a,vec3(.28,.14,.28),.2);a=cap(l,vec3(.115,.105,.03),vec3(.20,.16,.02),.019);P(a,vec3(.28,.14,.28),.2);}
 P(body(q,.80),w,.3);}
#elif ID==YAKKU // ================= yak
 HS=vec3(1.06,.98,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 br=vec3(.36,.22,.16),hr=vec3(.26,.15,.11),mzc=vec3(.95,.82,.70);vec3 c=blush(br,h,.60,-.10,vec3(.85,.36,.30),.45);
 float mz=ell(q-vec3(0,-.44,.70),vec3(.56,.38,.42));float inm=1.-smoothstep(-.02,.03,ell(q-vec3(0,-.44,.70),vec3(.60,.41,.46)));c=mix(c,mzc,inm);
 c=mix(c,vec3(.45,.24,.20),ln(ellp(rot(.35)*vec2(abs(q.x)-.20,q.y+.32),vec2(.065,.042))-1.,.05)*step(.7,q.z));float mo=smile(q.xy-vec2(0,-.64),1.0,.26);c=mix(c,vec3(.45,.20,.16),ln(mo,.022)*step(.6,q.z));
 P(smin((length(h)-1.)*.97,mz,.12),c,.32);
 {vec3 e=qa;float hn=rcone(e,vec3(.52,.74,-.05),vec3(.90,.90,-.02),.20,.165);hn=smin(hn,rcone(e,vec3(.90,.90,-.02),vec3(1.06,1.18,.04),.165,.10),.05);hn=smin(hn,rcone(e,vec3(1.06,1.18,.04),vec3(.94,1.46,.08),.10,.03),.05);P(hn,mix(vec3(.98,.92,.80),vec3(.40,.32,.30),smoothstep(1.18,1.42,q.y)),.18);}
 {vec3 e=qa-vec3(1.12,.26,-.08);e.xy=rot(.45)*e.xy;P(ell(e,vec3(.34,.16,.12)),mix(br,vec3(.86,.56,.50),(1.-smoothstep(.55,.75,ellp(e.xy,vec2(.28,.12))))*step(0.,e.z)),.35);}
 // shaggy fringe: locks falling from the crown
 {float f=1e5;for(int i=0;i<7;i++){float s=float(i)-3.;float x=s*.20;float len=.50-.045*abs(s)+(mod(float(i),2.)>.5?.08:0.);vec3 a=vec3(x*.55,1.00,.22),b=vec3(x*1.18,.88,.60),e2=vec3(x*1.42,.92-len,.98-.10*abs(s)*.55);float k=smin(cap(q,a,b,.155),rcone(q,b,e2,.150,.030),.05);f=smin(f,k,.035);}f=smin(f,ell(q-vec3(0,.86,.05),vec3(.62,.28,.60)),.08);P(f*.92,mix(hr,vec3(.42,.26,.18),smoothstep(.2,1.1,q.y)*.6+.15*sin(q.x*30.)),.34);}
 eyes(h,.42,.05,vec2(.120,.150),vec3(.45,.24,.12),d);
 P(body(q,.92),hr,.4);
 // red wool collar with a brass bell
 {vec3 s=q-vec3(0,-1.02,0);P((length(vec2(length(s.xz)-.72,s.y))-.13)*.9,mix(vec3(.86,.18,.20),vec3(1.,.76,.22),step(.5,fract(atan(s.x,s.z)*3.2))),.5);GLD(length((q-vec3(0,-1.20,.86))*vec3(1.,.92,1.))-.17);}}
#elif ID==LEO||ID==ZARA // ================= people: Leo, Zara
 HS=vec3(.98,.98,.96);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {
#if ID==LEO
 vec3 sk=vec3(1.,.80,.64),hr=vec3(.45,.26,.15),sh=vec3(.90,.62,.18),bc=vec3(.40,.22,.13),lp=vec3(.72,.26,.22);
#else
 vec3 sk=vec3(.88,.62,.42),hr=vec3(.15,.10,.12),sh=vec3(.76,.28,.46),bc=vec3(.20,.12,.10),lp=vec3(.80,.24,.32);
#endif
 vec3 c=blush(sk,h,.56,-.24,vec3(1.,.44,.40),.70);
 float mo=smile(q.xy-vec2(0,-.50),1.05,.20);c=mix(c,lp,ln(mo,.026)*step(0.,q.z));
 c=mix(c,bc,ln(eb(ha.xy,vec2(.35,.40),-.10,.10,1.6),.030)*step(0.,h.z));
 float hd=(length(h)-1.)*.96;hd=smin(hd,ell(vec3(sqrt(q.x*q.x+.03),q.yz)-vec3(.34,-.36,.42),vec3(.40,.38,.42)),.25);hd=smin(hd,length(qa-vec3(.98,-.08,-.02))-.17,.05);hd=smin(hd,length(q-vec3(0,-.16,.97))-.065,.07);P(hd,c,.26);
 eyes(h,.35,.06,vec2(.125,.165),BRN,d);
#if ID==LEO
 // hair: a cap, swept to one side
 {float cp=length((q-vec3(0,.10,-.10))/vec3(1.06,1.02,1.04))-1.;vec2 u=q.xy;float line=.46+.20*q.x-.55*q.x*q.x*.6;float cut=smax(cp,-(q.y-mix(line,-.35,smoothstep(.55,-.05,q.z))),.07);cut=smin(cut,ell(q-vec3(-.34,.62,.74),vec3(.46,.20,.24)),.10);P(cut*.9,hr,.30);}
 // crown: plain gold, no stones, so the ones players pay for stand out
 {vec3 c2=q-vec3(.05,1.04,.02);c2.xy=rot(.08)*c2.xy;float an=atan(c2.x,c2.z),r=length(c2.xz);float k=abs(fract(an/TAU*5.+.5)-.5)*2.;float rr=.60+.09*c2.y;float tp=.36-.34*pow(k,.95);TWO(smax(smax(abs(r-rr)-.050,c2.y-tp,.07),-(c2.y+.16),.05)*.6,false,vec3(.99,.76,.22),.34);}
#else
 {float cp=length((q-vec3(0,.08,-.12))/vec3(1.07,1.05,1.05))-1.;float line=.62-.62*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));float cut=smax(cp,-(q.y-mix(line,-.30,smoothstep(.55,.0,q.z))),.05);P(cut*.9,mix(hr,vec3(.34,.22,.26),.5*exp(-pow((q.y-.80)/.12,2.))),.20);}
 P(length(q-vec3(0,1.30,-.10))-.40-.012*sin(q.y*26.+q.x*14.),mix(hr,vec3(.34,.22,.26),.4*exp(-pow((q.y-1.42)/.09,2.))),.20);GLD(length(vec2(length((q-vec3(0,1.00,-.09)).xz)-.27,q.y-1.00))-.055);
 {vec3 e=qa-vec3(1.07,-.44,.04);e.xz=rot(.5)*e.xz;GLD(length(vec2(length(e.xy)-.175,e.z))-.034);}
 {float a=closed(ha,.35,.185,-.05,.95,.150,.022,1.);P(a,vec3(.12,.07,.08),.2);vec3 l=at(ha,.35,.06);P(cap(l,vec3(.115,.115,.03),vec3(.20,.17,.02),.020),vec3(.12,.07,.08),.2);}
#endif
 P(cap(q,vec3(0,-.9,-.05),vec3(0,-1.2,-.05),.30),sk*.94,.3);P(smax(body(q,.90),-(length(q-vec3(0,-.92,.10))-.42),.05),sh,.45);}
#elif ID==KITO // ================= kito the cat
 HS=vec3(1.12,.94,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 og=vec3(1.,.66,.30),st=vec3(.88,.42,.12);vec3 c=og;c=mix(c,WHT,1.-smoothstep(.95,1.04,ellp(h.xy-vec2(0,-.52),vec2(.58,.40))));
 float s=eb(h.xy,vec2(0,.76),PI*.5,.16,0.)-.034;s=min(s,eb(ha.xy,vec2(.20,.76),1.35,.12,0.)-.030);s=min(s,eb(ha.xy,vec2(.92,.04),.06,.14,.3)-.032);s=min(s,eb(ha.xy,vec2(.90,-.18),-.12,.13,.3)-.032);c=mix(c,st,1.-smoothstep(-.008,.012,s));
 c=blush(c,h,.62,-.22,PNK,.65);float mz=length(qa-vec3(.13,-.33,.88))-.185;float mo=wm(q.xy-vec2(0,-.335),.085);c=mix(c,INKC,ln(mo,.019)*step(.8,q.z));P(smin((length(h)-1.)*.94,mz,.12),c,.25);
 {vec3 er=qa-vec3(.66,.56,-.03);float e1=rcone(er,vec3(0),vec3(.16,.60,0),.34,.07);e1=smax(e1,abs(er.z)-.17,.10);P(e1,mix(og,vec3(1.,.70,.70),(1.-smoothstep(0.,.03,rcone(er,vec3(.02,.05,0),vec3(.12,.40,0),.18,.03)))*step(.05,er.z)),.3);}
 for(int i=0;i<2;i++){float s2=float(i);P(cap(qa,vec3(.42,-.30-.10*s2,.93),vec3(.98,-.24-.22*s2,.80),.013),vec3(1.,.97,.93),.3);}
 P(ell(q-vec3(0,-.215,1.055),vec3(.080,.058,.05)),vec3(1.,.46,.52),.1);eyes(h,.37,.08,vec2(.140,.175),vec3(.25,.55,.25),d);
 P(body(q,.82),vec3(.30,.52,.86),.45);}
#elif ID==TASHI // ================= tashi the red panda
 HS=vec3(1.14,.93,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 rs=vec3(.84,.36,.16),dk=vec3(.30,.13,.10);vec3 c=rs;c=mix(c,WHT,(1.-smoothstep(.94,1.05,ellp(rot(.35)*(ha.xy-vec2(.38,.37)),vec2(.19,.095))))*step(0.,h.z));
 c=mix(c,WHT,(1.-smoothstep(.95,1.04,ellp(ha.xy-vec2(.74,-.20),vec2(.26,.30))))*step(0.,h.z));c=mix(c,WHT,1.-smoothstep(.95,1.04,ellp(h.xy-vec2(0,-.42),vec2(.36,.34))));
 float tr=eb(ha.xy,vec2(.42,-.30),1.25,.20,-.5)-.055;c=mix(c,dk,.85*(1.-smoothstep(-.01,.015,tr))*step(0.,h.z));
 float mz=ell(q-vec3(0,-.34,.84),vec3(.30,.22,.26));float mo=wm(q.xy-vec2(0,-.385),.080);c=mix(c,INKC,ln(mo,.019)*step(.8,q.z));P(smin((length(h)-1.)*.93,mz,.14),c,.28);
 P((length((qa-vec3(.84,.68,-.06))*vec3(1,1,1.5))-.34)/1.5,mix(WHT,dk,(1.-smoothstep(.17,.21,length(qa.xy-vec2(.82,.64))))),.3);P((length((qa-vec3(.74,.60,-.12))*vec3(1,1,1.4))-.36)/1.4,rs,.3);
 P(ell(q-vec3(0,-.225,1.075),vec3(.10,.070,.06)),dk*.7,.08);eyes(h,.36,.10,vec2(.125,.155),vec3(.50,.26,.10),d);P(body(q,.86),dk,.35);}
#elif ID==BOLT // ================= bolt the robot
 vec3 h=q,ha=vec3(abs(q.x),q.yz),qa=ha;
 {vec3 mt=vec3(.70,.82,.94),bl=vec3(.26,.50,.95);float hd=rbox(q-vec3(0,.02,0),vec3(1.02,.84,.78),.40);P(hd,mix(mt,vec3(.84,.92,1.),smoothstep(-.4,.8,q.y)),.16);
 float sc=rbox(q-vec3(0,.00,.72),vec3(.80,.58,.12),.10);{float s2=rbox2(q.xy,vec2(.80,.58),.30);sc=smax(s2,abs(q.z-.73)-.085,.05);}
 if(sc<d){d=sc;gM=0;gR=.05;gC=vec3(.035,.045,.085);gE=0.;float gl=0.;vec2 e=vec2(abs(q.x)-.36,q.y-.08);gl=1.-smoothstep(.0,.02,rbox2(e,vec2(.125,.185),.12));float mo=smile(q.xy-vec2(0,-.34),1.0,.17);gl=max(gl,ln(mo,.034));gl*=step(.5,q.z);if(gl>0.){gC=mix(gC,vec3(.25,.95,1.),gl);gM=gl>.5?2:0;}
  float bs=exp(-dot(vec2(abs(q.x)-.60,q.y+.22),vec2(abs(q.x)-.60,q.y+.22))*70.);gC=mix(gC,vec3(1.,.35,.50),bs*.8*step(.5,q.z));}
 P(rbox(qa-vec3(1.10,.02,0),vec3(.13,.28,.28),.10),bl,.18);P(cap(q,vec3(0,.80,0),vec3(0,1.16,0),.05),vec3(.60,.68,.80),.2);P(length(q-vec3(0,1.27,0))-.155,vec3(1.,.32,.30),.08);
 P(length(vec3(qa.x-.78,q.y-.62,q.z-.52))-.05,vec3(.55,.64,.76),.2);
 P(rbox(q-vec3(0,-1.02,0),vec3(.30,.22,.26),.08),vec3(.45,.54,.68),.25);P(rbox(q-vec3(0,-1.66,-.02),vec3(.86,.56,.52),.30),mt,.18);
 {vec3 z=q-vec3(0,-1.42,.53);float b=min(cap(z,vec3(.07,.13,0),vec3(-.06,-.01,0),.040),cap(z,vec3(.06,.01,0),vec3(-.07,-.13,0),.040));b=min(b,cap(z,vec3(-.06,-.01,0),vec3(.06,.01,0),.040));P(b,vec3(1.,.80,.16),.15);}}
#elif ID==DRACO // ================= draco the dragon
 HS=vec3(1.10,.94,.98);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 gr=vec3(.22,.72,.60),lt=vec3(1.,.90,.62),pu=vec3(.98,.55,.30);vec3 c=blush(gr,h,.66,-.16,PNK,.7);
 float mz=ell(q-vec3(0,-.36,.74),vec3(.54,.33,.44));c=mix(c,vec3(.42,.86,.72),(1.-smoothstep(-.02,.04,ell(q-vec3(0,-.36,.74),vec3(.56,.35,.47)))));
 c=mix(c,vec3(.08,.36,.30),ln(ellp(vec2(abs(q.x)-.17,q.y+.19),vec2(.045,.034))-1.,.05)*step(.8,q.z));float mo=smile(q.xy-vec2(0,-.52),1.0,.32);c=mix(c,vec3(.07,.32,.28),ln(mo,.024)*step(.5,q.z));
 P(smin((length(h)-1.)*.94,mz,.14),c,.20);
 P(rcone(qa,vec3(.24,-.505,1.02),vec3(.24,-.60,1.05),.045,.012),WHT,.1);
 {float hn=rcone(qa,vec3(.46,.72,.05),vec3(.66,1.10,-.02),.17,.10);hn=smin(hn,rcone(qa,vec3(.66,1.10,-.02),vec3(.62,1.38,.05),.10,.03),.05);GLD(hn);}
 {vec3 e=qa-vec3(1.12,.22,-.10);e.xy=rot(-.42)*e.xy;float f=ell(e,vec3(.42,.26,.07));P(f,mix(gr,pu,(1.-smoothstep(.62,.80,ellp(e.xy-vec2(.02,0),vec2(.40,.25))))*step(0.,e.z)),.25);}
 {for(int i=0;i<2;i++){float a=.72+.36*float(i);vec3 b=vec3(0,.94*cos(a),.92*sin(a));P(rcone(q,b,b+normalize(b)*(.20-.05*float(i)),.11,.025),vec3(1.,.55,.26),.2);}vec3 c2=q-vec3(0,1.0,-.04);c2.yz=rot(.06)*c2.yz;CROWN(c2,.36,5.,.36,GEMR,GEMP,GEMR,GLD)DIA(c2-vec3(0,.04,.44),.12);}
 {vec3 e=q-vec3(0,-1.02,.04);e.y+=.26*e.z;float a=atan(e.x,e.z),r=length(e.xz);GLD((length(vec2(r-.62,max(abs(e.y)-.05,0.)))-.09)*.9);float n=14.,id=floor(a/TAU*n+.5),a2=a-id*TAU/n;vec3 g=vec3(r*sin(a2),e.y,r*cos(a2)-.70);P(ell(g,vec3(.085,.085,.05)),mod(abs(id),2.)<.5?GEMR:GEMB,.05);}GLD(ell(q-vec3(0,-1.44,.78),vec3(.21,.21,.07)));DIA(q-vec3(0,-1.44,.83),.16);
 GLD(length(vec2(length((qa-vec3(1.36,-.06,-.08)).xy)-.105,qa.z+.08))-.026);
 eyes(h,.40,.12,vec2(.145,.180),vec3(.85,.52,.06),d);P(body(q,.86),belly(q,gr,lt),.25);}
#elif ID==MOMO // ================= momo the dumpling
 HS=vec3(1.18,.92,1.05);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 dg=vec3(1.,.93,.82);vec3 c=blush(dg,h,.56,-.24,PNK,.85);float mo=smile(q.xy-vec2(0,-.30),1.0,.13);c=mix(c,vec3(.62,.24,.20),ln(mo,.025)*step(0.,q.z));
 float a=atan(q.x,q.z);float r=length(q.xz);float up=smoothstep(.10,.75,q.y);float pl=.050*up*cos(a*12.+q.y*3.2);float hd=(length(h)-1.)*.90;hd=smin(hd,ell(q-vec3(0,.86,0),vec3(.42,.34,.42)),.28);hd-=pl;hd=smax(hd,-(length(q-vec3(0,1.24,0))-.17),.06);
 c=mix(c,vec3(.93,.80,.62),up*.45*(.5-.5*cos(a*12.+q.y*3.2)));P(hd*.8,c,.24);
 eyes(h,.32,.0,vec2(.120,.160),BRN,d);
 // a steamer basket below
 {vec3 b=q-vec3(0,-1.34,-.05);float rr=length(b.xz);float bk=max(rr-1.30,abs(b.y)-.42);bk=smax(rr-1.28,abs(b.y)-.40,.08);vec3 bc=mix(vec3(.90,.68,.38),vec3(.74,.50,.24),step(.88,fract(atan(b.x,b.z)*5.)));bc=mix(bc,vec3(.66,.42,.20),1.-smoothstep(.0,.02,abs(abs(b.y)-.24)-.045));P(bk,bc,.4);P(ell(q-vec3(0,-.93,0),vec3(1.16,.12,1.1)),vec3(.55,.80,.36),.35);}}
#elif ID==RAJA // ================= raja, the lion king
 HS=vec3(1.04,.94,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 fu=vec3(1.,.74,.34);vec3 c=mix(fu,vec3(1.,.93,.78),(1.-smoothstep(.95,1.04,ellp(ha.xy-vec2(.27,-.54),vec2(.50,.38)))));c=blush(c,h,.62,-.22,PNK,.6);
 float mz=length(qa-vec3(.15,-.36,.86))-.235;float mo=wm(q.xy-vec2(0,-.40),.10);c=mix(c,INKC,ln(mo,.022)*step(.8,q.z));c=mix(c,vec3(.52,.26,.10),ln(eb(ha.xy,vec2(.36,.42),.10,.12,.5),.040)*step(0.,h.z));
 P(smin((length(h)-1.)*.95,mz,.14),c,.24);P(ell(q-vec3(0,-.23,1.10),vec3(.145,.095,.06)),vec3(.42,.20,.14),.10);
 eyes(h,.36,.085,vec2(.130,.165),vec3(.80,.48,.06),d);
 for(int k=0;k<2;k++){float N=15.;float a=atan(q.x,q.y)+(k==0?0.:TAU/N*.5);float id=floor(a/TAU*N+.5);float w=(k==0?0.:TAU/N*.5);float aa=id*TAU/N-w;vec3 e=q;e.xy=rot(-aa)*e.xy;float L=k==0?1.50+.09*sin(id*2.4):1.24;float m=k==0?rcone(e,vec3(0,.84,-.24),vec3(0,L,-.16),.34,.07):rcone(e,vec3(0,.90,.0),vec3(0,L+.04,.16),.27,.06);P((m-.010*sin(e.x*40.))*.80,mix(vec3(.62,.27,.07),k==0?vec3(.90,.46,.12):vec3(.98,.60,.18),smoothstep(.95,1.40,e.y)),.34);}
 P(ell(q-vec3(0,0,-.40),vec3(1.12,1.10,.58)),vec3(.58,.25,.07),.4);
 P((length((qa-vec3(.80,.70,.16))*vec3(1,1,1.5))-.26)/1.5,mix(fu,vec3(1.,.88,.70),1.-smoothstep(.12,.15,length(qa.xy-vec2(.79,.68)))),.3);
 {vec3 c2=q-vec3(0,1.02,.22);c2.yz=rot(.12)*c2.yz;CROWN(c2,.62,7.,.50,GEMR,GEMB,GEMR,GLD)DIA(c2-vec3(0,.05,.72),.17);}
 KING(vec3(.76,.05,.13),DIA(q-vec3(0,-1.44,.86),.165))}
#elif ID==HIMAL // ================= himal, the snow leopard in diamonds
 HS=vec3(1.10,.94,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 fu=vec3(.93,.95,.99),dk=vec3(.36,.38,.48);vec3 c=fu;float s=9.;
 vec2 sp[8]=vec2[8](vec2(.17,.52),vec2(.42,.48),vec2(.30,.70),vec2(.64,.34),vec2(.82,.12),vec2(.84,-.16),vec2(.76,-.42),vec2(.62,.58));
 for(int i=0;i<8;i++){vec2 u=ha.xy-sp[i];float ra=.060+.014*sin(float(i)*2.1);float rg=abs(length(u*vec2(1.,1.15))-ra)-.019;rg=max(rg,-(abs(atan(u.y,u.x)-1.2*sin(float(i)*3.7))-.42)*.1);s=min(s,rg);}
 c=mix(c,dk,.88*(1.-smoothstep(-.006,.010,s)));c=mix(c,vec3(1.),(1.-smoothstep(.95,1.04,ellp(ha.xy-vec2(.27,-.54),vec2(.46,.36)))));c=blush(c,h,.60,-.24,vec3(1.,.55,.66),.6);
 float mz=length(qa-vec3(.15,-.36,.86))-.225;float mo=wm(q.xy-vec2(0,-.385),.095);c=mix(c,vec3(.28,.26,.36),ln(mo,.021)*step(.8,q.z));
 P(smin((length(h)-1.)*.95,mz,.14),c,.26);P(ell(q-vec3(0,-.23,1.09),vec3(.115,.080,.06)),vec3(.98,.55,.64),.10);
 P((length((qa-vec3(.80,.74,-.06))*vec3(1,1,1.5))-.31)/1.5,mix(dk,vec3(1.,.84,.90),1.-smoothstep(.17,.21,length(qa.xy-vec2(.79,.71)))),.3);
 eyes(h,.36,.075,vec2(.140,.170),vec3(.16,.62,1.),d);
 {vec3 l=at(ha,.36,.075);P(cap(l,vec3(.125,.120,.03),vec3(.21,.18,.02),.018),vec3(.16,.14,.22),.2);}
 // tiara
 {float cp=length(q/vec3(1.13,.985,1.03))-1.;SLV(smax(abs(cp)-.02,abs(dot(q,vec3(0,.90,-.43))-.42)-.035,.03)*.85);
 for(int i=-3;i<=3;i++){float a=.27*float(i);float k=1.-abs(float(i))*.20;vec3 o=vec3(sin(a)*.93,.90-.05*float(i*i)*.55,.62*cos(a)-.02);vec3 e=q-o;e.xz=rot(-a)*e.xz;e.yz=rot(-.35)*e.yz;SLV(rcone(e,vec3(0,-.16,-.02),vec3(0,.22*k,-.02),.030,.022));DIA(e-vec3(0,.10*k,.04),.075+.115*k*k);if(i!=3)DIA(e-vec3(.13,-.10,.03),.058);}}
 P(body(q,.86),fu,.35);
 {vec3 e=q-vec3(0,-1.00,.02);e.y+=.24*e.z;float a=atan(e.x,e.z),r=length(e.xz);for(int k=0;k<2;k++){float R=.56+.13*float(k),n=k==0?20.:20.;float id=floor(a/TAU*n+.5+.5*float(k))-.5*float(k),a2=a-id*TAU/n;vec3 g=vec3(r*sin(a2),e.y+.16*float(k),r*cos(a2)-R);DIA(g,.105);}SLV(length(vec2(r-.55,e.y))-.050);}
 SLV(ell(q-vec3(0,-1.47,.82),vec3(.23,.25,.06)));DIA(q-vec3(0,-1.47,.86),.19);}
#elif ID==MAYUR // ================= mayur, the peacock
 HS=vec3(.86,.88,.88);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 bl=vec3(.05,.34,.86),tl=vec3(.02,.62,.66);vec3 c=bl;
 c=mix(c,WHT,(1.-smoothstep(.95,1.03,ellp(ha.xy-vec2(.42,.06),vec2(.34,.30))))*step(0.,h.z));c=mix(c,vec3(.05,.10,.26),ln(eb(ha.xy,vec2(.74,.10),.35,.12,.2),.035)*step(0.,h.z));c=blush(c,h,.60,-.34,vec3(1.,.42,.62),.6);
 P((length(h)-1.)*.86,c,.20);eyes(h,.41,.07,vec2(.150,.185),vec3(.10,.40,.36),d);
 {vec3 l=at(ha,.41,.07);P(cap(l,vec3(.135,.130,.03),vec3(.22,.19,.02),.020),vec3(.05,.06,.16),.2);}
 GLD(rcone(q,vec3(0,-.16,.80),vec3(0,-.27,1.10),.125,.030));
 // neck and scales
 {float nk=smin(rcone(q,vec3(0,-.45,-.08),vec3(0,-1.6,-.06),.52,.80),body(q,.86),.1);vec2 g=vec2(atan(q.x,q.z+.06)*5.2,q.y*6.);g.x+=.5*mod(floor(g.y),2.);vec2 f=vec2(fract(g.x)-.5,fract(g.y));float sc=abs(length(f-vec2(0,1.))-.72);TWO(nk,sc<.075&&q.y<-1.02,mix(bl,tl,smoothstep(-.8,-1.5,q.y)),.25);}
 // crest
 for(int i=-2;i<=2;i++){float a=.27*float(i);vec3 e=q-vec3(0,.70,.02);e.xy=rot(-a)*e.xy;GLD(cap(e,vec3(0,.1,0),vec3(0,.56,0),.022));GLD(ell(e-vec3(0,.66,0),vec3(.105,.140,.05)));P(ell(e-vec3(0,.65,.035),vec3(.062,.088,.04)),i==0?GEMR:(abs(i)==1?vec3(.06,.62,.38):GEMB),.05);}
 // tail
 for(int k=0;k<2;k++){float st=k==0?.300:.300;float a=atan(q.x,q.y+.10);float id=k==0?clamp(floor(a/st+.5),-7.,7.):clamp(floor(a/st),-7.,6.)+.5;float aa=id*st;vec3 e=q-vec3(0,-.10,k==0?-.62:-.50);e.xy=rot(-aa)*e.xy;float L=k==0?1.62:1.22;GLD(cap(e,vec3(0,.5,0),vec3(0,L-.1,0),.020));vec2 u=e.xy-vec2(0,L);float rr=ellp(u,vec2(.235,.300));float el=ell(e-vec3(0,L,0),vec3(.235,.300,.050));float r2=ellp(u-vec2(0,-.03),vec2(.150,.190));TWO(el*.9,(rr>.84)||(r2<1.&&r2>.80),(rr<1.&&r2>1.?vec3(.10,.72,.36):(ellp(u-vec2(0,-.05),vec2(.075,.095))<1.?vec3(.05,.10,.50):vec3(.02,.66,.80))),.22);}
 P(ell(q-vec3(0,-.05,-.66),vec3(1.40,1.40,.06)),vec3(.04,.48,.34),.4);
 // collar
 {vec3 e=q-vec3(0,-.86,.02);e.y+=.22*e.z;float a=atan(e.x,e.z),r=length(e.xz);GLD(length(vec2(r-.66,e.y))-.065);float n=16.,id=floor(a/TAU*n+.5),a2=a-id*TAU/n;vec3 g=vec3(r*sin(a2),e.y,r*cos(a2));P(ell(g-vec3(0,0,.715),vec3(.062,.055,.04)),mod(abs(id),2.)<.5?GEMR:vec3(.06,.62,.38),.05);}GLD(ell(q-vec3(0,-1.18,.74),vec3(.17,.19,.06)));DIA(q-vec3(0,-1.18,.78),.135);}
#elif ID==SHADOW // ================= shadow, the black panther
 HS=vec3(1.10,.93,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 bk=vec3(.13,.12,.18);vec3 c=bk;c=mix(c,vec3(.24,.22,.31),(1.-smoothstep(.92,1.06,ellp(ha.xy-vec2(.25,-.54),vec2(.44,.34)))));
 float mz=length(qa-vec3(.15,-.38,.86))-.225;float mo=abs(wm(q.xy-vec2(0,-.41),.10));c=mix(c,vec3(.80,.76,.90),ln(mo,.019)*step(.8,q.z));P(smin((length(h)-1.)*.94,mz,.14),c,.18);P(ell(q-vec3(0,-.25,1.09),vec3(.120,.082,.06)),vec3(.92,.42,.52),.08);
 P((length((qa-vec3(.80,.72,-.06))*vec3(1,1,1.5))-.33)/1.5,mix(bk,vec3(.62,.34,.52),1.-smoothstep(.17,.21,length(qa.xy-vec2(.79,.69)))),.22);
 eyes(h,.38,.08,vec2(.13,.16),BRN,d);
 {vec3 l=at(ha,.40,.07);l.z+=.30*l.x*l.x;float b=rbox2(l.xy,vec2(.295,.215)-vec2(.0,.06*sat(-l.x*3.)),.15);float z=l.z-.155;float L=smax(b,abs(z)-.022,.01);if(L<d){d=L;gM=1;gE=0.;gR=.03;gC=mix(vec3(.95,.38,.42),vec3(.20,.12,.42),smoothstep(-.18,.16,l.y));}GLD(length(vec2(b,z))-.034);}
 GLD(cap(q,vec3(-.11,.12,1.14),vec3(.11,.12,1.14),.030));GLD(cap(qa,vec3(.70,.13,.86),vec3(1.10,.12,.10),.030));
 {vec3 c2=q-vec3(.20,.98,.04);c2.xy=rot(.24)*c2.xy;c2.yz=rot(.10)*c2.yz;CROWN(c2,.50,6.,.42,GEMR,GEMP,GEMB,GLD)DIA(c2-vec3(0,.04,.60),.14);}
 DIA(q-vec3(-.86,.55,.24),.085);
 P(body(q,.92),vec3(.34,.12,.56),.5);
 {vec3 e=q-vec3(0,-1.02,.04);e.y+=.30*e.z;float a=atan(e.x,e.z),r=length(e.xz);float n=22.,id=floor(a/TAU*n+.5),a2=a-id*TAU/n;vec3 g=vec3(r*sin(a2),e.y,r*cos(a2)-.64);float alt=mod(abs(id),2.);vec3 t=alt<.5?g:g.xzy;GLD((length(vec2(ell2(vec2(t.x,t.y),vec2(.115,.080)),t.z))-.036)*.8);}
 GLD(ell(q-vec3(0,-1.42,.78),vec3(.26,.26,.07)));DIA(q-vec3(0,-1.42,.83),.20);}
#elif ID==PRINCE_RIBBIT // ================= the golden frog prince
 HS=vec3(1.18,.86,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {float mo=smile(q.xy-vec2(0,-.40),.98,.66);float ink=max(ln(mo,.030),ln(length(vec2(abs(q.x)-.085,q.y-.10))-.022,.006))*step(0.,q.z);
 float hd=(length(h)-1.)*.86;hd=smin(hd,length(qa-vec3(.56,.76,.30))-.36,.22);
 if(hd<d){d=hd;gE=0.;if(ink>.5){gM=0;gC=vec3(.34,.16,.04);gR=.3;}else{gM=1;gR=.34;gC=mix(vec3(1.,.74,.22),vec3(1.,.88,.50),1.-smoothstep(-.42,-.16,h.y-.16*h.x*h.x));float bs=exp(-dot(vec2(ha.x-.70,h.y+.14),vec2(ha.x-.70,h.y+.14))*26.)*step(0.,h.z);gC=mix(gC,vec3(1.,.50,.30),bs*.7);}}
 vec3 e=vec3(q.x-sign(q.x)*.57,q.y-.82,q.z-.46);float ey=length(e)-.262;if(ey<d){d=ey;vec2 u=(e.xy-vec2(-sign(q.x)*.02,-.01))/.262;float r=length(u);if(r<.80&&e.z>0.){paintEye(u/.80,vec3(.02,.70,.36));}else{gC=WHT;gR=.08;gM=0;gE=0.;}}
 {vec3 c2=q-vec3(0,1.04,.12);c2.yz=rot(.10)*c2.yz;CROWN(c2,.38,5.,.40,GEMR,vec3(.06,.62,.38),GEMR,SLV)DIA(c2-vec3(0,.04,.47),.125);}
 KING(vec3(.36,.10,.62),P(ell(q-vec3(0,-1.44,.86),vec3(.13,.13,.06)),vec3(.04,.66,.36),.04))}
#elif ID==MAHARAJA // ================= maharaja, the white tiger
 HS=vec3(1.10,.95,1.);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);
 {vec3 st=vec3(.20,.18,.24);vec3 c=vec3(.97,.97,.985);
 float s=eb(ha.xy,vec2(.92,.10),.12,.16,.4)-.040;s=min(s,eb(ha.xy,vec2(.90,-.16),-.16,.16,.4)-.040);s=min(s,eb(ha.xy,vec2(.84,-.42),-.40,.13,.4)-.034);s=min(s,eb(ha.xy,vec2(.16,.34),1.15,.08,0.)-.026);
 c=mix(c,st,1.-smoothstep(-.008,.012,s));c=blush(c,h,.60,-.26,vec3(1.,.50,.56),.55);c=mix(c,st,ln(eb(ha.xy,vec2(.40,.36),.06,.11,.6),.036)*step(0.,h.z));
 float mz=length(qa-vec3(.15,-.36,.86))-.225;float mo=wm(q.xy-vec2(0,-.40),.095);c=mix(c,INKC,ln(mo,.021)*step(.8,q.z));P(smin((length(h)-1.)*.95,mz,.14),c,.24);
 P(ell(q-vec3(0,-.23,1.09),vec3(.115,.080,.06)),vec3(.98,.50,.54),.10);eyes(h,.36,.075,vec2(.135,.165),vec3(.12,.58,1.),d);
 P((length((qa-vec3(1.00,.40,-.10))*vec3(1,1,1.5))-.28)/1.5,mix(st,vec3(1.,.80,.84),1.-smoothstep(.15,.19,length(qa.xy-vec2(1.00,.38)))),.3);
 {vec3 t=q-vec3(0,.68,-.06);float ax=sqrt(q.x*q.x+.004);float f=(q.y-.62*ax)*7.;if(q.z<-.2)f=q.y*7.;float tb=ell(t,vec3(1.18,.72,1.14));tb=smax(tb,-(q.y-.40-.08*q.x*q.x),.10);float w=abs(sin(f));TWO((tb-.055*w)*.70,w<.34||abs(fract(f/PI*2.)-.5)<.05,mix(vec3(.46,.02,.18),vec3(.86,.06,.32),smoothstep(.3,.95,w)),.35);}
 {vec3 e=(q-vec3(.12,1.28,-.10));TWO((ell(e,vec3(.56,.24,.58))-.03*abs(sin(q.x*9.+q.z*4.)))*.75,abs(sin(q.x*9.+q.z*4.))<.3,vec3(.80,.05,.30),.35);}
 vec3 j=q-vec3(0,.82,1.06);j.yz=rot(-.25)*j.yz;GLD(ell(j,vec3(.23,.26,.07)));DIA(j-vec3(0,0,.05),.165);for(int i=-1;i<=1;i+=2){vec3 e=j-vec3(.30*float(i),-.02,-.05);GLD(ell(e,vec3(.12,.12,.05)));P(ell(e-vec3(0,0,.03),vec3(.07,.07,.05)),vec3(.05,.62,.36),.05);}P(rcone(j,vec3(0,-.28,0),vec3(0,-.40,.01),.040,.070),vec3(.05,.62,.36),.05);
 {vec3 e=j-vec3(0,.20,-.03);float u=sat(e.y/.62);vec3 m=vec3(.24*u*u,.62*u,-.06*u);float th=.125*sin(3.0*pow(u,.55))+.018;P((length((e-m)*vec3(1.,1.,1.7))-th)*.55,mix(vec3(1.,.96,.90),vec3(.10,.60,.80),smoothstep(.55,.85,u)),.35);}
 {vec2 g=vec2(q.x*5.+.5*mod(floor(q.y*5.),2.),q.y*5.);vec2 f=fract(g)-.5;TWO(body(q,.94),abs(f.x)+abs(f.y)<.22,vec3(.97,.93,.84),.45);}
 for(int k=0;k<3;k++){float R=.52+.13*float(k);vec3 e=q-vec3(0,-.98-.11*float(k),.02);e.y+=(.20+.06*float(k))*e.z;float a=atan(e.x,e.z),r=length(e.xz);float n=20.+3.*float(k);float id=floor(a/TAU*n+.5),a2=a-id*TAU/n;vec3 g=vec3(r*sin(a2),e.y,r*cos(a2)-R);if(k==1&&mod(abs(id),3.)<.5){P(length(g)-.085,vec3(.05,.62,.36),.05);}else PRL(length(g)-.066);}
 GLD(ell(q-vec3(0,-1.50,.82),vec3(.19,.21,.06)));P(ell(q-vec3(0,-1.50,.86),vec3(.125,.145,.05)),GEMR,.04);}
#else // ================= everyone else: one head, their own hair, clothes and gold
 HS=vec3(.98,.98,.96);vec3 h=q/HS,ha=vec3(abs(h.x),h.yz),qa=vec3(abs(q.x),q.yz);float lum=dot(SK,vec3(.33));
 {
 // ---- face
 vec3 c=blush(SK,h,.56,-.24,lum<.5?vec3(.82,.26,.20):vec3(1.,.42,.38),lum<.5?.36:.50);
 float beard=float(ID==BRUNO||ID==SAGA);
#if MO==0
 {vec2 u=q.xy-vec2(0,-.50);c=mix(c,LP,ln(smile(u,1.05,.20),.026)*step(0.,q.z));}
#elif MO==1
 {vec2 u=q.xy-vec2(0,beard>.5?-.45:-.41);float s=beard>.5?.72:1.;u/=s;float m=max((ellp(u,vec2(.225,.215))-1.)*.2,u.y-.02-.55*u.x*u.x);float in_=(1.-smoothstep(-.008,.008,m))*step(0.,q.z);
  vec3 mc=vec3(.42,.08,.10);mc=mix(mc,vec3(.95,.42,.46),1.-smoothstep(.95,1.05,ellp(u-vec2(0,-.20),vec2(.13,.10))));mc=mix(mc,WHT,smoothstep(-.062,-.050,u.y-.55*u.x*u.x));c=mix(c,mc,in_);}
#elif MO==2
 {vec2 u=rot(-.20)*(q.xy-vec2(.07,-.47));c=mix(c,LP,ln(smile(u,.90,.20),.026)*step(0.,q.z));c=mix(c,SK*.82,ln(length(q.xy-vec2(.285,-.37))-.018,.010)*step(0.,q.z));}
#else
 {vec2 u=q.xy-vec2(0,-.485);float w=sat(1.-pow(abs(u.x)/.20,2.));float yc=1.5*u.x*u.x-.02;float up=yc+.055*w-.030*exp(-pow(u.x/.05,2.)),lo=yc-.085*sqrt(w);float in_=smoothstep(-.008,.008,min(up-u.y,u.y-lo))*step(.001,w)*step(0.,q.z);c=mix(c,mix(LP,LP*1.18+.04,smoothstep(yc,lo,u.y)),in_);c=mix(c,LP*.45,ln(abs(u.y-yc-.004),.011)*step(abs(u.x),.215)*step(0.,q.z));}
#endif
 c=mix(c,BC,ln(eb(ha.xy,vec2(.35,.40),BA,.115,BA>-.05?.5:1.6),BT)*step(0.,h.z));
#if ID==MILO
 c=mix(c,vec3(.80,.50,.32),.85*ln(min(min(length(ha.xy-vec2(.40,-.15)),length(ha.xy-vec2(.52,-.13))),min(length(ha.xy-vec2(.46,-.22)),length(ha.xy-vec2(.30,-.19))))-.006,.014)*step(0.,h.z));
#endif
#if ID==MIRA||ID==DIYA||ID==RANI
 c=mix(c,vec3(.86,.06,.20),ln(length(h.xy-vec2(0,.36))-.018,.022)*step(0.,h.z));
#endif
 float hd=(length(h)-1.)*.96;hd=smin(hd,ell(vec3(sqrt(q.x*q.x+.03),q.yz)-vec3(.34,-.36,.42),vec3(.40,.38,.42)),.25);
#if EA==1
 hd=smin(hd,length(qa-vec3(.98,-.08,-.02))-.17,.05);
#elif EA==2
 hd=smin(hd,rcone(qa,vec3(.94,-.04,.0),vec3(1.40,.36,-.08),.16,.035),.07);
#endif
 hd=smin(hd,length(q-vec3(0,-.16,.97))-.065,.07);P(hd,c,.26);
 // ---- eyes
#if EY==0||EY==1
 eyes(h,.35,.06,vec2(.125,.165),IR,d);
#endif
#if EY==1
 {float a=closed(ha,.35,.185,-.05,.95,.150,.022,1.);P(a,vec3(.12,.07,.08),.2);vec3 l=at(ha,.35,.06);P(cap(l,vec3(.115,.115,.03),vec3(.20,.17,.02),.020),vec3(.12,.07,.08),.2);}
#elif EY==2||EY==3
 eyes(h,.35,.04,vec2(.135,.150),IR,d);
 {vec3 l=at(ha,.35,.04);float s=l.y-(.040+.12*l.x);P(smax(ell(l+vec3(0,0,.05),vec3(.152,.175,.168)),-s,.012),mix(SK*.90,ID==PHARO?vec3(.12,.20,.42):ID==FROST?vec3(.60,.80,.96):ID==SELENE?vec3(.46,.28,.52):SK*.88,.75),.3);
 P(smax(ell(l+vec3(0,0,.05),vec3(.163,.186,.182)),abs(s)-.019,.010),vec3(.12,.07,.08),.2);
#if EY==3
 P(rcone(l,vec3(.135,.055,.045),vec3(.235,.125,-.005),.022,.010),vec3(.12,.07,.08),.2);
#endif
 }
#endif
 // ---- neck and clothes
 P(cap(q,vec3(0,-.9,-.05),vec3(0,-1.2,-.05),.30),SK*.94,.3);
 float bd=smax(body(q,.90),-(length(q-vec3(0,-.92,.10))-.42),.05);
#if ID==REGIS
 KING(vec3(.78,.06,.14),DIA(q-vec3(0,-1.44,.86),.15))
#elif ID==PHARO
 {float r2=length(q-vec3(0,-.92,.10));TWO(bd-.03,fract(r2*7.)<.45&&r2<1.05,(fract(r2*3.5)<.5?vec3(.10,.24,.62):vec3(.10,.58,.66)),.3);}
#elif ID==MIRA||ID==RANI||ID==RANA||ID==DIYA
 {float r2=length(q-vec3(0,-.92,.10));TWO(bd,r2<.50||(r2>.56&&r2<.59),SH,.45);}
#elif ID==VEGA
 P(bd,SH,.35);P(length(vec2(length((q-vec3(0,-1.10,-.02)).xz)-.80,(q.y+1.10)*.8))-.11,vec3(.30,.50,.86),.2);
#elif ID==LAUREL
 P(bd,SH,.5);P(rcone(q,vec3(.52,-.86,.10),vec3(-.30,-1.45,.50),.15,.17),vec3(.99,.97,.92),.5);GLD(length(q-vec3(.50,-.92,.34))-.10);
#else
 P(bd,SH,.45);
#endif
 // ---- what makes each one
#if ID==SUNNY // sunny: red spikes
 {float s=hcap(q,.50-.10*cos(q.x*9.),-.25,.06);for(int i=0;i<7;i++){float a=-1.20+.40*float(i);s=smin(s,rcone(q,vec3(sin(a)*.78,cos(a)*.76+.08,-.08),vec3(sin(a)*1.24,cos(a)*1.24+.14,.02),.28,.035),.10);}
 for(int i=0;i<5;i++){float a=-.80+.38*float(i);s=smin(s,rcone(q,vec3(sin(a)*.70,cos(a)*.62+.14,.48),vec3(sin(a)*.98+.10,cos(a)*.86+.24,.88),.22,.035),.08);}P(s*.95,mix(HR,vec3(1.,.62,.18),.6*smoothstep(1.0,1.45,q.y)),.28);}
#elif ID==NOVA // nova: lavender, blown to one side, star earring
 {float s=hcap(q,.52+.10*q.x,-.40,.06);for(int i=0;i<6;i++){float a=-1.30+.42*float(i);s=smin(s,rcone(q,vec3(sin(a)*.76,cos(a)*.74+.08,-.05),vec3(sin(a)*1.12+.34,cos(a)*1.10+.30,.10),.30,.035),.12);}
 for(int i=0;i<4;i++){float a=-.95+.42*float(i);s=smin(s,rcone(q,vec3(sin(a)*.72,cos(a)*.58+.20,.50),vec3(sin(a)*.80+.36,cos(a)*.62+.18,.98),.22,.03),.08);}P(s*.95,mix(HR,vec3(.96,.80,1.),.6*smoothstep(.95,1.45,q.y)),.24);
 GLD(star(q-vec3(1.06,-.38,.14),.14));}
#elif ID==COCO // coco: puffs and a headband
 {float cr=.030*sin(q.x*19.)*sin(q.y*19.+1.)*sin(q.z*19.+.5);float s=smin(length(q-vec3(0,1.12,-.22))-.62,length(qa-vec3(1.04,.52,-.22))-.50,.12);s=smin(s,hcap(q,.62-.35*q.x*q.x,-.10,.05),.10);P((s-cr)*.80,HR,.38);
 float cp=length((q-vec3(0,.09,-.11))/vec3(1.10,1.075,1.085))-1.;P(smax(abs(cp)-.03,abs(dot(q,vec3(0,.60,-.80))-.02)-.085,.04)*.85,vec3(1.,.70,.20),.3);GLD(length(qa-vec3(1.04,-.32,.06))-.062);}
#elif ID==REX||ID==ONYX_II // rex, onyx II: baseball cap
 {vec3 cc=ID==REX?vec3(.22,.44,.92):vec3(.90,.14,.16);P(hcap(q,.9,-.16,.05),HR,.35);
 float cp=length((q-vec3(0,.16,-.08))/vec3(1.11,1.05,1.12))-1.;float an=atan(q.x,q.z+.08);float dm=smax(cp,-(q.y-.42),.05)+.010*(1.-smoothstep(.0,.05,abs(abs(fract(an/TAU*6.)-.5)-.0)))*step(.5,q.y);P(dm*.9,cc,.30);
 vec3 b=q-vec3(0,.50,.92);b.yz=rot(.16)*b.yz;b.y+=.30*b.x*b.x;float bl=smax(ell2(b.xz,vec2(.72,.62)),abs(b.y)-.035,.03);bl=smax(bl,-(b.z+.30),.05);P(bl*.75,cc*.82,.30);
 P(ell(q-vec3(0,1.21,-.08),vec3(.10,.06,.10)),cc*.8,.3);
 if(ID==REX)P(star(q-vec3(0,.84,.86),.20),vec3(1.,.86,.30),.25);}
#elif ID==IVY||ID==ONYX // ivy, onyx: knitted hat
 {vec3 cc=ID==IVY?vec3(.28,.64,.26):vec3(.88,.16,.17);P(hcap(q,.9,ID==IVY?-.36:-.10,.05),HR,.35);float an=atan(q.x,q.z+.08);
 float cp=length((q-vec3(0,.16,-.08))/vec3(1.10,1.10,1.11))-1.;P((smax(cp,-(q.y-.42),.05)-.014*sin(an*34.))*.85,cc,.42);
 {float r=length(vec2(q.x,q.z+.08));vec2 u=vec2(r-1.06+.10*(q.y-.46),q.y-.46);P((length(vec2(u.x,max(abs(u.y)-.09,0.)))-.095-.012*sin(an*44.))*.85,cc*.78,.42);}
 if(ID==IVY){P((length(q-vec3(0,1.38,-.08))-.23-.030*sin(q.x*32.)*sin(q.y*32.)*sin(q.z*32.))*.8,mix(cc,vec3(.80,.94,.62),.65),.5);}else{P(ell(q-vec3(0,1.26,-.08),vec3(.13,.08,.13)),cc*.75,.4);}}
#elif ID==NINA // nina: two buns
 {float s=hcap(q,.66-.75*q.x*q.x-.0*q.x+.10*smoothstep(.10,.0,abs(q.x)),-.22,.05);P(s+.02*(1.-smoothstep(.0,.03,abs(q.x))),HR,.24);
 vec3 e=qa-vec3(.86,.98,-.14);float tw=.022*sin(length(e.xy)*34.-atan(e.y,e.x)*2.);P((length(e)-.43-tw)*.85,HR,.24);
 vec3 t=qa-vec3(.62,.72,-.12);t.xy=rot(.785)*t.xy;P(length(vec2(length(t.xz)-.22,t.y))-.085,vec3(1.,.36,.62),.25);P(length(qa-vec3(1.04,-.32,.06))-.055,vec3(1.,.36,.62),.15);}
#elif ID==MILO // milo: side sweep
 {vec3 m=vec3(-q.x,q.yz);float line=.50+.24*m.x-.40*m.x*m.x;float s=hcap(m,line,-.30,.07);s=smin(s,ell(m-vec3(-.30,.64,.72),vec3(.52,.22,.26)),.10);s=smin(s,ell(m-vec3(-.10,.98,.34),vec3(.60,.26,.46)),.12);P((s-.012*sin(m.x*16.+m.y*20.))*.9,HR,.30);}
#elif ID==ACE // ace: visor and headset
 {float s=hcap(q,.56-.05*cos(q.x*14.),-.25,.06);s=smin(s,rcone(q,vec3(.0,.95,.30),vec3(.40,1.18,.66),.26,.05),.12);s=smin(s,rcone(q,vec3(-.30,.92,.30),vec3(.02,1.16,.72),.24,.05),.12);P(s,HR,.26);
 float an=atan(q.x,q.z),r=length(q.xz);vec3 v=vec3(an*1.05,q.y-.08,r-1.02);float vd=rbox(v,vec3(1.36,.245,.13),.11)*.80;
 if(vd<d){d=vd;gE=0.;gM=0;gC=vec3(.06,.06,.10);gR=.05;float ln2=rbox2(v.xy,vec2(.92,.105),.10);if(ln2<0.&&v.z>0.){gM=2;gC=mix(vec3(.10,.50,1.),vec3(.35,1.,.95),smoothstep(-.6,.6,v.x));}if(abs(v.x)>1.02){gC=vec3(.32,.38,.96);gR=.2;}}
 P(length(vec2(length(q.xy-vec2(0,.04))-1.13,max(abs(q.z+.10)-.05,0.)))-.065+step(q.y,-.05)*.2,vec3(.13,.14,.19),.25);P(ell(qa-vec3(1.12,-.02,-.10),vec3(.17,.33,.30)),vec3(.13,.14,.19),.25);P(ell(qa-vec3(1.24,-.02,-.10),vec3(.09,.20,.18)),vec3(.32,.38,.96),.2);}
#elif ID==RUBY // ruby: bob and a bow
 {float line=.50-.26*q.x-.45*q.x*q.x;float s=hcap(q,line,-.45,.07);s=smin(s,ell(q-vec3(.26,.64,.72),vec3(.50,.20,.26)),.10);float l=smin(rcone(qa,vec3(.70,.62,.06),vec3(.96,-.02,.10),.18,.22),rcone(qa,vec3(.96,-.02,.10),vec3(.84,-.56,.24),.22,.19),.10);l=smin(l,ell(q-vec3(0,-.10,-.40),vec3(1.08,.84,.62)),.15);P((smin(s,l,.12)-.007*sin(q.x*26.))*.9,HR,.22);
 vec3 b=(q-vec3(-.46,.93,.52))/.86;b.xy=rot(.40)*b.xy;vec3 ba=vec3(abs(b.x),b.yz);float w=smin(rcone(ba,vec3(.06,0,0),vec3(.36,.10,0),.07,.20),rcone(ba,vec3(.06,0,0),vec3(.36,-.10,0),.07,.18),.05);w=smax(w,abs(b.z)-.12,.06);P(w,vec3(1.,.22,.48),.22);P(ell(b,vec3(.10,.12,.14)),vec3(.86,.12,.36),.22);}
#elif ID==BRUNO // bruno: beard
 {float line=.52+.18*q.x-.45*q.x*q.x;float s=hcap(q,line,-.20,.07);s=smin(s,ell(q-vec3(-.28,.70,.66),vec3(.50,.22,.28)),.10);P((s-.010*sin(q.x*18.+q.y*16.))*.9,HR,.30);P(beardf(q),HR,.36);
 P((rcone(vec3(sqrt(q.x*q.x+.002),q.yz),vec3(.07,-.33,1.05),vec3(.37,-.42,.93),.095,.045)-.006*sin(q.x*60.))*.9,HR*1.08,.32);}
#elif ID==LAUREL // laurel: gold leaves
 {float s=hcap(q,.56-.30*q.x*q.x-.04*cos(q.x*20.),-.42,.06);P((s-.026*sin(q.x*12.+2.*sin(q.y*7.))*sin(q.y*10.))*.85,HR,.28);GLD(band(q,.44,.020));
 float an=atan(q.x,q.z+.11);for(int k=0;k<2;k++){float st=.27;float id=clamp(floor(abs(an)/st)+(k==0?0.:1.),0.,7.);float a=sign(q.x)*(id*st+.17);vec3 o=onband(a,.44);vec3 e=q-o;e.xz=rot(-a)*e.xz;e.x*=sign(q.x);float up=1.;vec3 f=e;f.xy=rot(-.62)*f.xy;GLD(ell(f-vec3(.09,0,.03),vec3(.165,.070,.040)));f=e;f.xy=rot(.62)*f.xy;GLD(ell(f-vec3(.09,0,.03),vec3(.150,.062,.040)));}
 P(length(q-onband(0.,.44)-vec3(0,0,.05))-.085,vec3(.20,.72,.50),.05);}
#elif ID==SAGA // saga: winged helmet
 {P(hcap(q,.9,-.35,.05),HR,.32);P(beardf(q),HR,.34);P(rcone(vec3(sqrt(q.x*q.x+.002),q.yz),vec3(.07,-.33,1.05),vec3(.40,-.46,.92),.095,.045)*.9,HR*1.08,.32);
 float cp=length((q-vec3(0,.16,-.08))/vec3(1.10,1.08,1.11))-1.;SLV(smax(cp,-(q.y-.42),.04)*.9);SLV(smax(length((q-vec3(0,.16,-.08))/vec3(1.13,1.11,1.14))-1.,abs(q.x)-.075,.03)*.9+step(q.y,.42)*.3);
 {float r=length(vec2(q.x,q.z+.08));vec2 u=vec2(r-1.07,q.y-.46);GLD((length(vec2(u.x,max(abs(u.y)-.06,0.)))-.065)*.9);}SLV(rcone(q,vec3(0,.46,1.02),vec3(0,.02,1.10),.075,.055));
 P(length(q-vec3(0,.47,1.06))-.085,GEMB,.05);
 for(int i=0;i<4;i++){float a=1.18-.36*float(i);vec3 e=qa-vec3(1.10,.58,-.06);e.xy=rot(a)*e.xy;float L=.40-.055*float(i);P(ell(e-vec3(L,0,-.03*float(i)),vec3(L,.105,.055)),mix(WHT,vec3(.70,.80,.94),.18*float(i)),.35);}GLD(length(qa-vec3(1.10,.58,-.02))-.12);}
#elif ID==PHARO // pharo: striped headcloth
 {float n=ell(q-vec3(0,.16,-.16),vec3(1.20,1.04,1.12));n=smin(n,rcone(qa,vec3(1.02,.25,-.16),vec3(1.22,-.85,-.10),.26,.34),.20);n=smin(n,rcone(qa,vec3(1.02,-.60,.10),vec3(.70,-1.36,.52),.24,.19),.16);
 float op=max((ellp(q.xy-vec2(0,-.34),vec2(.92,.90))-1.)*.85,-(q.z-.02));n=smax(n,-op,.05);float st=q.y<-.0?q.y*4.6:(q.y*4.6-abs(q.x)*1.2+abs(q.x)*1.2*smoothstep(.3,-.0,q.y));TWO(n*.85,fract(st+.2)<.5,vec3(.10,.24,.66),.28);
 {float cp=length((q-vec3(0,.16,-.16))/vec3(1.23,1.07,1.15))-1.;GLD(smax(abs(cp)-.03,abs(q.y-.52)-.085,.03)*.85);}
 GLD(rcone(q,vec3(0,.54,.92),vec3(0,.86,1.06),.10,.075));GLD(ell(q-vec3(0,.96,1.06),vec3(.13,.16,.07)));P(ell(q-vec3(0,.97,1.12),vec3(.06,.085,.04)),GEMR,.05);P(ell(q-vec3(0,.56,1.02),vec3(.085,.075,.05)),GEMP,.05);
 GLD(rcone(q,vec3(0,-1.02,.74),vec3(0,-1.34,.84),.085,.105));}
#elif ID==REGIS||ID==RANI // regis, rani: jewelled crowns
 {
#if ID==REGIS
 P((hcap(q,.52+.05*cos(q.x*10.),-.30,.06)-.010*sin(q.x*22.))*.9,HR,.30);
 vec3 c2=q-vec3(0,1.00,-.02);float R0=.70,N=7.,H=.40;P(ell(c2-vec3(0,.12,0),vec3(.62,.46,.62)),vec3(.52,.18,.68),.6);
#else
 {float line=.64-.80*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));P((hcap(q,line,-.30,.05)-strand(q))*.9,HR,.18);}
 vec3 c2=q-vec3(0,.96,.02);float R0=.66,N=6.,H=.50;
#endif
 c2.yz=rot(.10)*c2.yz;
#if ID==REGIS
 CROWN(c2,R0,N,H,GEMR,GEMP,GEMB,GLD)DIA(c2-vec3(0,.04,R0+.09),.15);
#else
 CROWN(c2,R0,N,H,GEMR,vec3(.06,.62,.38),GEMR,GLD)DIA(c2-vec3(0,.06,R0+.09),.17);
 // veil with a gold edge
 {float v=ell(q-vec3(0,.06,-.24),vec3(1.27,1.13,1.10));v=smin(v,rcone(qa,vec3(1.00,-.20,-.20),vec3(1.02,-1.30,-.10),.30,.36),.22);float vo=v;float cut=q.z-.10+.22*q.y*step(0.,q.y);v=smax(v,cut,.04)-.010*sin(q.y*16.+q.x*5.);vec2 bd2=fract(vec2(q.z*5.+.5*mod(floor(q.y*5.),2.),q.y*5.))-.5;TWO(v*.85,(cut>-.04&&vo>-.050)||(cut<-.02&&cut>-.12)||(cut<-.2&&length(bd2)<.16),vec3(.86,.08,.36),.45);}
#endif
#if ID==RANI
 {vec3 e=qa-vec3(1.08,-.48,.10);GLD(jhumka(e));vec3 f=e-vec3(0,-.19,0);float a=atan(f.x,f.z);float i=floor(a/TAU*7.+.5);float a2=a-i*TAU/7.;PRL(length(vec3(length(f.xz)*sin(a2),f.y,length(f.xz)*cos(a2)-.13))-.036);}
 {vec3 e=q-vec3(-.105,-.205,1.02);GLD(length(vec2(length(e.xy)-.062,e.z))-.014);DIA(e-vec3(-.01,-.065,.02),.036);}
 NECK(GEMR,vec3(.06,.62,.38))
#endif
 }
#elif ID==ASTRA // astra: star tiara
 {float line=.64-.75*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));P((smin(hcap(q,line,-.40,.05),longh(q,qa,.08,1.02),.10)-strand(q))*.9,mix(HR,vec3(.80,.62,1.),.35*smoothstep(-.3,-1.1,q.y)),.18);GLD(band(q,.46,.036));
 for(int i=-1;i<=1;i++){float a=.52*float(i);vec3 e=q-onband(a,.50)-vec3(0,i==0?.09:.03,.04);e.xz=rot(-a)*e.xz;e.yz=rot(-.35)*e.yz;GLD(star(e,i==0?.27:.19));DIA(e-vec3(0,0,i==0?.09:.06),i==0?.125:.085);}GLD(star(qa-vec3(1.10,-.42,.34),.13));}
#elif ID==SELENE // selene: moon and pearls
 {float line=.62-.70*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));P((smin(hcap(q,line,-.40,.05),longh(q,qa,.08,1.02),.10)-strand(q))*.9,mix(HR,vec3(.46,.34,.80),.35*smoothstep(-.2,-1.1,q.y)),.16);
 vec3 e=q-vec3(-.56,1.02,.52);e.xz=rot(-.45)*e.xz;e.yz=rot(-.35)*e.yz;e.xy=rot(.35)*e.xy;float m=smax(length(e.xy)-.36,-(length(e.xy-vec2(.15,.06))-.29),.02);GLD(smax(m,abs(e.z)-.07,.05));
 e=q-vec3(.46,.98,.60);e.xz=rot(.40)*e.xz;e.yz=rot(-.5)*e.yz;GLD(star(e,.18));DIA(q-vec3(.74,.66,.66),.075);DIA(q-vec3(.10,1.02,.70),.085);{vec3 g=q-vec3(0,.60,.95);SLV(ell(g,vec3(.085,.12,.04)));P(ell(g-vec3(0,0,.03),vec3(.055,.085,.04)),GEMB,.04);}NECK(GEMB,vec3(.55,.30,.90))
 for(int i=0;i<3;i++)PRL(length(qa-vec3(1.12,-.34-.20*float(i),.30))-(.070+.015*float(i)));}
#elif ID==SOLIS||ID==DIYA // solis, diya: a sun behind the head
 {
#if ID==SOLIS
 float N=22.;float line=.56-.35*q.x*q.x;P((hcap(q,line,-.25,.06)-.010*sin(q.x*22.))*.9,HR,.28);GLD(band(q,.44,.050));{vec3 e=q-onband(0.,.52)-vec3(0,.05,.07);e.yz=rot(-.35)*e.yz;GLD(spark(e,.36));DIA(e-vec3(0,0,.07),.13);}GLD(length(qa-vec3(1.04,-.32,.06))-.07);NECK(vec3(1.,.50,.06),vec3(1.,.80,.16))
 {float r3=length(q.xy-vec2(0,-1.60));TWO(body(q,.95),abs(sin(atan(q.x,q.y+1.60)*12.))<.55,vec3(.98,.60,.10),.35);}
#else
 float N=26.;float line=.62-.70*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));P((hcap(q,line,-.25,.05)-strand(q))*.9,HR,.18);P(length(q-vec3(0,-.10,-.75))-.55,HR,.2);
 {float an=atan(q.x,q.z+.11);float st=.30;float id=floor(an/st+.5);if(abs(id)<6.5){vec3 o=onband(id*st,.52);vec3 e=q-o;e.xz=rot(-id*st)*e.xz;e.yz=rot(-.35)*e.yz;float a=atan(e.y,e.x),r=length(e.xy);float big=id==0.?1.:.0;float pe=ell(e-vec3(0,0,.04),vec3(.150,.150,.085)*(1.+.25*big))-.016*cos(a*9.);P(pe*.8,mix(vec3(1.,.46,.05),vec3(1.,.80,.15),mod(abs(id),2.)<.5?.15:.85),.4);P((ell(e-vec3(0,0,.09),vec3(.080,.080,.070))-.010*cos(a*7.+2.))*.8,mod(abs(id),2.)<.5?vec3(1.,.66,.12):vec3(1.,.52,.08),.4);}}
 {vec3 e=qa-vec3(1.07,-.44,.06);e.xz=rot(.5)*e.xz;GLD(length(vec2(length(e.xy)-.175,e.z))-.034);}
 NECK(vec3(1.,.50,.06),GEMR)
 {vec3 e=q-vec3(0,.56,1.02);GLD(ell(e,vec3(.10,.115,.05)));P(ell(e-vec3(0,0,.03),vec3(.058,.070,.05)),GEMR,.05);PRL(length(e-vec3(0,-.135,.02))-.036);}
#endif
 {float R1=1.24,a=atan(q.x,q.y);float id=clamp(floor(a/TAU*N+.5),-N*.28,N*.28);id=floor(id+.5);a=id*TAU/N;vec3 e=q;e.xy=rot(-a)*e.xy;float L=mod(abs(id),2.)<.5?1.70:1.50;GLD(rcone(e,vec3(0,1.16,-.45),vec3(0,L,-.45),ID==SOLIS?.085:.060,.022));
 float ar=length(vec2(length(q.xy)-1.20,q.z+.45))-.045;GLD(q.y>-.3?ar:max(ar,-q.y-.3));}}
#elif ID==RANA // rana: turban, plume, moustache
 {P(hcap(q,.9,-.12,.05),HR,.3);vec3 t=q-vec3(0,.66,-.08);float ax=sqrt(q.x*q.x+.004);float f=(q.y-.62*ax)*7.5;if(q.z<-.2)f=q.y*7.5;float tb=ell(t,vec3(1.20,.72,1.18));tb=smax(tb,-(q.y-.34-.10*q.x*q.x),.10);float w=abs(sin(f));P((tb-.050*w)*.72,mix(vec3(.95,.42,.06),vec3(1.,.66,.14),smoothstep(.2,.9,w)),.40);
 P((ell(q-vec3(.10,1.26,-.10),vec3(.62,.24,.62))-.03*abs(sin(q.x*9.+q.z*4.)))*.75,vec3(1.,.62,.12),.4);
 vec3 j=q-vec3(0,.76,1.10);j.yz=rot(-.25)*j.yz;GLD(ell(j,vec3(.17,.20,.07)));P(ell(j-vec3(0,0,.05),vec3(.095,.115,.06)),GEMR,.05);PRL(length(j-vec3(0,-.25,.0))-.055);
 {vec3 e=j-vec3(0,.16,-.02);float u=sat(e.y/.72);vec3 m=vec3(.22*u*u,.72*u,-.06*u);float th=.105*sin(3.0*pow(u,.55))+.018;P((length((e-m)*vec3(1.,1.,1.7))-th)*.55,mix(vec3(.90,.10,.26),WHT,smoothstep(.25,.0,u)),.35);}
 vec3 s=vec3(sqrt(q.x*q.x+.002),q.yz);float mu=smin(rcone(s,vec3(.06,-.32,1.04),vec3(.36,-.39,.96),.095,.075),rcone(s,vec3(.36,-.39,.96),vec3(.58,-.20,.86),.075,.022),.05);P(mu,HR,.26);GLD(length(qa-vec3(1.04,-.30,.06))-.07);
 for(int i=0;i<2;i++){float R=.50+.12*float(i);vec3 e=q-vec3(0,-1.02-.07*float(i),.04);float a=atan(e.x,e.z);float n=20.;float id=floor(a/TAU*n+.5);float a2=a-id*TAU/n;float r=length(e.xz);PRL(length(vec3(r*sin(a2),e.y+.10*e.z,r*cos(a2)-R))-.062);}}
#elif ID==MIRA // mira: tikka and jhumkas
 {float line=.64-.80*q.x*q.x+.12*smoothstep(.10,.0,abs(q.x));P((smin(hcap(q,line,-.30,.05),longh(q,qa,-.22,1.02),.10)-strand(q))*.9,HR,.16);
 float cp=length((q-vec3(0,.09,-.11))/vec3(1.075,1.05,1.055))-1.;GLD(length(vec2(q.x,cp))-.022+(q.y<.5?1.:0.));GLD(length(vec2(dot(q,vec3(0,.94,-.34))-.44+.16*q.x*q.x,cp))-.020+(q.z<.0?1.:0.));
 {vec3 e=q-vec3(0,.60,.92);GLD(ell(e,vec3(.115,.125,.05)));P(ell(e-vec3(0,0,.03),vec3(.065,.075,.05)),GEMR,.05);PRL(length(e-vec3(0,-.145,.03))-.040);}
 {vec3 e=qa-vec3(1.08,-.48,.10);GLD(jhumka(e));vec3 f=e-vec3(0,-.19,0);float a=atan(f.x,f.z);float i=floor(a/TAU*7.+.5);float a2=a-i*TAU/7.;PRL(length(vec3(length(f.xz)*sin(a2),f.y,length(f.xz)*cos(a2)-.13))-.036);}
 {vec3 e=q-vec3(.115,-.18,1.01);GLD(length(e)-.024);}}
#elif ID==SYLVA // sylva: leaves
 {float line=.52-.26*q.x-.40*q.x*q.x;float s=hcap(q,line,-.35,.06);s=smin(s,ell(q-vec3(.24,.64,.70),vec3(.50,.20,.26)),.10);P((smin(s,longh(q,qa,-.24,1.02),.10)-strand(q))*.9,mix(HR,vec3(.56,.88,.46),.45*smoothstep(-.2,-1.1,q.y)),.20);
 P(band(q,.50,.020),vec3(.46,.28,.14),.4);float an=atan(q.x,q.z+.11);float st=.33;for(int k=0;k<2;k++){float id=floor(an/st)+float(k);float a=id*st;vec3 o=onband(a,.50);vec3 e=q-o;e.xz=rot(-a)*e.xz;float sg=mod(abs(id),2.)<.5?1.:-1.;vec3 f=e-vec3(0,.02,.04);f.xy=rot(-.5*sg)*f.xy;f.yz=rot(-.35)*f.yz;P(smax(ell(f-vec3(0,.12*1.,0),vec3(.095,.185,.040)),-10.,.01),mix(vec3(.40,.78,.26),vec3(.62,.90,.34),smoothstep(.02,.0,abs(f.x))),.3);P(length(e-vec3(.10,-.02,.07))-.045,vec3(1.,.80,.24),.15);}}
#elif ID==VEGA // vega: space helmet
 {P(hcap(q,.46-.10*q.x*q.x,-.30,.06),HR,.35);P(smax(length((q-vec3(0,.09,-.11))/vec3(1.08,1.055,1.06))-1.,abs(q.x)-.10,.03)*.9+(q.y<.52?.3:0.),vec3(.92,.94,.98),.35);
 vec3 c2=q-vec3(0,.03,-.06);float s=abs(length(c2)-1.40)-.055;float op=(ellp(c2.xy-vec2(0,-.02),vec2(1.10,1.00))-1.)*1.0;s=smax(s,-max(op,-(c2.z-.0)),.04);s=smax(s,-(q.y+1.12),.04);P(s*.9,vec3(.95,.96,.99),.18);
 if(c2.z>0.)GLD((length(vec2(op,length(c2)-1.40))-.085)*.85);
 P(ell(qa-vec3(1.42,.02,-.06),vec3(.16,.34,.34)),vec3(.30,.50,.86),.2);P(ell(qa-vec3(1.55,.02,-.06),vec3(.07,.18,.18)),vec3(1.,.72,.20),.2);{vec3 g=c2;g.y-=1.38;GLD(ell(g,vec3(.20,.09,.20)));}}
#elif ID==FROST // frost: ice crown
 {float line=.64-.75*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));P((smin(hcap(q,line,-.40,.05),longh(q,qa,.08,1.02),.10)-strand(q))*.9,mix(HR,vec3(.48,.74,.98),.6*smoothstep(-.1,-1.1,q.y)),.16);SLV(band(q,.46,.030));
 for(int i=-3;i<=3;i++){float a=.30*float(i);float H=i==0?.46:(abs(float(i))<1.5?.34:abs(float(i))<2.5?.26:.18);vec3 e=q-onband(a,.50)-vec3(0,.02,.03);e.xz=rot(-a)*e.xz;e.xy=rot(-.20*float(i))*e.xy;e.yz=rot(-.10)*e.yz;e.y-=H*.55;vec3 u=abs(e)/vec3(.095,H*.70,.080);float o=(u.x+u.y+u.z-1.)*.055;P(o,mix(vec3(.48,.80,1.),vec3(.88,.97,1.),smoothstep(-.1,.25,e.y)),.04);}
 {vec3 e=q-onband(0.,.46)-vec3(0,0,.06);P(length(e)-.075,vec3(.20,.56,1.),.04);}{vec3 e=qa-vec3(1.12,-.46,.32);vec3 u=abs(e)/vec3(.075,.17,.075);P((u.x+u.y+u.z-1.)*.05,vec3(.55,.84,1.),.04);}}
#elif ID==EMBER // ember: hair of fire
 {float line=.60-.70*q.x*q.x+.10*smoothstep(.10,.0,abs(q.x));float s=hcap(q,line,-.40,.05);s=smin(s,longh(q,qa,.08,.98),.06);
 for(int i=0;i<7;i++){float t=float(i)-3.;float a=.40*t;float L=1.66-.10*abs(t)+(mod(float(i),2.)<.5?-.14:.0);vec3 b0=vec3(sin(a)*.74,cos(a)*.72+.10,-.10),b1=vec3(sin(a)*L*.80+.05*sign(t+.01),cos(a)*L*.74+.26,-.04),b2=vec3(sin(a)*L*.90-.06*t*.3,cos(a)*L*.90+.28,.0);float f=smin(rcone(q,b0,b1,.27,.13),rcone(q,b1,b2,.13,.02),.08);s=smin(s,f,.09);}
 float g=length((q-vec3(0,.10,0)).xy);vec3 fc=mix(HR,vec3(1.,.55,.08),smoothstep(1.02,1.35,g)*step(0.,q.y));fc=mix(fc,vec3(1.,.88,.30),smoothstep(1.35,1.68,g)*step(0.,q.y));fc=mix(fc,vec3(1.,.55,.10),.8*smoothstep(-.4,-1.1,q.y));P((s-.6*strand(q))*.88,fc,.22);GLD(band(q,.44,.050));for(int i=-2;i<=2;i++){float a=.40*float(i),k=i==0?1.35:1.;vec3 e=q-onband(a,.46)-vec3(0,.02,.05);e.xz=rot(-a)*e.xz;e.yz=rot(-.25)*e.yz;GLD(drop(e,.30*k));P(drop(e-vec3(0,-.01,.07*k),.19*k),i==0?vec3(.95,.06,.10):vec3(1.,.42,.05),.04);}
 NECK(GEMR,vec3(1.,.46,.05)){vec3 e=qa-vec3(1.12,-.44,.32);GLD(length(e)-.055);P(drop(e-vec3(0,-.20,0),.17),GEMR,.05);}}
#endif
 }
#endif
 return d*Sc*min(1.,min(HS.x,min(HS.y,HS.z))*1.05);
}
vec3 nrm(vec3 p){int m;const vec2 e=vec2(1,-1)*.0012;return normalize(e.xyy*map(p+e.xyy,m)+e.yyx*map(p+e.yyx,m)+e.yxy*map(p+e.yxy,m)+e.xxx*map(p+e.xxx,m));}

const vec3 KEY=normalize(vec3(-.52,.72,.72));
vec3 env(vec3 d,bool sp){
 vec3 c=mix(vec3(.40,.36,.42),vec3(.92,.95,1.05),smoothstep(-.7,.9,d.y))*.80;
 c+=vec3(1.,.93,.86)*3.2*smoothstep(.80,.93,dot(d,normalize(vec3(.88,.18,-.42))));
 c+=vec3(.62,.76,1.)*1.8*smoothstep(.80,.95,dot(d,normalize(vec3(-.92,-.05,-.40))));
 if(sp){c+=vec3(1.,.97,.92)*.75*smoothstep(.35,1.,dot(d,normalize(vec3(.15,.10,1.))));vec3 u=normalize(cross(vec3(0,1,0),KEY)),v=cross(KEY,u);float z=dot(d,KEY);if(z>0.){vec2 q=vec2(dot(d,u),dot(d,v))/z;float b=max(abs(q.x)-.30,abs(q.y)-.34);c+=vec3(1.,.98,.95)*8.*smoothstep(.10,-.04,b);}}
 return c;}

float march(vec3 ro,vec3 rd,float tm,out int m){float t=0.;m=-1;for(int i=0;i<110;i++){vec3 p=ro+rd*t;int k;float d=map(p,k);if(d<.0009){m=k;return t;}t+=d*.92;if(t>tm)break;}return -1.;}

vec3 cosdir(vec3 n){float a=TAU*rnd(),z=2.*rnd()-1.;float s=sqrt(max(0.,1.-z*z));return normalize(n*1.0005+vec3(s*cos(a),s*sin(a),z));}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}

void main(){
 rs=uSeed*719393u+uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u;rnd();rnd();setPose(0.);
 vec2 px=(gl_FragCoord.xy+vec2(rnd()+rnd()-1.,rnd()+rnd()-1.)*.75)/uRes*2.-1.;
 vec3 ro=vec3(0,.10,7.),rd=normalize(vec3(px*uHalf,0)-ro);
 {float b=dot(ro,rd),c=dot(ro,ro)-6.4;float h=b*b-c;if(h<0.){o=vec4(0);return;}ro+=rd*(-b-sqrt(h));}
 vec3 thr=vec3(1),col=vec3(0);bool sp=true;float alpha=0.;
 for(int b=0;b<4;b++){
  int m;float t=march(ro,rd,6.,m);
  if(t<0.){if(b==0){o=vec4(0);return;}col+=thr*env(rd,sp);break;}
  alpha=1.;vec3 p=ro+rd*t;map(p,m);vec3 c0=gC;float r2=gR,em=gE;int mt=gM;vec3 n=nrm(p);if(dot(n,rd)>0.)n=normalize(n-rd*dot(n,rd)*1.02);
  vec3 al=lin(clamp(c0,0.,1.));
  if(mt==2){col+=thr*al*1.25;break;}
  float nv=max(dot(n,-rd),0.);
  if(mt==1){thr*=al+(1.-al)*pow(1.-nv,5.);rd=normalize(reflect(rd,n)+r2*r2*3.*cosdir(n)*rnd());if(dot(rd,n)<0.)rd=reflect(rd,n);ro=p+n*.004;sp=true;continue;}
  if(em>0.){col+=thr*vec3(1.1)*em;thr*=1.-em*.9;}
  float fr=.04+.96*pow(1.-nv,5.);if(r2>.25)fr*=.55;
  float pk=clamp(fr,.10,.85);
  if(rnd()<pk){thr*=fr/pk;vec3 h=reflect(rd,n);rd=normalize(h+r2*r2*4.*(cosdir(h)-h)*.5);if(dot(rd,n)<0.)rd=h;ro=p+n*.004;sp=true;}
  else{thr*=al*(1.-fr)/(1.-pk);
   vec3 L=normalize(KEY+.24*(vec3(rnd(),rnd(),rnd())*2.-1.));float nl=dot(n,L);int k;float sss=.55;
   float w=mix(max(nl,0.),max((nl+.35)/1.35,0.),sss);
   if(w>0.){float vis=1.;vec3 so=p+n*.012;if(nl>-.05){float ts=march(so,L,4.,k);vis=ts<0.?1.:0.;}else vis=sss;
    vec3 tint=mix(vec3(1),mix(vec3(1.,.74,.62),vec3(1),smoothstep(-.1,.55,nl)),sss*.7);
    col+=thr*w*tint*mix(vec3(.10,.07,.06),vec3(1),vis)*vec3(1.,.975,.94)*1.55;}
   rd=cosdir(n);ro=p+n*.004;sp=false;}
  if(b>1){float s=max(thr.x,max(thr.y,thr.z));if(rnd()>s)break;thr/=max(s,.05);}
 }
 o=vec4(min(col,vec3(12.)),alpha);
}
