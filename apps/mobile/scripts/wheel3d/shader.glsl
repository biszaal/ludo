precision highp float; precision highp int;
// The daily spin wheel, in 3D, for bake.html. The wheel lies in z=0 facing +z with
// radius 1, y up; the camera leans. Colours come out linear, times how much of the
// pixel the wheel covers, with that cover as alpha: bake.html does the finishing.
// PART: 0 the whole wheel
//       1 what does not turn (the turning face is left as a hole), without the pointer
//       2 the pointer
//       3 the pointer's shadow on the wheel, as alpha
//       4 how dark the finish makes each spot, as alpha
uniform vec2 uRes,uMid; uniform float uHalf,uRot,uTilt,uDist,uLookZ,uHalo;
uniform int uPart,uN,uMetal,uNB;
uniform vec3 uCol[12],uBulbCol,uRay; uniform float uGold[12],uBulb[48];
out vec4 o;
#define PI 3.14159265
#define TAU 6.2831853
#define RIM 0
#define FACE 1
#define RIB 2
#define PEG 3
#define HUBR 4
#define HUB 5
#define PTR 6
#define JEWEL 7
#define BULB 8
#define SIDE 9
float dot2(vec2 v){return dot(v,v);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float star2(vec2 p,float r,float rf){const vec2 k1=vec2(.809016994,-.587785252),k2=vec2(-k1.x,k1.y);p.x=abs(p.x);p-=2.*max(dot(k1,p),0.)*k1;p-=2.*max(dot(k2,p),0.)*k2;p.x=abs(p.x);p.y-=r;vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1);float h=clamp(dot(p,ba)/dot(ba,ba),0.,r);return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);}
float rbox2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float rcone(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 ba=b-a;float l2=dot(ba,ba),rr=r1-r2,a2=l2-rr*rr,il2=1./l2;vec3 pa=p-a;float y=dot(pa,ba),z=y-l2;vec3 xx=pa*l2-ba*y;float x2=dot(xx,xx),y2=y*y*l2,z2=z*z*l2,k=sign(rr)*rr*rr*x2;
 if(sign(z)*a2*z2>k)return sqrt(x2+z2)*il2-r2; if(sign(y)*a2*y2<k)return sqrt(x2+y2)*il2-r1; return (sqrt(x2*a2*il2)+y*rr)*il2-r1;}

const float RF=.80;            // the face's edge
const float BZ=.115,BR=.036,BRAD=.905;
const float HR=.205;           // the hub

// where a face point sits: wedge number, distance to the wedge's edge
void wedge(vec2 p,out int id,out float a,out float de,out float r){
 r=length(p);float st=TAU/float(uN);float f=(atan(p.x,p.y)-uRot)/st;float k=floor(f+.5);a=f-k;id=int(mod(k,float(uN)));de=r*sin((.5-abs(a))*st);}
float faceH(vec2 p){
 int id;float a,de,r;wedge(p,id,a,de,r);
 float w=min(de-.012,min(r-HR-.02,RF-.03-r));float h;
 float x=clamp(w/.055,0.,1.);h=.042*sqrt(1.-(1.-x)*(1.-x));
 return h;}
float hubH(vec2 p){float r=length(p);float h;
 float x=clamp(r/.20,0.,1.);h=.055+.075*sqrt(max(1.-x*x,0.));vec2 q=rot(-uRot)*p;h+=.020*smoothstep(.010,-.012,star2(q,.115,.46)-.006);
 return h;}
