// The reward wheel's special prizes, one 3D model each, path-traced by
// ../emoji3d/render.html (the light and the finish are the emojis'). ID:
//   0 the mystery box, shut   1 the box without its lid   2 the lid alone
//   3 an avatar's medallion   4 a die
// 0, 1 and 2 share one pose, so the lid laid over the open box is the shut box.
precision highp float; precision highp int;
uniform float uPhase,uShut,uHalf; uniform vec2 uRes; uniform uint uSeed; uniform vec2 uYaw;
out vec4 o;
#define PI 3.14159265
#define TAU 6.2831853
#define WRAP 0
#define LID 1
#define RIBBON 2
#define INSIDE 3
#define GOLD 4
#define ENAMEL 5
#define BUST 6
#define DIE 7
#define PIP 8
#define INK 9
uint rs;
float rnd(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; w=(w>>22u)^w; return float(w)/4294967296.; }
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float ell(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/b;}
float ell2(vec2 p,vec2 r){float a=length(p/r),b=length(p/(r*r));return b<1e-5?-min(r.x,r.y):a*(a-1.)/b;}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float spark(vec3 p,float s){p=abs(p/s);float d=pow(pow(p.x+.0001,.6)+pow(p.y+.0001,.6),1./.6)-1.;return max(d*.35,p.z-.12)*s;}

mat3 Rm; vec3 Off; float Sc;
void setPose(){
 vec3 r;
#if ID<3
 r=vec3(.40,-.60,0);Off=vec3(0,.06,0);Sc=.98;
#elif ID==3
 r=vec3(.10,-.30,0);Off=vec3(-.02,-.02,0);Sc=1.06;
#else
 r=vec3(.46,-.62,0);Off=vec3(0,0,0);Sc=1.16;
#endif
 r.xy+=uYaw;
 mat3 X=mat3(1,0,0, 0,cos(r.x),-sin(r.x), 0,sin(r.x),cos(r.x));
 mat3 Y=mat3(cos(r.y),0,sin(r.y), 0,1,0, -sin(r.y),0,cos(r.y));
 mat3 Z=mat3(cos(r.z),-sin(r.z),0, sin(r.z),cos(r.z),0, 0,0,1);
#if ID==3
 Rm=X*Y*Z;
#else
 Rm=Y*X*Z;   // stands upright, looked down on
#endif
}
#define U(dd,mm) {float _d=(dd); if(_d<d){d=_d;m=mm;}}

// One loop of the bow, leaning out along +x: a ribbon bent round an oval.
float loop(vec3 p,float lean,float w){p.xy=rot(lean)*p.xy;p.x-=.36;
 float s=abs(ell2(p.xy,vec2(.36,.19+.16*p.x)))-.040;return smax(s,abs(p.z)-w*smoothstep(-.42,.0,p.x)-.05,.06)*.75;}

