precision highp float; precision highp int;
uniform float uPhase,uShut,uHalf; uniform vec2 uRes; uniform uint uSeed; uniform vec2 uYaw;
out vec4 o;
#define PI 3.14159265
#define TAU 6.2831853
// ---- materials
#define SKIN 0
#define INK 1
#define TEETH 2
#define MOUTH 3
#define TONGUE 4
#define WATER 5
#define RED 6
#define HAT 7
#define GOLD 8
#define EYE 9
#define LENS 10
#define FLAME 11
#define DIE 12
#define PUFF 13
#define BLUE 14
#define GREEN 15
#define PUPPY 16
#define SPIRAL 17
#define HORN 18
#define BROW 19
#define SLEEVE 20
#define YEL 21
#define FRAME 22
#define PIP 23

#if ID==11
#define WOP .34
#else
#define WOP .60
#endif
uint rs;
float rnd(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; w=(w>>22u)^w; return float(w)/4294967296.; }

mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float dot2(vec2 v){return dot(v,v);}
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
float heart2(vec2 p){p.x=abs(p.x);if(p.y+p.x>1.)return sqrt(dot2(p-vec2(.25,.75)))-.353553;return sqrt(min(dot2(p-vec2(0,1)),dot2(p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y);}
float heart(vec3 p,float s){p/=s;float d=heart2(p.xy*.62+vec2(0,.56))/.62;return (length(vec2(max(d+.34,0.),p.z*1.05))-.34)*s*.9;}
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

// ---- pose, worked out once per sample
float T; mat3 Rm; vec3 Off; float Sc; vec2 Sq;
vec2 gUV; bool noWater;
float A,B,C,D0,E0;   // per-emoji motion values

float pulse(float t,float a,float b){return smoothstep(a,mix(a,b,.35),t)*(1.-smoothstep(mix(a,b,.55),b,t));}
float bounceOut(float t){t=clamp(t,0.,1.);if(t<.3636)return 7.5625*t*t;if(t<.7272){t-=.5454;return 7.5625*t*t+.75;}if(t<.909){t-=.8181;return 7.5625*t*t+.9375;}t-=.9545;return 7.5625*t*t+.984;}

void setPose(float t){
 T=t;float s=sin(TAU*t),c=cos(TAU*t);
 vec3 r=vec3(0);Off=vec3(0);Sc=1.;Sq=vec2(1);A=B=C=D0=E0=0.;
#if ID==0
 A=.5+.5*sin(TAU*4.*t-1.2);r=vec3(-.16-.10*A,.16*s,.10*s);Off.y=.05*A;Sq.y=1.+.03*A;Sc=.97;
#elif ID==1
 A=.5+.5*sin(TAU*3.*t);r=vec3(.05-.08*A,.07*sin(TAU*2.*t),.05*s);Off.y=.02*A;Sq.y=1.+.025*A;Sc=.97;
#elif ID==2
 A=sin(TAU*3.*t);r=vec3(.02,.24*s-.10,-.17-.09*s);Sc=.98;B=.5+.5*sin(TAU*3.*t+.8);Off.y=.04+.02*B;
#elif ID==3
 A=sin(TAU*8.*t);r=vec3(.14,.035*A,.02*A);Off.x=.018*A;Sc=.86;B=.5+.5*sin(TAU*2.*t);Off.y=-.03;
#elif ID==4
 A=.5+.5*sin(TAU*t-PI*.5);A=smoothstep(0.,.55,t)*(1.-smoothstep(.86,1.,t));A=.35+.65*A;r=vec3(-.08-.10*A,.05*s,.03*sin(TAU*6.*t)*A);Off.y=.04*A;Sq.y=1.+.05*A;Sc=.96;
#elif ID==5
 A=abs(sin(TAU*1.*t));r=vec3(-.04,.22*s,.14*s);Off.y=-.30+.11*A;Sq.y=1.-.05*(1.-A);Sc=.77;B=.5+.5*sin(TAU*2.*t);
#elif ID==6
 A=s;float k=pulse(t,.05,.55);r=vec3(.06-.18*k,-.32+.18*k,-.05+.16*k-.06*pulse(t,.45,.9));Off=vec3(.04,-.10+.14*k,0);Sc=1.14+.08*k;
#elif ID==7
 r=vec3(.34+.03*s,.42*s,.08*c-.05);Off.y=-.10+.05*abs(s);Sc=1.13;
#elif ID==8
 A=sin(TAU*11.*t);r=vec3(.07,.16*sin(TAU*t)+.012*A,.03*s);Off.x=.014*A;Sc=.96;B=abs(sin(TAU*9.*t));C=t;
#elif ID==9
 A=.5-.5*c;r=vec3(-.17-.10*A,.10*s,.16+.05*s);Off.y=.02+.03*A;Sc=.98;B=sin(TAU*7.*t);
#elif ID==10
 {float up=smoothstep(.08,.22,t)*(1.-smoothstep(.40,.40001,t));float fall=t<.40?1.:1.-bounceOut((t-.40)/.30);A=.40*smoothstep(.08,.24,t)*fall;if(t<.08)A=0.;
 float k=pulse(t,.52,.98);r=vec3(.02+.13*k,.20*sin(TAU*t+.6)-.06,-.10);Sc=.98;B=A/.40;C=t;}
#elif ID==11
 A=.5-.5*c;r=vec3(.12+.07*A,-.14,-.20+.05*A);Off=vec3(-.10,-.13+.03*A,0);Sc=.86;Sq.y=1.+.03*A;
#elif ID==12
 A=pow(.5+.5*sin(TAU*2.*t-.6),2.);r=vec3(-.05,.16*s,.10*s);Off.y=.03*A-.06;Sc=.90;B=t;
#elif ID==13
 A=.5+.5*sin(TAU*4.*t);r=vec3(.20-.05*A,.22*s,.10*s);Off.y=-.13+.035*A;Sc=.88;B=.5+.5*sin(TAU*2.*t);
#elif ID==14
 A=t;r=vec3(.13*c,.13*s,.13*s);Off=vec3(.05*s,-.10+.02*c,0);Sc=.85;
#elif ID==15
 {A=smoothstep(.06,.72,t)*(1.-smoothstep(.86,.98,t));r=vec3(-.13*sin(PI*A),.10-.22*A,.09*sin(PI*A)-.04);Off.y=.02*sin(PI*A);Sc=.98;}
#elif ID==16
 r=vec3(0,.12*s,.05*s);Off.y=-.13;Sc=1.05+.02*sin(TAU*2.*t);
#elif ID==17
 {float k=clamp((t-.03)/.59,0.,1.);float e=1.-pow(1.-k,2.2);float hop=(t<.03)?0.:(t<.42)?4.*((t-.03)/.39)*(1.-(t-.03)/.39):(t<.62?.35*4.*((t-.42)/.2)*(1.-(t-.42)/.2):0.);
 A=e;float land=pulse(t,.60,.78)*.0+exp(-pow((t-.44)/.03,2.))*.10+exp(-pow((t-.64)/.03,2.))*.05;r=vec3(.30,-.42,.0);Off=vec3(0,-.16+.30*hop,0);Sc=.96;Sq=vec2(1.+land*.5,1.-land);B=smoothstep(.62,.72,t)*(1.-smoothstep(.93,1.,t));C=t;}
#endif
 r.xy+=uYaw;
 mat3 X=mat3(1,0,0, 0,cos(r.x),-sin(r.x), 0,sin(r.x),cos(r.x));
 mat3 Y=mat3(cos(r.y),0,sin(r.y), 0,1,0, -sin(r.y),0,cos(r.y));
 mat3 Z=mat3(cos(r.z),-sin(r.z),0, sin(r.z),cos(r.z),0, 0,0,1);
 Rm=X*Y*Z;
}

#define U(dd,mm) {float _d=(dd); if(_d<d){d=_d;m=mm;}}

float brow(vec3 q,float x,float y,float ang,float len,float th,float cur){vec3 l=bend(at(q,x,y));l.xy=rot(ang)*l.xy;l.y+=cur*l.x*l.x;float k=clamp(l.x,-len,len);float tp=1.-.35*abs(k)/len;return (length(vec3(l.x-k,l.y,l.z*1.1))-th*tp)*.9;}
float closed(vec3 q,float x,float y,float ang,float ap,float ra,float th,float flip){vec3 l=bend(at(q,x,y));l.xy=rot(ang)*l.xy;l.y*=flip;return (length(vec2(hill(l.xy,ap,ra),l.z))-th)*.95;}
// open mouth, half-ellipse with the corners turned up
float dMouth(vec2 p,float w,float h,float k){p.y-=k*p.x*p.x;return smax(p.y,ell2(p,vec2(w,h)),.07);}

float headWith(vec3 q,float m2,float dz,vec3 l,inout int m){
 // press the mouth into the head, with a soft lip round it
 float h=length(q)-1.;
 h-=.030*exp(-pow((m2-.02)/.07,2.))*smoothstep(-.5,.0,l.z+.3);
 float cut=smax(m2,abs(l.z+.12)-.42,.03);
 float s=smax(h,-cut,.035);
 m=(-cut>h-.012&&length(q)<.985)?MOUTH:SKIN;
 return s;}

void whiteEye(vec3 q,float x,float y,vec2 r,vec2 look,float pr,inout float d,inout int m){
 vec3 l=at(q,x,y);float e=ell(l+vec3(0,0,.05),vec3(r,.17));if(e<d){d=e;m=EYE;gUV=(l.xy/r-look)/pr;}
}

float map(vec3 p,out int m){
 p-=Off; p=Rm*p; p/=Sc; p/=vec3(Sq.x,Sq.y,Sq.x);
 vec3 q=p; float d=1e5; m=SKIN; float t=T;
 vec3 qa=vec3(abs(q.x),q.yz);
#if ID==0 // ---- laughing
 {float op=.40+.13*A;vec3 l=at(q,0.,-.16);float m2=dMouth(l.xy,.60,op+.10,.18);int mm;
 float h=headWith(q,m2,0.,l,mm);h=smin(h,length(qa-vec3(.60,-.02,.66))-.24,.22);U(h,mm);
 float sh=abs(length(q)-.90)-.045;U(smax(smax(m2+.015,-(l.y-.18*l.x*l.x+.15),.05),sh,.03),TEETH);
 U(ell(l-vec3(0,-op*.92,-.22),vec3(.34,.20,.24)),TONGUE);
 U(closed(qa,.36,.27,-.10,1.15,.19,.052,1.),INK);
 U(brow(qa,.38,.60,-.28,.13,.045,1.2),BROW);
 float f=fract(t*2.);if(!noWater){vec3 w=at(qa,.72,.10-.12*f);w.xy=rot(.85)*w.xy;U(drop(w-vec3(0,0,.07),.52*(sin(PI*clamp(f,.02,.98)))),WATER);}}
#elif ID==1 // ---- crying
 {vec3 l=at(q,0.,-.34);vec2 mp=l.xy;mp.y=-mp.y;mp.x+=.010*sin(TAU*6.*t);float m2=dMouth(mp-vec2(0,.20),.30+.03*A,.40+.10*A,.35);int mm;
 float h=headWith(q,m2,0.,l,mm);U(h,mm);
 float sh=abs(length(q)-.90)-.045;U(smax(smax(m2+.015,-(l.y-.13-.05*A),.05),sh,.03),TEETH);
 U(ell(l-vec3(0,-.20,-.22),vec3(.24,.14,.22)),TONGUE);
 U(closed(qa,.41,.20,-.16,1.05,.20,.052,-1.),INK);
 U(brow(qa,.40,.52,-.46,.18,.052,.9),BROW);
 if(!noWater){vec3 w=bend(at(qa,.50,-.02));float y=w.y;w.x-=.13*smoothstep(.0,-.75,y);float wd=.115+.012*sin(y*13.+TAU*3.*t)+.02*smoothstep(-.3,-.72,y);
 float st=length(vec2(max(abs(w.x)-wd*.62,0.),w.z*.95))-wd*.66;st=smax(st,y-.10,.12);st=smax(st,-(y+.74),.22);U(st*.72,WATER);
 float f=fract(t*3.);U(drop(q-vec3(.54+.08*f,-.80-.44*f,.50),.20*(1.-f*.6)),WATER);f=fract(t*3.+.5);U(drop(q-vec3(-.54-.08*f,-.80-.44*f,.50),.20*(1.-f*.6)),WATER);}}
#elif ID==2 // ---- teasing
 {vec3 l=at(q,0.,-.18);float m2=dMouth(l.xy,.50,.42,.24);int mm;float h=headWith(q,m2,0.,l,mm);h=smin(h,length(qa-vec3(.58,-.04,.68))-.23,.22);U(h,mm);
 float sh=abs(length(q)-.90)-.045;U(smax(smax(m2+.015,-(l.y-.24*l.x*l.x+.12),.05),sh,.03),TEETH);
 vec3 g=l-vec3(.10,-.24,-.05);float wag=.13*A;g.x-=wag*smoothstep(.05,-.55,g.y);float cr=.035*exp(-pow(g.x/.045,2.));
 float tg=rcone(g*vec3(1,1,1.7),vec3(0,.02,-.28),vec3(.02,-.40-.05*B,.40),.19,.22);U((tg+cr)*.55,TONGUE);
 whiteEye(q,-.37,.26,vec2(.26,.29),vec2(.05,-.02),.42,d,m);
 U(closed(q,.38,.24,-.12,1.0,.20,.055,1.),INK);
 U(brow(q,-.38,.66+.03*B,.10,.16,.05,1.4),BROW);U(brow(q,.39,.50,-.22,.16,.05,.8),BROW);}
#elif ID==3 // ---- angry
 {vec3 l=at(q,0.,-.40);vec2 mp=l.xy;mp.y+=.55*mp.x*mp.x;float m2=rbox2(mp,vec2(.40,.17+.012*A),.13);int mm;float h=headWith(q,m2,0.,l,mm);
 float br=length(vec3(q.x*.55,q.y-.42,q.z-.78))-.22;h=smin(h,br,.18);U(h,mm);
 float sh=abs(length(q)-.93)-.05;float te=smax(m2+.012,sh,.03);float gx=abs(fract(mp.x/.155+.5)-.5)*.155;float gr=min(gx,abs(mp.y));te+=.030*(1.-smoothstep(0.,.030,gr));U(te*.8,TEETH);
 whiteEye(q,-.35,.10,vec2(.205,.20),vec2(.22,-.10),.34,d,m);whiteEye(q,.35,.10,vec2(.205,.20),vec2(-.22,-.10),.34,d,m);
 {vec3 b=bend(at(qa,.35,.29));b.xy=rot(.50)*b.xy;float k=clamp(b.x,-.27,.27);U((length(vec3(b.x-k,(b.y)*.85,b.z*.75-.02))-.095*(1.-.25*k/.27))*.85,BROW);}
 for(int i=0;i<3;i++){float f=fract(t*2.+float(i)/3.);float r=.17*sin(PI*min(f*1.15,1.))+.001;vec3 c=vec3(1.02+.46*f,.26+.30*f*f+.05*float(i-1),.05);U(length(qa-c)-r,PUFF);U(length(qa-c-vec3(.08,-.09,.05))-r*.7,PUFF);}}
#elif ID==4 // ---- shocked
 {vec3 l=at(q,0.,-.44);float m2=ell2(l.xy,vec2(.17+.07*A,.15+.17*A));int mm;float h=headWith(q,m2,0.,l,mm);U(h,mm);
 U(ell(l-vec3(0,-.17-.12*A,-.26),vec3(.17,.10,.18)),TONGUE);
 float w=.25+.06*A;whiteEye(q,-.37,.20,vec2(w,w*1.13),vec2(0,-.02),.36-.12*A,d,m);whiteEye(q,.37,.20,vec2(w,w*1.13),vec2(0,-.02),.36-.12*A,d,m);
 U(brow(qa,.38,.62+.10*A,.18,.17,.05,1.6),BROW);}
#elif ID==5 // ---- party
 {vec3 l=at(q,0.,-.18);float op=.36+.10*B;float m2=dMouth(l.xy,.52,op+.08,.20);int mm;float h=headWith(q,m2,0.,l,mm);h=smin(h,length(qa-vec3(.60,-.04,.66))-.24,.22);U(h,mm);
 float sh=abs(length(q)-.90)-.045;U(smax(smax(m2+.015,-(l.y-.20*l.x*l.x+.14),.05),sh,.03),TEETH);U(ell(l-vec3(0,-op*.92,-.22),vec3(.30,.18,.24)),TONGUE);
 U(closed(qa,.37,.24,-.10,1.15,.19,.055,1.),INK);
 vec3 c=q-vec3(.08,.72,.05);c.xy=rot(.10)*c.xy;float y=clamp(c.y/1.02,0.,1.);float co=max((length(c.xz)-.56*(1.-y)-.02)*.86,max(-c.y,c.y-1.02));U(co,HAT);
 float an=atan(c.x,c.z);U(length(vec2(length(c.xz)-.565,c.y-.02))-.072,YEL);
 U((length(c-vec3(0,1.05,0))-.18-.016*sin(c.x*38.)*sin(c.y*38.)*sin(c.z*38.))*.7,RED);
 for(int i=0;i<12;i++){float fi=float(i);float f=fract(t+fi*.381);float a=fi*2.399;vec3 cc=vec3(1.38*sin(a)*(.72+.28*fract(fi*.7)),1.75-3.1*f,.25+.75*abs(cos(a)));if(abs(cc.x)<.95)cc.z=-.9-.3*abs(cos(a));vec3 g=q-cc;float bd=length(g)-.16;if(bd<d){g.xy=rot(fi+TAU*f*(1.+mod(fi,2.)))*g.xy;g.yz=rot(fi*2.+TAU*f*2.)*g.yz;float s=smoothstep(0.,.1,f)*(1.-smoothstep(.9,1.,f));float bx=rbox(g,vec3(.10,.065,.018)*max(s,.05),.012*max(s,.05));int cm=(i%4==0)?RED:(i%4==1)?BLUE:(i%4==2)?GREEN:YEL;U(bx,cm);}}}
#elif ID==6 // ---- thumbs up
 {float h=rbox(q-vec3(-.10,-.28,-.06),vec3(.42,.46,.27),.22);
 float f=1e5;for(int i=0;i<4;i++){float y=.10-.235*float(i);float ln=.42-.035*abs(float(i)-1.);vec3 a=vec3(-.02,y,.22),b=vec3(ln,y-.01,.17);float g=cap(q,a,b,.142);g=smin(g,cap(q,b,vec3(ln-.02,y-.01,-.12),.14),.05);f=smin(f,g,.028);}
 h=smin(h,f,.05);
 float th=rcone(q,vec3(-.26,-.05,.12),vec3(-.14,.42,.10),.25,.19);th=smin(th,rcone(q,vec3(-.14,.42,.10),vec3(-.02,.86,.02),.185,.165),.06);h=smin(h,th,.07);
 vec3 nl=q-vec3(.02,.93,-.10);
 U(h,SKIN);
 float cf=rbox(q-vec3(-.72,-.30,-.06),vec3(.20,.50,.34),.13);U(cf,SLEEVE);U(rbox(q-vec3(-.55,-.30,-.06),vec3(.075,.53,.37),.07),TEETH);}
#elif ID==7 // ---- crown
 {float an=atan(q.x,q.z);float r=length(q.xz);float n=5.;float k=abs(fract(an/TAU*n+.5)-.5)*2.;// 0 at a peak
 float rr=.80+.10*smoothstep(-.4,.7,q.y);float top=.52-.70*pow(k,.85);
 float sh=abs(r-rr)-.045;float b=smax(smax(sh,q.y-top,.05),-(q.y+.55),.05)*.55;U(b,GOLD);
 U(length(vec2(r-.81,q.y+.50))-.085,GOLD);U(length(vec2(r-.82,q.y+.12))-.050,GOLD);
 float ia=floor(an/TAU*n+.5);float af=an-ia*TAU/n;vec3 g=vec3(r*sin(af),q.y,r*cos(af));
 U(length(g-vec3(0,.60,.90))-.125,GOLD);
 {float e=ell(g-vec3(0,-.31,.85),vec3(.13,.115,.09));int gi=int(mod(ia+10.,5.));U(e,gi==0?RED:gi==1?BLUE:gi==2?GREEN:gi==3?GREEN:BLUE);}
 float cu=ell(q-vec3(0,-.28,0),vec3(.73,.60,.73));U(max(cu,-(q.y+.5)),HORN);}
#elif ID==8 // ---- worried
 {vec3 l=at(q,0.,-.42);vec2 mp=l.xy;mp.y+=.028*sin(mp.x*15.)+.55*mp.x*mp.x;float gap=.035*B;float m2=rbox2(mp,vec2(.40,.155+gap*.6),.12);int mm;float h=headWith(q,m2,0.,l,mm);U(h,mm);
 float sh=abs(length(q)-.93)-.05;float te=smax(m2+.012,sh,.03);float gx=abs(fract(mp.x/.15+.5)-.5)*.15;float gy=max(abs(mp.y)-gap,0.);float gr=min(gx,gy);te+=.030*(1.-smoothstep(0.,.030,gr));if(abs(mp.y)<gap)te=max(te,.02);U(te*.75,TEETH);
 float lk=.30*sin(TAU*t);whiteEye(q,-.36,.14,vec2(.235,.265),vec2(lk,.0),.34,d,m);whiteEye(q,.36,.14,vec2(.235,.265),vec2(lk,.0),.34,d,m);
 U(brow(qa,.38,.56,-.52,.18,.056,.7),BROW);
 if(!noWater){float f=fract(t);float s=smoothstep(0.,.15,f)*(1.-smoothstep(.85,1.,f));vec3 w=at(q,.68,.56-.42*f*f);U(drop(w-vec3(0,0,.09),.50*max(s,.02)),WATER);
 f=fract(t+.55);s=smoothstep(0.,.15,f)*(1.-smoothstep(.85,1.,f));w=at(q,-.76,.42-.42*f*f);U(drop(w-vec3(0,0,.07),.38*max(s,.02)),WATER);}}
#elif ID==9 // ---- please
 {float h=length(q)-1.;h=smin(h,length(qa-vec3(.62,-.24,.62))-.22,.2);U(h,SKIN);
 {vec3 l=at(qa,.385,.04);float e=ell(l+vec3(0,0,.05),vec3(.305,.335,.20));if(e<d){d=e;m=PUPPY;vec3 l2=at(q,q.x>0.?.385:-.385,.04);gUV=l2.xy/vec2(.305,.335);}}
 U(brow(qa,.36,.58+.02*A,-.48,.17,.052,1.0),BROW);
 {vec3 l=bend(at(q,.006*B,-.45));U((length(vec2(hill(l.xy,.95,.15),l.z))-.045)*.9,INK);}
 if(!noWater){vec3 w=at(q,.62,-.22-.03*A);U(drop(w-vec3(0,0,.05),.30+.04*A),WATER);w=at(q,-.62,-.22-.03*A);U(drop(w-vec3(0,0,.05),.30+.04*A),WATER);}}
#elif ID==10 // ---- cool
 {vec3 l=at(q,.08,-.42);l.xy=rot(.12)*l.xy;float m2=dMouth(l.xy-vec2(0,.05),.34,.16,.55);int mm;float h=headWith(q,m2,0.,l,mm);h=smin(h,length(q-vec3(.52,-.18,.70))-.22,.22);U(h,mm);
 float sh=abs(length(q)-.93)-.05;float te=smax(m2+.012,sh,.03);U(te,TEETH);
 vec3 e=at(qa,.36,.16);U(ell(e+vec3(0,0,.02),vec3(.10,.14*(1.-.6*0.),.07)),INK);
 U(brow(q,.38,.62+.14*B,-.05,.17,.05,1.4),BROW);U(brow(q,-.38,.60,.05,.17,.05,1.2),BROW);
 vec3 g=q-vec3(0,.17+A,0);g.yz=rot(-.5*A)*g.yz;vec3 ga=vec3(abs(g.x),g.yz);
 vec3 k=ga-vec3(.41,-.01,.99);k.xz=rot(-.36)*k.xz;vec2 ls=k.xy;ls.y+=.02;float w=.335+.05*smoothstep(-.3,.25,ls.y);float l2=rbox2(ls,vec2(w,.27),.17);
 float le=smax(l2+.03,abs(k.z+.35*dot(k.xy,k.xy)*.5)-.045,.03);U(le,LENS);
 float fr=length(vec2(l2+.015,k.z+.17*dot(k.xy,k.xy)))-.036;U(fr,FRAME);
 U(cap(ga,vec3(0,.12,1.12),vec3(.12,.11,1.10),.042),FRAME);
 U(cap(ga,vec3(.76,.12,.86),vec3(1.04,.10,.10),.042),FRAME);}
#elif ID==11 // ---- sleepy
 {vec3 l=at(q,.02,-.42);float m2=ell2(l.xy,vec2(.13+.03*A,.07+.11*A));int mm;float h=headWith(q,m2,0.,l,mm);U(h,mm);
 U(closed(qa,.38,.02,.10,1.05,.21,.052,-1.),INK);U(brow(qa,.38,.40+.05*A,-.20,.16,.05,1.),BROW);
 if(!noWater){float r=.09+.25*A;vec3 b=at(q,.06,-.16)-vec3(.03+r*.55,-.03,r*.80);U(length(b)-r,WATER);}
 for(int i=0;i<2;i++){float f=fract(t+.62+float(i)/2.);float s=.27*(.50+.70*f)*smoothstep(0.,.18,f)*(1.-smoothstep(.80,1.,f))+.002;vec3 z=q-vec3(.60+.66*f+.05*sin(TAU*f),.60+.92*f,.55);float bd=length(z)-s*1.6;if(bd<d){z=transpose(Rm)*z;z/=s;z.xy=rot(.15)*z.xy;float zz=min(min(cap(z,vec3(-.62,.75,0),vec3(.62,.75,0),.27),cap(z,vec3(-.62,-.75,0),vec3(.62,-.75,0),.27)),cap(z,vec3(.62,.75,0),vec3(-.62,-.75,0),.27));U(zz*s,BLUE);}}}
#elif ID==12 // ---- love
 {vec3 l=at(q,0.,-.24);float m2=dMouth(l.xy,.50,.40+.04*A,.22);int mm;float h=headWith(q,m2,0.,l,mm);h=smin(h,length(qa-vec3(.62,-.12,.64))-.24,.22);U(h,mm);
 float sh=abs(length(q)-.90)-.045;U(smax(smax(m2+.015,-(l.y-.22*l.x*l.x+.12),.05),sh,.03),TEETH);U(ell(l-vec3(0,-.36,-.22),vec3(.29,.17,.24)),TONGUE);
 vec3 e=at(qa,.40,.26);e.xy=rot(.12)*e.xy;U(heart(e-vec3(0,0,.03),.345*(1.+.16*A)),RED);
 for(int i=0;i<3;i++){float fi=float(i);float f=fract(B+fi/3.);float s=.20*smoothstep(0.,.2,f)*(1.-smoothstep(.75,1.,f))+.002;float sx=(i==1)?-1.:1.;vec3 z=q-vec3(sx*(1.02+.16*sin(TAU*f+fi))-(i==2?.32:0.),-.10+1.35*f,.35);float bd=length(z)-s*1.2;if(bd<d){z=transpose(Rm)*z;z.xy=rot(.25*sin(TAU*f))*z.xy;U(heart(z,s),RED);}}}
#elif ID==13 // ---- sneaky
 {vec3 l=at(q,0.,-.26);float m2=dMouth(l.xy,.56,.24+.05*A,.42);int mm;float h=headWith(q,m2,0.,l,mm);h=smin(h,length(qa-vec3(.62,-.06,.66))-.23,.22);
 U(h,mm);
 float sh=abs(length(q)-.92)-.05;vec2 mp=l.xy;mp.y-=.42*mp.x*mp.x;float te=smax(m2+.012,sh,.03);float gx=abs(fract(mp.x/.16+.5)-.5)*.16;te+=.026*(1.-smoothstep(0.,.028,min(gx,abs(mp.y+.115))));U(te*.8,TEETH);
 vec3 hq=qa-vec3(.50,.74,.10);float hn=1e5;vec3 pr=vec3(0);float r0=.21;for(int i=1;i<=5;i++){float f=float(i)/5.;vec3 c=vec3(.34*sin(f*1.5),.62*f,.12*f);float r1=mix(.21,.025,f);hn=smin(hn,rcone(hq,pr,c,r0,r1),.02);pr=c;r0=r1;}U(hn*.9,HORN);
 whiteEye(q,-.36,.13,vec2(.215,.20),vec2(.18,.0),.40,d,m);whiteEye(q,.36,.13,vec2(.215,.20),vec2(-.18,.0),.40,d,m);
 {vec3 e=at(qa,.36,.13);float lid=ell(e+vec3(0,0,.05),vec3(.245,.232,.205));lid=smax(lid,-(e.y-.055-.42*e.x-.03*B),.02);U(lid,SKIN);}
 U(brow(qa,.36,.345+.05*B,.50,.22,.075,-.3),BROW);}
#elif ID==14 // ---- dizzy
 {vec3 l=at(q,0.,-.42);vec2 mp=l.xy;mp.y+=.055*sin(mp.x*14.+TAU*t);float m2=rbox2(mp,vec2(.30,.075),.07);int mm;float h=headWith(q,m2,0.,l,mm);U(h,mm);
 {vec3 e=at(qa,.38,.14);float w=ell(e+vec3(0,0,.05),vec3(.285,.295,.17));if(w<d){d=w;m=SPIRAL;bool R=q.x>0.;vec3 l2=at(q,R?.38:-.38,.14);gUV=l2.xy/.29;if(!R)gUV.x=-gUV.x;}}
 U(brow(q,.40,.58,-.36,.16,.05,1.),BROW);U(brow(q,-.40,.62,.10,.16,.05,1.4),BROW);
 vec3 s=q-vec3(0,.86,0);s.yz=rot(-.20)*s.yz;for(int i=0;i<4;i++){float a=TAU*(t+float(i)/4.);vec3 c=vec3(1.06*sin(a),.10*sin(a*2.),1.06*cos(a));vec3 z=s-c;float bd=length(z)-.30;if(bd<d){z.yz=rot(.20)*z.yz;z=transpose(Rm)*z;z.xy=rot(a)*z.xy;U(star(z,.235),GOLD);}else d=min(d,max(bd,.02)+.0);}}
#elif ID==15 // ---- oh come on
 {vec3 l=bend(at(q,.04,-.44));l.xy=rot(-.10)*l.xy;float h=length(q)-1.;h=smin(h,length(q-vec3(-.42,-.36,.76))-.16,.2);U(h,SKIN);
 {float k=clamp(l.x,-.25,.25);U((length(vec3(l.x-k,l.y+.35*l.x*l.x-.10*max(l.x,0.)*0.,l.z))-.050)*.9,INK);}
 float a=mix(PI*1.02,-.02,A);vec2 lk=vec2(cos(a),sin(a)*1.0)*.52;if(A<.002)lk=vec2(-.52,0.);
 whiteEye(q,-.37,.18,vec2(.265,.285),lk,.40,d,m);whiteEye(q,.37,.18,vec2(.265,.285),lk,.40,d,m);
 // heavy upper lids
 {vec3 e=at(qa,.37,.18);float lid=ell(e+vec3(0,0,.05),vec3(.295,.315,.205));lid=smax(lid,-(e.y-.13),.02);U(lid,SKIN);}
 U(brow(q,-.38,.60+.05*sin(PI*A),.12,.17,.052,1.2),BROW);U(brow(q,.38,.56+.09*sin(PI*A),-.10,.17,.052,1.4),BROW);}
#elif ID==16 // ---- on fire
 {vec3 f=q;float hh=clamp((q.y+1.)/2.1,0.,1.);f.x+=.17*hh*hh*sin(q.y*3.2-TAU*2.*t);f.z+=.05*hh*sin(q.y*4.-TAU*t);
 float b=rcone(f,vec3(0,-.42,0),vec3(.10,1.18,0),.63,.02);
 vec3 f2=q;f2.x+=.12*hh*sin(q.y*4.-TAU*2.*t+1.);b=smin(b,rcone(f2,vec3(-.40,-.40,.02),vec3(-.70,.50+.08*sin(TAU*2.*t),.02),.36,.02),.12);
 b=smin(b,rcone(f2,vec3(.42,-.42,.02),vec3(.74,.36+.08*sin(TAU*2.*t+2.),.02),.34,.02),.12);b=smin(b,rcone(f2,vec3(.22,.0,.10),vec3(.44,.86+.06*sin(TAU*2.*t+4.),.05),.26,.02),.10);
 vec3 l=q-vec3(0,-.50,.62);float m2=dMouth(l.xy,.27,.22,.25);float cut=smax(m2,abs(l.z)-.32,.03);int mm=(-cut>b-.012)?MOUTH:FLAME;b=smax(b,-cut,.03);U(b*.8,mm);
 U(ell(l-vec3(0,-.20,-.16),vec3(.15,.09,.16)),TONGUE);
 vec3 e=qa-vec3(.24,-.27,.585);U(ell(e,vec3(.085,.125,.06)),INK);
 for(int i=0;i<4;i++){float fi=float(i);float k=fract(t+fi*.27);vec3 c=vec3((mod(fi,2.)*2.-1.)*(.62+.25*fract(fi*.6)),.1+1.15*k,.1);U(length(q-c)-.055*sin(PI*k)-.001,YEL);}}
#elif ID==17 // ---- lucky six
 {vec3 b=q;float a=(1.-A)*TAU;b.xy=rot(a)*b.xy;b.yz=rot(-a)*b.yz;
 float h=rbox(b,vec3(.70),.17);h=smax(h,length(b)-1.08,.08);float pr=.135;
 vec3 a1=abs(b);vec3 s=b;float c=1e5;
 if(a1.z>a1.x&&a1.z>a1.y){if(b.z>0.){c=length(vec3(abs(b.x)-.27,b.y-.40*clamp(floor(b.y/.40+.5),-1.,1.),b.z-.735))-pr;}else c=length(b-vec3(0,0,-.735))-pr;}
 else if(a1.x>a1.y){if(b.x>0.){c=min(length(b-vec3(.735,.27,.27)),length(b-vec3(.735,-.27,-.27)))-pr;}else c=min(length(vec3(b.x+.735,abs(b.y)-.32,abs(b.z)-.32)),length(b-vec3(-.735,0,0)))-pr;}
 else {if(b.y>0.){c=min(min(length(b-vec3(.32,.735,.32)),length(b-vec3(-.32,.735,-.32))),length(b-vec3(0,.735,0)))-pr;}else c=length(vec3(abs(b.x)-.3,b.y+.735,abs(b.z)-.3))-pr;}
 float cc=smax(h,-c,.025);U(cc*.85,(-c>h-.004)?PIP:DIE);
 vec3 w=transpose(Rm)*q;for(int i=0;i<4;i++){float fi=float(i);vec3 cc2=i==0?vec3(-1.02,.78,.3):i==1?vec3(1.05,.92,.2):i==2?vec3(1.10,-.42,.4):vec3(-1.08,-.30,.4);float s2=(i==1?.30:.22)*B*(.75+.25*sin(TAU*3.*C+fi*1.7))+.002;vec3 z=w-cc2*.98;z.xy=rot(.3*sin(TAU*C+fi))*z.xy;U(spark(z,s2),GOLD);}}
#endif
 return d*Sc*min(Sq.x,Sq.y);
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
 rs=uSeed*719393u+uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u;rnd();rnd();
 setPose(fract(uPhase+(rnd()-.5)*uShut));
 vec2 px=(gl_FragCoord.xy+vec2(rnd()+rnd()-1.,rnd()+rnd()-1.)*.75)/uRes*2.-1.;
 vec3 ro=vec3(0,.10,7.),rd=normalize(vec3(px*uHalf,0)-ro);
 // start at a ball that holds everything
 {float b=dot(ro,rd),c=dot(ro,ro)-4.8;float h=b*b-c;if(h<0.){o=vec4(0);return;}ro+=rd*(-b-sqrt(h));}
 vec3 thr=vec3(1),col=vec3(0);bool sp=true;noWater=false;float alpha=0.;
 for(int b=0;b<4;b++){
  int m;float t=march(ro,rd,5.,m);
  if(t<0.){if(b==0){o=vec4(0);return;}col+=thr*env(rd,sp);break;}
  alpha=1.;vec3 p=ro+rd*t;map(p,m);vec2 uv=gUV;vec3 n=nrm(p);if(dot(n,rd)>0.)n=normalize(n-rd*dot(n,rd)*1.02);
  vec3 q=(Rm*(p-Off))/Sc;q/=vec3(Sq.x,Sq.y,Sq.x);
  vec3 al=vec3(.8),em=vec3(0);float f0=.04,ro2=.25,sss=0.;bool metal=false;
  if(m==SKIN){
   vec3 hi=lin(vec3(1.,.86,.30)),lo=lin(vec3(1.,.60,.10));al=mix(lo,hi,smoothstep(-.95,.65,q.y));sss=1.;ro2=.20;
#if ID==3
   al=mix(al,lin(vec3(.93,.16,.10)),smoothstep(-.95,.55,q.y)*.95);
#elif ID==8
   al=mix(al,lin(vec3(.45,.66,.98)),smoothstep(.05,.95,q.y)*.62);
#elif ID==13
   al=mix(lin(vec3(.50,.20,.82)),lin(vec3(.70,.40,.98)),smoothstep(-.9,.7,q.y));
#elif ID==6
   al=mix(lin(vec3(1.,.66,.14)),lin(vec3(1.,.84,.28)),smoothstep(-.7,.8,q.y));
#endif
#if ID==0||ID==2||ID==5||ID==9||ID==12||ID==11||ID==1
   {float ch=length(vec3(abs(q.x),q.yz)-vec3(.66,-.16,.72));al=mix(al,lin(vec3(1.,.40,.26)),.50*exp(-ch*ch*13.));}
#endif
  }
  else if(m==INK){al=lin(vec3(.17,.09,.05));ro2=.10;f0=.05;}
  else if(m==BROW){al=lin(vec3(.36,.18,.07));ro2=.32;
#if ID==13
   al=lin(vec3(.17,.06,.30));
#endif
  }
  else if(m==TEETH){al=lin(vec3(.97,.97,.95));ro2=.10;f0=.05;}
  else if(m==MOUTH){al=lin(vec3(.42,.07,.07));ro2=.3;}
  else if(m==TONGUE){al=lin(vec3(.96,.36,.38));ro2=.22;sss=.6;}
  else if(m==RED){al=lin(vec3(.93,.10,.16));ro2=.10;f0=.05;}
  else if(m==HAT){vec3 c=q-vec3(.08,.72,.05);c.xy=rot(.10)*c.xy;float a=atan(c.x,c.z)/TAU*3.+c.y*1.6;al=fract(a)<.5?lin(vec3(.20,.36,.92)):lin(vec3(.98,.98,1.));ro2=.22;}
  else if(m==GOLD){al=lin(vec3(1.,.80,.30));metal=true;ro2=.20;}
  else if(m==YEL){al=lin(vec3(1.,.80,.18));ro2=.25;}
  else if(m==EYE){float r=length(uv);al=lin(vec3(.98,.98,.98));al=mix(al,lin(mix(vec3(.46,.26,.10),vec3(.30,.15,.05),smoothstep(.55,1.,r))),1.-smoothstep(.94,1.02,r));al=mix(al,vec3(.004),1.-smoothstep(.52,.60,r));ro2=.05;f0=.06;
   em=vec3(1.1)*(1.-smoothstep(.14,.20,length(uv-vec2(-.30,.34))));}
  else if(m==PUPPY){float r=length(uv*vec2(1.,1.));al=lin(vec3(.98));vec3 ir=mix(vec3(.55,.30,.12),vec3(.09,.04,.02),smoothstep(-.75,.20,uv.y));al=mix(al,lin(ir),1.-smoothstep(.86,.90,r));al=mix(al,vec3(.004),1.-smoothstep(.44,.52,length(uv-vec2(0,.05))));ro2=.04;f0=.06;
   float w=.03*sin(TAU*2.*T);em=vec3(1.15)*max(1.-smoothstep(.21,.25,length(uv-vec2(-.28+w,.34))),max(1.-smoothstep(.10,.13,length(uv-vec2(.30-w,-.30))),1.-smoothstep(.06,.09,length(uv-vec2(.24+w,.36)))));}
  else if(m==SPIRAL){float r=length(uv),a=atan(uv.y,uv.x);float s=fract(r*2.35-a/TAU-T*2.);al=mix(lin(vec3(.98)),lin(vec3(.17,.09,.05)),smoothstep(.50,.56,s)*(1.-smoothstep(.94,1.,s))*(1.-smoothstep(.90,.96,r)));ro2=.08;f0=.05;}
  else if(m==LENS){al=vec3(.006,.007,.012);ro2=.02;f0=.07;float u=(abs(q.x)-.41)*(q.x<0.?-1.:1.)+(q.y-.17-A)*.75;float sw=C>.62?(C-.62)*3.4-.65:-.13;float v=u-sw;float b=smoothstep(.10,.075,abs(v))+.7*smoothstep(.030,.012,abs(v-.17));em=vec3(.62,.72,.95)*(.42*b+.10*smoothstep(-.1,.45,q.y-A));}
  else if(m==FRAME){al=vec3(.012);ro2=.12;f0=.06;}
  else if(m==FLAME){float hx=q.x*.95,hy=q.y+.52;float r=length(vec2(hx,hy*(hy>0.?.62:1.05)));vec3 c=mix(lin(vec3(1.,.90,.34)),lin(vec3(1.,.58,.06)),smoothstep(.12,.55,r));c=mix(c,lin(vec3(.94,.20,.06)),smoothstep(.48,.98,r));al=c;em=c*.42;sss=1.;ro2=.25;}
  else if(m==DIE){al=lin(vec3(.985,.975,.95));ro2=.12;f0=.05;}
  else if(m==PIP){al=lin(vec3(.10,.10,.12));ro2=.16;}
  else if(m==PUFF){al=lin(vec3(.80,.86,.96));ro2=.8;f0=.0;em=vec3(.03);}
  else if(m==BLUE){al=lin(vec3(.20,.42,.96));ro2=.12;f0=.05;}
  else if(m==GREEN){al=lin(vec3(.12,.70,.40));ro2=.12;f0=.05;}
  else if(m==HORN){al=mix(lin(vec3(.55,.10,.22)),lin(vec3(.95,.22,.30)),smoothstep(.7,1.4,q.y));ro2=.18;
#if ID==7
   al=lin(vec3(.62,.06,.14));ro2=.7;f0=.02;
#endif
  }
  else if(m==SLEEVE){al=lin(vec3(.22,.40,.93));ro2=.4;}
  float nv=max(dot(n,-rd),0.);float fr=f0+(1.-f0)*pow(1.-nv,5.);if(ro2>.3)fr*=.5;
  col+=thr*em;
  if(m==WATER){
   if(rnd()<clamp(fr*1.6,.12,.9)){float pk=clamp(fr*1.6,.12,.9);thr*=fr*1.35/pk;rd=normalize(reflect(rd,n)+.02*cosdir(n));ro=p+n*.004;sp=true;}
   else if(rnd()<WOP){thr*=lin(vec3(.50,.80,1.))*1.10;float nl=dot(n,KEY);col+=thr*max(nl*.6+.4,0.)*1.5;rd=cosdir(n);ro=p+n*.004;sp=false;}
   else{thr*=lin(vec3(.80,.93,1.));rd=normalize(refract(rd,n,1./1.22));noWater=true;ro=p;sp=true;
#if ID==11
    // the bubble has nothing behind it at its edge: let the ray leave, and call that see-through
    int k;float tt=march(ro,rd,5.,k);if(tt<0.){if(b==0){o=vec4(col+thr*vec3(.55,.75,1.)*.55,1.)*.55;return;}}
#endif
   }
   continue;}
  if(metal){thr*=al+(1.-al)*pow(1.-nv,5.);rd=normalize(reflect(rd,n)+ro2*ro2*3.*cosdir(n)*rnd());if(dot(rd,n)<0.)rd=reflect(rd,n);ro=p+n*.004;sp=true;continue;}
  float pk=clamp(fr,.10,.85);
  if(rnd()<pk){thr*=fr/pk;vec3 h=reflect(rd,n);rd=normalize(h+ro2*ro2*4.*(cosdir(h)-h)*.5);if(dot(rd,n)<0.)rd=h;ro=p+n*.004;sp=true;}
  else{thr*=al*(1.-fr)/(1.-pk);
   vec3 L=normalize(KEY+.24*(vec3(rnd(),rnd(),rnd())*2.-1.));float nl=dot(n,L);int k;
   float w=mix(max(nl,0.),max((nl+.35)/1.35,0.),sss);
   if(w>0.){float vis=1.;vec3 so=p+n*.012;if(nl>-.05){float ts=march(so,L,4.,k);vis=ts<0.?1.:0.;if(k==WATER)vis=.8;}else vis=sss;
    vec3 tint=mix(vec3(1),mix(vec3(1.,.42,.10),vec3(1),smoothstep(-.1,.55,nl)),sss*.75);
#if ID==13
    tint=mix(vec3(1),mix(vec3(.9,.35,.9),vec3(1),smoothstep(-.1,.55,nl)),sss*.6);
#endif
    vec3 sh=mix(mix(vec3(0),vec3(.42,.17,.05),sss*.8),vec3(1),vis);
    col+=thr*w*tint*sh*vec3(1.,.975,.94)*1.55;}
   rd=cosdir(n);ro=p+n*.004;sp=false;}
  if(b>1){float s=max(thr.x,max(thr.y,thr.z));if(rnd()>s)break;thr/=max(s,.05);}
 }
 o=vec4(min(col,vec3(12.)),alpha);
}