int M;
#define U(dd,mm) {float _d=(dd);if(_d<d){d=_d;M=mm;}}
float map(vec3 p){
 float d=1e3;float r=length(p.xy);
 if(uPart!=2&&uPart!=3){
 // drum
 U(rbox2(vec2(r-.5,p.z+.185),vec2(.482,.180),.02),SIDE);
 {vec2 q=vec2(r-.975,abs(p.z+.185)-.158);U(length(q)-.026,RIM);}
 // rim
 {float d2=rbox2(vec2(r-.905,p.z-.03),vec2(.097,.075),.045);float g=length(vec2(r-BRAD,p.z-.125))-.052;d2=-smin(-d2,g,.02);U(d2,RIM);U(length(vec2(r-.812,p.z-.085))-.016,RIM);}
 // bulbs, one per slot
 {float st=TAU/float(uNB);float a=atan(p.x,p.y);float k=floor(a/st+.5);a-=k*st;vec3 q=vec3(r*sin(a),r*cos(a)-BRAD,p.z-BZ);
  U(length(q)-BR,BULB);
  U(length(vec2(length(q.xy)-BR-.006,q.z+.012))-.011,RIB);
 }
 if(r<.86){
  // face
  U((p.z-faceH(p.xy))*.62,FACE);
  // ribs and pegs
  float st=TAU/float(uN);float a=atan(p.x,p.y)-uRot-st*.5;a-=st*floor(a/st+.5);vec2 q=vec2(r*sin(a),r*cos(a));
  float rw=.0135,rz=.026;
  U(length(vec3(q.x,q.y-clamp(q.y,.18,.79),p.z-rz))-rw,RIB);
  vec3 g=vec3(q.x,q.y-.752,p.z-.075);U(length(vec3(g.xy,min(g.z,0.)*.0+max(abs(g.z+.03)-.03,0.)))-.024,PEG);
  // hub
  if(r<HR+.1){U(max((p.z-hubH(p.xy))*.55,r-.200),HUB);U(length(vec2(r-HR,p.z-.05))-.026,HUBR);}
 }
 }
 // pointer, hinged at the top
 if(uPart!=1&&uPart!=4){vec3 q=p-vec3(0,.985,.225);
  if(length(q)<.42){
   vec3 s=q;s.z*=1.25;U(rcone(s,vec3(0),vec3(0,-.250,0),.108,.014)*.8,PTR);
   U(length(vec2(length(q.xy)-.062,q.z-.072))-.013,HUBR);
   U(length((q-vec3(0,0,.055))/vec3(1,1,.75))*.8-.054*.8,JEWEL);
  } else U(length(q)-.34,PTR);}
 return d;}

float softbox(vec3 d,vec3 l,vec2 s,float e){float c=dot(d,l);if(c<=0.)return 0.;vec3 u=normalize(cross(vec3(0,1,0),l)),v=cross(l,u);vec2 q=abs(vec2(dot(d,u),dot(d,v))/c);return smoothstep(s.x+e,s.x-e,q.x)*smoothstep(s.y+e,s.y-e,q.y);}
const vec3 L0=vec3(-.40,.72,.57);
// the room the wheel reflects: two softboxes, a strip, a coloured floor
vec3 env(vec3 d){
 vec3 c=mix(vec3(.03,.026,.06),vec3(.26,.28,.40),smoothstep(-.3,1.,d.y));
 c+=vec3(1.,.97,.92)*5.2*softbox(d,normalize(vec3(-.52,.74,.42)),vec2(.42,.26),.07);
 c+=vec3(.80,.88,1.)*2.4*softbox(d,normalize(vec3(.86,.34,.38)),vec2(.13,.62),.06);
 c+=vec3(1.,.95,.9)*1.1*softbox(d,normalize(vec3(.12,.95,.10)),vec2(.8,.14),.08);
 c+=mix(vec3(.60,.32,.16),uRay*.9,.45)*smoothstep(.15,-.9,d.y)*.75;
 return c;}
vec3 metalF(){return uMetal==0?vec3(.90,.36,.13):uMetal==1?vec3(.90,.93,.98):vec3(1.,.60,.075);}
vec3 metal(vec3 n,vec3 v,vec3 F,float ao){vec3 r=reflect(-v,n);vec3 e=env(r)*.75+env(normalize(r+n*.35))*.25;float f=pow(1.-max(dot(n,v),0.),5.);
 vec3 c=e*mix(F,vec3(1),f*.6);c+=F*(.10+.34*max(dot(n,L0),0.));return c*mix(ao,1.,.25);}