float map(vec3 p,out int m){
 p-=Off;p=Rm*p;p/=Sc;vec3 q=p;float d=1e5;m=WRAP;
#if ID<3
#if ID!=2
 {vec3 b=q-vec3(0,-.40,0);
  float body=rbox(b,vec3(.70,.50,.70),.05);
  float band=min(rbox(b,vec3(.17,.505,.722),.02),rbox(b,vec3(.722,.505,.17),.02));
#if ID==1
  float room=rbox(b-vec3(0,.20,0),vec3(.62,.60,.62),.03);
  body=smax(body,-room,.03);band=max(band,-room);
  U(rbox(b-vec3(0,.02,0),vec3(.63,.12,.63),.02),INSIDE);
  for(int i=0;i<9;i++){float a=float(i)*2.4,k=.10+.038*float(i);vec3 c=b-vec3(k*sin(a),.26+.05*sin(a*3.),k*cos(a));
   c.xy=rot(.5*sin(a*1.7))*c.xy;c.yz=rot(.6*cos(a*2.3))*c.yz;float e=length(c.xz);
   U(length(max(vec2(e-.17,abs(c.y)-.022),0.))-.016,GOLD);U(length(max(vec2(abs(e-.150)-.008,abs(c.y)-.034),0.))-.010,GOLD);}
#endif
  U(body,WRAP);U(band,RIBBON);}
#endif
#if ID!=1
 {vec3 l=q-vec3(0,.22,0);
  float lid=rbox(l,vec3(.80,.165,.80),.06);
#if ID==2
  lid=smax(lid,-rbox(l-vec3(0,-.12,0),vec3(.72,.18,.72),.03),.03);
#endif
  U(lid,LID);
  U(min(rbox(l,vec3(.19,.180,.818),.03),rbox(l,vec3(.818,.180,.19),.03)),RIBBON);
  vec3 b=l-vec3(0,.20,0);b.xz=rot(.60)*b.xz;vec3 f=vec3(abs(b.x),b.yz);
  U(loop(f,.62,.13),RIBBON);
  vec3 e=b;e.xz=rot(PI*.5)*e.xz;e.x=abs(e.x);U(loop(e*1.12,.34,.12)/1.12,RIBBON);
  U(rbox(b-vec3(0,.09,0),vec3(.15,.13,.16),.10),RIBBON);}
#endif
#elif ID==3
 {float r=length(q.xy);
  U(max(r-.93,abs(q.z+.06)-.05),ENAMEL);
  U(length(vec2(r-.97,q.z))-.135,GOLD);
  U(length(vec2(r-.80,q.z-.01))-.030,GOLD);
  float in1=r-.80;
  vec3 f=q-vec3(0,.05,.20),fa=vec3(abs(f.x),f.yz);
  float head=ell(f,vec3(.47,.42,.36));head=smin(head,length(fa-vec3(.35,.36,-.04))-.135,.06);
  float sh=smax(ell(q-vec3(0,-.80,.06),vec3(.56,.40,.28)),in1,.04);
  U(min(head,sh),BUST);
  U(length((fa-vec3(.17,.06,.325))/vec3(1.,1.25,.6))*.6-.052*.6,INK);
  {vec2 c=f.xy-vec2(0,-.045);float a=clamp(atan(c.x,-c.y),-.95,.95);U((length(vec3(c-.12*vec2(sin(a),-cos(a)),f.z-.345))-.024)*.8,INK);}
  vec3 s=q-vec3(.80,.76,.26);U(spark(s,.40),GOLD);}
#else
 {float h=rbox(q,vec3(.70),.17);h=smax(h,length(q)-1.08,.08);float pr=.15;vec3 a=abs(q);float c=1e5;
  if(a.z>a.x&&a.z>a.y)c=length(vec3(abs(q.x)-.29,q.y-.40*clamp(floor(q.y/.40+.5),-1.,1.),q.z-.735))-pr;
  else if(a.x>a.y)c=min(length(q-vec3(.735,0,0)),min(length(q-vec3(.735,.36,.36)),length(q-vec3(.735,-.36,-.36))))-pr;
  else c=min(length(vec3(abs(q.x)-.33,q.y-.735,abs(q.z)-.33)),length(q-vec3(0,.735,0)))-pr;
  float cc=smax(h,-c,.025);U(cc*.85,(-c>h-.004)?PIP:DIE);}
#endif
 return d*Sc;}
vec3 nrm(vec3 p){int m;const vec2 e=vec2(1,-1)*.0012;return normalize(e.xyy*map(p+e.xyy,m)+e.yyx*map(p+e.yyx,m)+e.yxy*map(p+e.yxy,m)+e.xxx*map(p+e.xxx,m));}

const vec3 KEY=normalize(vec3(-.52,.72,.72));
vec3 env(vec3 d,bool sp){
 vec3 c=mix(vec3(.40,.36,.42),vec3(.92,.95,1.05),smoothstep(-.7,.9,d.y))*.80;
 c+=vec3(1.,.93,.86)*3.2*smoothstep(.80,.93,dot(d,normalize(vec3(.88,.18,-.42))));
 c+=vec3(.62,.76,1.)*1.8*smoothstep(.80,.95,dot(d,normalize(vec3(-.92,-.05,-.40))));
 if(sp){c+=vec3(1.,.97,.92)*.75*smoothstep(.35,1.,dot(d,normalize(vec3(.15,.10,1.))));vec3 u=normalize(cross(vec3(0,1,0),KEY)),v=cross(KEY,u);float z=dot(d,KEY);if(z>0.){vec2 q=vec2(dot(d,u),dot(d,v))/z;float b=max(abs(q.x)-.30,abs(q.y)-.34);c+=vec3(1.,.98,.95)*8.*smoothstep(.10,-.04,b);}}
 return c;}