float sat(float x){return clamp(x,0.,1.);}

vec3 bulbPos(int i){float a=float(i)*TAU/float(uNB);return vec3(BRAD*sin(a),BRAD*cos(a),BZ);}
// light the bulbs throw on their neighbours
vec3 spill(vec3 p,vec3 n,vec3 v,out vec3 sp){vec3 s=vec3(0);sp=vec3(0);float st=TAU/float(uNB);int k=int(floor(atan(p.x,p.y)/st+.5));
 for(int j=-2;j<=2;j++){int i=(k+j+2*uNB)%uNB;vec3 l=bulbPos(i)+vec3(0,0,.03)-p;float d2=dot(l,l);l/=sqrt(d2);float at=uBulb[i]/(1.+d2*85.);vec3 c=uBulbCol;s+=c*at*(.25+.75*max(dot(n,l),0.));sp+=c*at*pow(max(dot(reflect(-v,n),l),0.),24.)*3.;}
 return s;}

float shadow(vec3 p,vec3 l){float t=.03,s=1.;for(int i=0;i<11;i++){float h=map(p+l*t);s=min(s,9.*h/t);t+=clamp(h,.028,.10);if(s<.02||t>.7||(p+l*t).z>.44)break;}return smoothstep(0.,1.,s);}
float occ(vec3 p,vec3 n){float a=0.,w=1.;for(int i=1;i<=3;i++){float h=.028*float(i);a+=(h-map(p+n*h))*w;w*=.7;}return clamp(1.-5.5*a,0.,1.);}
vec3 nrm(vec3 p){vec2 e=vec2(1,-1)*.0016;return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
float tri(float x){return abs(fract(x)-.5)*2.;}

vec3 shadeFace(vec3 p,vec3 n,vec3 v,float ao,float sh){
 int id;float a,de,r;wedge(p.xy,id,a,de,r);vec3 col=uCol[id];float gold=uGold[id];
 float ndv=max(dot(n,v),0.),fr=pow(1.-ndv,5.);vec3 R=reflect(-v,n);float dif=max(dot(n,L0),0.);vec3 sp;vec3 bl=spill(p,n,v,sp);
 vec2 q=rot(-uRot)*p.xy;
 vec3 c;float w=min(de-.012,min(r-HR-.02,RF-.03-r));
 // silk under lacquer: a burst from the hub
 float ray=.5+.5*cos(atan(q.x,q.y)*float(uN)*6.);float rad=mix(.72,1.18,smoothstep(.2,.78,r));
 c=col*rad*(.92+.18*ray*smoothstep(.2,.5,r))*(.58+.86*dif*mix(.4,1.,sh));c+=col*col*.16;
 if(gold>.5){vec3 g=metal(normalize(n+vec3(0,0,1.2)),v,vec3(1.,.62,.10),1.);c=mix(c*1.15,g*(.6+.4*sh)*(.9+.2*ray),.5);}
 c*=mix(.55,1.,ao);c+=bl*mix(col,vec3(1),.25)*1.15;
 c+=env(R)*(.062+.9*fr)*mix(.35,1.,sh)+sp*.7;
 return c;}

vec3 shade(vec3 p,vec3 n,vec3 v,int m,float ao){
 vec3 F=metalF();float sh=1.;if(m==FACE||m==HUB)sh=shadow(p+n*.006,L0);
 vec3 R=reflect(-v,n);float ndv=max(dot(n,v),0.),fr=pow(1.-ndv,5.);vec3 sp;vec3 c;
 if(m==FACE)return shadeFace(p,n,v,ao,sh);
 vec3 bl=spill(p,n,v,sp);
 if(m==BULB){float st=TAU/float(uNB);int i=int(mod(floor(atan(p.x,p.y)/st+.5),float(uNB)));float on=uBulb[i];vec3 bc=uBulbCol;
  vec3 off=bc*.24*(.4+.8*max(dot(n,L0),0.))+.02;vec3 lit=mix(bc*1.5,vec3(1.35,1.3,1.2),pow(ndv,2.6)*.80);
  return mix(off,lit,on)+env(R)*(.05+.7*fr);}
 if(m==SIDE){float a=atan(p.x,p.y);
  float k=tri(a/TAU*48.);c=mix(vec3(.23,.02,.42),vec3(.62,.05,.55),smoothstep(.2,.8,k))*(.35+.6*max(dot(n,vec3(-.3,-.5,.8)),0.));c+=metal(n,v,F,1.)*.10;
  return c*mix(.5,1.,ao);}
 if(m==HUB){vec2 q=rot(-uRot)*p.xy;
  float s=star2(q,.115,.46)-.006;vec3 en=vec3(.24,.03,.55)*(.35+.9*max(dot(n,L0),0.)*mix(.4,1.,sh))+env(R)*(.07+.9*fr);c=mix(metal(n,v,F,ao),en,smoothstep(-.004,.006,s));
  return c;}
 if(m==JEWEL){
  vec3 g=vec3(.85,.04,.42);
  return g*(.35+.9*pow(1.-max(dot(n,L0),0.),2.)+.25)+env(R)*(.12+.9*fr)+g*pow(ndv,4.)*.5;}
 if(m==PTR){
  c=metal(n,v,F,ao)*.8+F*(.34+.55*max(dot(n,L0),0.))+sp*F;return c;
 }
 // everything else is the wheel's own metal
 c=metal(n,v,F,ao)
 +bl*F*.70+sp*F;return c;}

vec4 px(vec2 fc){
 vec2 uv=(fc-.5*uRes)/uRes.x*2.*uHalf+uMid;
 float ct=cos(uTilt),st=sin(uTilt);
 vec3 f=vec3(0,st,-ct),up=vec3(0,ct,st);vec3 ro=-f*uDist+vec3(0,0,uLookZ);vec3 rd=normalize(f*uDist+vec3(1,0,0)*uv.x+up*uv.y);
 if(uPart==3){vec3 p=ro+rd*(.05-ro.z)/rd.z;return vec4(0,0,0,(1.-shadow(p,L0))*smoothstep(.80,.76,length(p.xy)));}
 vec4 c=vec4(0);
 if(length(uv-vec2(0,.02))<1.22){
  float t=((uPart!=1&&abs(uv.x)<.20&&uv.y>.42?.42:.235)-ro.z)/rd.z;bool hit=false;for(int i=0;i<160;i++){vec3 p=ro+rd*t;float d=map(p);if(d<.0004){hit=true;break;}t+=d*.8;if(p.z<-.42)break;}
  if(hit){vec3 p=ro+rd*t;map(p);int m=M;bool turns=m==FACE||m==RIB&&length(p.xy)<.80||m==PEG||m==HUB||m==HUBR;
   if(uPart==4)return vec4(0,0,0,1.-pow(mix(.40,1.,smoothstep(-.1,.9,p.y)),1./2.2));
   if(uPart!=1||!turns){vec3 n=nrm(p);c=vec4(min(shade(p,n,-rd,m,occ(p,n)),vec3(3.)),1);}}
 }
 // the bulbs' glow in the air
 vec3 halo=vec3(0);
 for(int i=0;i<uNB;i++){vec3 w=bulbPos(i)-ro;float tt=dot(w,rd);float d2=dot(w,w)-tt*tt;if(d2<.09)halo+=uBulbCol*uBulb[i]*(exp(-d2*75.)*.42+exp(-d2*525.)*.378);}
 return c+vec4(halo*uHalo,0);}
void main(){
 vec4 c=vec4(0);
 for(int j=0;j<AA;j++)for(int i=0;i<AA;i++)c+=px(gl_FragCoord.xy+(vec2(i,j)+.5)/float(AA)-.5);
 o=c/float(AA*AA);}