float march(vec3 ro,vec3 rd,float tm,out int m){float t=0.;m=-1;for(int i=0;i<140;i++){vec3 p=ro+rd*t;int k;float d=map(p,k);if(d<.0009){m=k;return t;}t+=d*.9;if(t>tm)break;}return -1.;}
vec3 cosdir(vec3 n){float a=TAU*rnd(),z=2.*rnd()-1.;float s=sqrt(max(0.,1.-z*z));return normalize(n*1.0005+vec3(s*cos(a),s*sin(a),z));}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}

void main(){
 rs=uSeed*719393u+uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u;rnd();rnd();
 setPose();
 vec2 px=(gl_FragCoord.xy+vec2(rnd()+rnd()-1.,rnd()+rnd()-1.)*.75)/uRes*2.-1.;
 vec3 ro=vec3(0,.10,7.),rd=normalize(vec3(px*uHalf,0)-ro);
 {float b=dot(ro,rd),c=dot(ro,ro)-4.8;float h=b*b-c;if(h<0.){o=vec4(0);return;}ro+=rd*(-b-sqrt(h));}
 vec3 thr=vec3(1),col=vec3(0);bool sp=true;float alpha=0.;
 for(int b=0;b<5;b++){
  int m;float t=march(ro,rd,5.,m);
  if(t<0.){if(b==0){o=vec4(0);return;}col+=thr*env(rd,sp);break;}
  alpha=1.;vec3 p=ro+rd*t;map(p,m);vec3 n=nrm(p);if(dot(n,rd)>0.)n=normalize(n-rd*dot(n,rd)*1.02);
  vec3 q=(Rm*(p-Off))/Sc;
  vec3 al=vec3(.8),em=vec3(0);float f0=.05,ro2=.14;bool metal=false;
  if(m==WRAP)al=lin(vec3(.03,.66,.86));
  else if(m==LID)al=lin(vec3(.10,.78,.96));
  else if(m==RIBBON){al=lin(vec3(1.,.74,.10));f0=.22;ro2=.30;}
  else if(m==INSIDE){al=lin(vec3(1.,.86,.40));em=vec3(1.5,.95,.25);}
  else if(m==GOLD){al=lin(vec3(1.,.80,.30));metal=true;ro2=.20;}
  else if(m==ENAMEL)al=lin(mix(vec3(.02,.42,.72),vec3(.12,.78,.96),smoothstep(-.8,.8,q.y)));
  else if(m==BUST){al=lin(vec3(1.,.95,.86));ro2=.2;}
  else if(m==DIE)al=lin(vec3(.36,.86,.14));
  else if(m==INK){al=lin(vec3(.20,.10,.14));ro2=.1;}
  else if(m==PIP){al=lin(vec3(1.,1.,.97));ro2=.2;}
  float nv=max(dot(n,-rd),0.);float fr=f0+(1.-f0)*pow(1.-nv,5.);
  col+=thr*em;
  if(metal){thr*=al+(1.-al)*pow(1.-nv,5.);rd=normalize(reflect(rd,n)+ro2*ro2*3.*cosdir(n)*rnd());if(dot(rd,n)<0.)rd=reflect(rd,n);ro=p+n*.004;sp=true;continue;}
  float pk=clamp(fr,.10,.85);
  if(rnd()<pk){thr*=fr/pk;vec3 h=reflect(rd,n);rd=normalize(h+ro2*ro2*4.*(cosdir(h)-h)*.5);if(dot(rd,n)<0.)rd=h;ro=p+n*.004;sp=true;}
  else{thr*=al*(1.-fr)/(1.-pk);
   vec3 L=normalize(KEY+.24*(vec3(rnd(),rnd(),rnd())*2.-1.));float nl=dot(n,L);int k;
   if(nl>0.){float ts=march(p+n*.012,L,4.,k);if(ts<0.)col+=thr*nl*vec3(1.,.975,.94)*1.55;}
   rd=cosdir(n);ro=p+n*.004;sp=false;}
  if(b>1){float s=max(thr.x,max(thr.y,thr.z));if(rnd()>s)break;thr/=max(s,.05);}
 }
 o=vec4(min(col,vec3(12.)),alpha);
}
