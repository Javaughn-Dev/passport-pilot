/* Passport Pilot | 2023 Passport EX-L | Self-contained Lovelace card.
 * The display is read-only. All geometry and shading are local to this module.
 */
(() => {
  "use strict";

  const SIM = "sensor.passport_simulated_fuel";
  const TAU = Math.PI * 2;
  const { sin, cos, abs, max, min } = Math;
  const clamp = (x, lo, hi) => min(hi, max(lo, x));
  const mix = (a, b, t) => a + t * (b - a);
  const plus = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const mul = (a, k) => a.map(v => v * k);
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const cross = ([x,y,z], [u,v,w]) => [y*w-z*v, z*u-x*w, x*v-y*u];
  const normal = a => mul(a, 1 / (Math.hypot(...a) || 1));
  const steps = (n, fn) => Array.from({length:n+1}, (_,i) => fn(i/n, i));
  function curve(knots, x) {
    for (let i=1; i<knots.length; i++) {
      const [a,y] = knots[i-1], [b,z] = knots[i];
      if (x <= b) return mix(y, z, clamp((x-a)/(b-a),0,1));
    }
    return knots.at(-1)[1];
  }

  // Dimensions in metres. X runs from the front to the tail, Y up, Z to the driver.
  // Fourth component: satin, pearl, smoked lens, metal, lamp, cabin glass.
  const paints = {
    pearl: [0.956,0.962,0.969,1], rim: [0.64,0.68,0.73,3],
    chrome: [0.88,0.91,0.93,3], steel: [0.29,0.32,0.36,3],
    paintBlack: [0.055,0.066,0.08,3], gap: [0.07,0.082,0.10,0],
    trim: [0.117,0.121,0.132,0], liner: [0.023,0.025,0.031,0],
    rubber: [0.124,0.126,0.133,0], tread: [0.055,0.056,0.064,0],
    tint: [0.025,0.045,0.068,2], glass: [.373,.412,.411,5], privacy: [.217,.246,.245,5],
    rail: [.10,.106,.113,3], alloy: [.83,.835,.84,3],
    lamp: [0.68,0.79,0.89,3], led: [0.876,0.958,1,4],
    red: [0.65,0.035,0.054,1], ruby: [0.96,0.068,0.083,4],
    amber: [0.94,0.39,0.074,4], graphite: [0.22,0.25,0.28,0],
  };

  function buildPassport() {
    const parts = new Map();
    let part = "body";

    // Indexed mesh patches keep the creases between adjacent panels crisp.
    function mesh(finish, points, faces, surfaceNormal) {
      const key = `${part}/${finish}`;
      if (!parts.has(key)) parts.set(key, {part,finish,positions:[],normals:[],indices:[]});
      const group = parts.get(key), first = group.positions.length / 3;
      const normals = points.map(() => [0,0,0]);
      for (let i=0; i<faces.length; i+=3) {
        const a=faces[i], b=faces[i+1], c=faces[i+2];
        const n = cross(sub(points[b],points[a]),sub(points[c],points[a]));
        if (dot(n,n) < 1e-19) continue;
        for (const j of [a,b,c]) normals[j]=plus(normals[j],n);
        group.indices.push(first+a,first+b,first+c);
      }
      points.forEach((p,i) => {
        group.positions.push(...p);
        group.normals.push(...normal(surfaceNormal ? surfaceNormal(p) : normals[i]));
      });
    }
    function skin(mat, rows, surfaceNormal) {
      const n=rows[0].length, faces=[];
      for (let j=1; j<rows.length; j++) for (let i=1; i<n; i++) {
        const a = (j-1)*n+i-1;
        faces.push(a,a+n,a+1, a+1,a+n,a+n+1);
      }
      mesh(mat,rows.flat(),faces,surfaceNormal);
    }
    function panel(mat, points) {
      const f=[];
      for(let i=2;i<points.length;i++) f.push(0,i-1,i);
      mesh(mat,points,f);
    }
    function pipe(mat,path,r,n=6) {
      let side;
      const rows = path.map((p,i) => {
        const axis=normal(sub(path[min(i+1,path.length-1)],path[max(0,i-1)]));
        if (!side) side = abs(axis[1])<.9 ? [0,1,0] : [0,0,1];
        const up=normal(cross(side,axis));
        side=normal(cross(axis,up));
        return steps(n,t => plus(p,plus(mul(side,r*cos(TAU*t)),mul(up,r*sin(TAU*t)))));
      });
      skin(mat,rows);
    }
    function oval(mat,center,radii,n=16,m=8) {
      skin(mat,steps(m,t=>steps(n,u=>plus(center,[
        radii[0]*sin(Math.PI*t)*cos(TAU*u), radii[1]*cos(Math.PI*t),
        radii[2]*sin(Math.PI*t)*sin(TAU*u)
      ]))));
    }
    function tube(mat,a,b,r,n=10) {
      const d=normal(sub(b,a));
      const u=normal(cross(d,abs(d[1])>.95 ? [1,0,0] : [0,1,0])), v=cross(d,u);
      const cap = p=>steps(n,t=>plus(p,plus(mul(u,r*cos(TAU*t)),mul(v,r*sin(TAU*t)))));
      const c1=cap(a),c2=cap(b);
      skin(mat,[c1,c2]); panel(mat,c1); panel(mat,c2);
    }
    function box(mat,x,y,z,w,h,d) {
      const end = s=>[[-1,-1],[-1,1],[1,1],[1,-1],[-1,-1]]
        .map(([i,j])=>[x+w*s/2,y+i*h/2,z+j*d/2]);
      const a=end(-1),b=end(1);
      panel(mat,a); panel(mat,b);
      for(let i=0;i<4;i++) panel(mat,[a[i],a[i+1],b[i+1],b[i]]);
    }
    // Use the two hub centres as the datum for the reference side profile.
    // The cladding surrounds a taller opening than the tire, with a second
    // painted flare over it and a rising crease running through both handles.
    const sides=[-1,1], axles=[-1.39,1.43], track=.84, tire=.377;
    const width=x=>curve([[-2.35,.591],[-2.31,.709],[-2.28,.778],[-2.23,.849],[-2.12,.912],
      [-1.92,.95],[-1.54,.963],[-1,.961],[-.55,.958],[.6,.961],[1.28,.969],
      [1.68,.97],[2,.96],[2.18,.938],[2.29,.883],[2.35,.78]],x);
    const belt=x=>curve([[-2.35,.999],[-2.29,1.051],[-2.17,1.086],[-1.92,1.124],
      [-1.58,1.148],[-1.15,1.159],[-.95,1.166],[.1,1.206],[1.55,1.277],
      [1.98,1.295],[2.18,1.281],[2.35,1.235]],x);
    const shoulder=x=>1.086+.065*x;
    const axleDistance=x=>abs(abs(x-.02)-1.41);
    const archPower=2.38, opening=.46;
    const wheelArch=(dx,r)=>.388+1.065*r*max(0,1-(abs(dx)/r)**archPower)**(1/archPower);
    const profile=(x,y)=>{
      const radius=(axleDistance(x)**archPower+(max(0,y-.388)/1.065)**archPower)**(1/archPower);
      const flare=curve([[.44,.033],[.494,.047],[.56,.034],[.597,.024],[.617,.014],[.73,0]],radius);
      const lower=curve([[.25,-.055],[.4,-.024],[.5,-.013],[.548,-.003],[.569,.003],
        [.591,-.012],[.67,-.017],[.82,-.004],[.942,.003],[1.055,.006],[1.2,-.019],[1.31,-.035]],y);
      const line=curve([[-.115,0],[-.059,.009],[-.026,.012],[0,-.008],[.009,-.008],[.052,0]],y-shoulder(x));
      const taper=curve([[-1.179,0],[-.984,1],[.91,1],[1.47,0]],x);
      return lower+flare+line*taper;
    };
    const flank=(x,y,s,out=0)=>[x,y,s*(width(x)+profile(x,y)+out)];
    const slice=[...steps(88,t=>mix(-2.35,2.35,t)),-2.31,-2.29,-2.17,-1.92,-1.15,-.95,2.18,2.29];
    for(const x of axles) for(let j=0;j<=32;j++) slice.push(x+opening*cos(j*Math.PI/32));
    slice.sort((a,b)=>a-b);
    box("liner",0,.675,0,4.21,.73,1.29);
    for (const s of sides) {
      part="body";
      const crossSection=x=>{
        const dx=axleDistance(x), top=belt(x), crease=shoulder(x);
        const bottom=max(.454, wheelArch(dx,opening));
        const heights=[.454,.504,.548,.569,.591,.67,.82,.942,crease-.115,crease-.059,
          crease-.026,crease,crease+.009,crease+.052,top-.021,top];
        for(const r of [.495,.568,.599,.616]) heights.push(wheelArch(dx,r));
        return heights.sort((a,b)=>a-b).map(y=>flank(x,clamp(y,bottom,top),s));
      };
      // The crease and arch grids cross. Differentiate the actual surface so
      // narrow triangles at the crossing don't turn into specular pinpricks.
      const surface=(x,y)=>width(x)+profile(x,y);
      skin("pearl",slice.map(crossSection),([x,y])=>{
        const d=.013;
        return [surface(x-d,y)-surface(x+d,y),surface(x,y-d)-surface(x,y+d),s*2*d];
      });
      for (const [a,b] of [[-2.35,-1.842],[-.936,.976],[1.882,2.35]]) {
        skin("trim",steps(24,t=>{
          const x=mix(a,b,t), end=max(0,abs(x)-1.89);
          return [[.273,-.058],[.303,-.003],[.324,.011],[.395,.017],[.425,.009],
            [.443,.021],[.488,.022],[.511,.006]].map(([y,d])=>
              flank(x,y+.015*x+end*(y<.4?.214:.07),s,d));
        }));
      }
      box("liner",.02,.337,s*.775,1.93,.124,.273);
      pipe("graphite",steps(22,t=>{
        const x=mix(-.92,.961,t);
        return flank(x,.443+.015*x,s,.022);
      }),.005);
      for (const cx of axles) {
        const arch = (t,r,h=0)=>{
          const dx=-r*cos(t*Math.PI);
          return flank(cx+dx,wheelArch(dx,r),s,h);
        };
        const makeLip=t=>[[.439,-.053],[.439,.006],[.449,.015],[.48,.012],[.493,.005],[.498,-.004]]
          .map(([r,h])=>arch(t,r,h));
        const atGround=t=>makeLip(t).map(([x,,z])=>[x,.277,z-.029*s]);
        skin("trim",[atGround(0),...steps(40,makeLip),atGround(1)]);
        skin("liner",steps(40,t=>{
          const v=arch(t,.439,-.04);
          return [v,[v[0],v[1],s*.62],[cx,.326,s*.615]];
        }));
        box("trim",cx+.459,.316,s*.86,.041,.096,.21);
      }
    }

    // Raised hood shoulders and cowl. The cab tapers toward a curved roof.
    const hood=(x,u)=>{
      const rise=curve([[-2.35,.068],[-2.22,.093],[-1.85,.1],[-1.25,.109],[-.8,.102]],x);
      const y=belt(x)+rise*curve([[0,1],[.47,.927],[.626,.805],[.716,1.02],[.78,1],[.91,.47],[1,0]],abs(u));
      return [x,y,flank(x,belt(x),u)[2]];
    };
    skin("pearl",slice.filter(x=>x<=-.73).map(x=>steps(32,t=>hood(x,2*t-1))));
    for(const s of sides) {
      pipe("steel",steps(48,t=>plus(hood(mix(-2.343,-.995,t),s*(.84-.08*t)),[0,.0015,0])),.0042);
    }
    const cabF=v=>-1.11+.798*v+.149*v**5+.213*v**15;
    const cabR=v=>2.286-.45*v-.087*v**6;
    const eave=x=>1.774-.012*(x-.68)**2;
    const cabZ=(x,v)=>mix(flank(x,belt(x),1)[2],.777,v)-.025*v**10
      -.054*max(0,x-1.73)**2;
    const cab=(x,v,s,d=0)=>[x,mix(belt(x)-.003,eave(x),v),s*(cabZ(x,v)+d)];
    const screen=(u,v,rear=false,d=0)=>{
      const direction=rear?1:-1;
      const x=rear?cabR(v):cabF(v);
      return [x+direction*((rear?.094:.137)*(1-u*u)+d),
        cab(x,v,1)[1]+.046*(1-u*u),cabZ(x,v)*u];
    };
    // Leave the panes open so the headrests, dashboard and steering wheel
    // appear through the tinted glazing as the viewing angle changes.
    for(const rear of [false,true]) {
      part=rear?"tailgate":"windshield";
      const pane=(mat,v0,v1,u0,u1,n)=>skin(mat,steps(22,t=>
        steps(n,u=>screen(mix(u0,u1,u),mix(v0,v1,t),rear))));
      const lower=rear?.083:.151, upper=rear?.866:.82;
      pane("pearl",0,lower,-1,1,24);
      pane("pearl",upper,1,-1,1,24);
      for(const s of sides) {
        pane("pearl",lower,upper,.948*s,s,3);
        pane("gap",lower,upper,.924*s,.948*s,2);
      }
      pane("gap",lower,lower+.041,-.924,.924,24);
      pane("gap",upper-.029,upper,-.924,.924,24);
      pane(rear?"privacy":"glass",lower+.041,upper-.029,-.924,.924,24);
    }
    part="glass";
    skin("gap",[[.709,.062],[.743,.112],[.84,.142]].map(([v,r])=>
      steps(10,t=>screen((2*t-1)*r,v,false,.017))));
    for(const s of sides) {
      pipe("trim",steps(16,t=>screen(.415*s+.432-.811*t,.162+.052*t,false,.024)),.008);
    }
    const roof=(x,u,out=0)=>[x,eave(x)+.046*(1-u*u)+out,u*cabZ(x,1)];
    part="roof";
    skin("pearl",steps(25,t=>steps(28,j=>{
      const u=2*j-1;
      const a=roof(mix(cabF(1),cabR(1),t),u);
      a[0]+=mix(-.137,.094,t)*(1-u*u);
      return a;
    })));
    skin("liner",steps(12,t=>steps(18,j=>roof(mix(.05,1.74,t),1.95*j-.975,-.012))));
    for(const [mat,pad,h] of [["gap",0,.005],["tint",.021,.009]]) {
      skin(mat,steps(8,u=>steps(12,t=>roof(mix(.034+pad,.68-pad,u),(t*2-1)*(.696-pad),h))));
    }
    oval("pearl",[1.565,1.808,0],[.11,.022,.043]);
    skin("pearl",[[[1.47,1.816,-.034],[1.47,1.816,.034]],
                  [[1.637,1.871,-.009],[1.637,1.871,.009]],
                  [[1.659,1.812,-.036],[1.659,1.812,.036]]]);

    // Raised black rails: a swept leading foot, two open spans and rear cap.
    for(const s of sides) {
      part="roof_rail";
      const railSection=([x,h,w])=>{
        const y=eave(x)+h;
        return [[-.042,0],[-.038,.74],[-.023,1],[.024,1],[.04,.81],[.044,.2],[.035,0],[-.042,0]]
          .map(([z,k])=>[x,y+w*k,s*(.683+z)]);
      };
      skin("rail",[[-.274,-.029,.013],[-.16,-.004,.038],[-.06,.019,.042],[.135,.045,.036],
        [.46,.054,.036],[.975,.055,.035],[1.4,.053,.038],[1.496,.048,.04],
        [1.545,.021,.039],[1.59,.007,.011]].map(railSection));
      for(const [x,length] of [[-.089,.309],[.558,.193],[1.414,.344]]) {
        skin("trim",[[x-length/2,.001,.012],[x-length*.39,-.006,.049],
          [x+length*.36,-.006,.06],[x+length*.5,.001,.012]].map(railSection));
      }
      pipe("gap",steps(20,t=>roof(mix(.055,1.738,t),s*.905,.003)),.006);
    }

    part="cabin";
    box("liner",.604,1.076,0,3.19,.166,1.735);
    oval("trim",[-.791,1.139,0],[.374,.114,.86],24);
    for(const s of sides) {
      for(const x of [.014,.937]) {
        const z=.456*s;
        oval("trim",[x,1.187,z],[.122,.239,.235]);
        for(const dz of [-.075,.075]) tube("steel",[x,1.407,z+dz],[x,1.547,z+dz],.011,6);
        const rounded=v=>Math.sign(v)*Math.pow(abs(v),.51);
        skin("trim",[[1.401,.54],[1.414,.97],[1.467,1],[1.558,.91],[1.587,.79],[1.59,0]]
          .map(([y,k])=>steps(16,t=>[x+.22*(y-1.38)+.087*k*rounded(cos(TAU*t)),y,z+.14*k*rounded(sin(TAU*t))])));
      }
    }
    const steering=t=>[-.574+.061*sin(t),1.291+.156*sin(t),.487+.171*cos(t)];
    pipe("gap",steps(32,t=>steering(t*TAU)),.019);
    for(const angle of [0,Math.PI,1.5*Math.PI]) pipe("trim",[[-.58,1.28,.487],steering(angle)],.019);
    oval("gap",[-.58,1.28,.487],[.045,.064,.077]);

    for(const s of sides) {
      part="glass";
      const front=v=>curve([[.043,-.951],[.067,-.982],[.107,-.949],[.436,-.65],
        [.662,-.444],[.762,-.331],[.835,-.206],[.883,-.071],[.915,.096],[.934,.247]],v);
      const rear=v=>curve([[.043,.843],[.064,1.176],[.139,1.684],[.162,1.738],
        [.194,1.735],[.787,1.52],[.846,1.486],[.888,1.316],[.934,.871]],v);
      const strip=(mat,start,end,left,right,n,out=0)=>{
        const count=max(2,Math.ceil((end-start)*42));
        skin(mat,steps(count,t=>{
          const v=mix(start,end,t);
          return steps(n,u=>cab(mix(left(v),right(v),u),v,s,out));
        }));
      };
      strip("pearl",0,.043,cabF,cabR,48);
      strip("pearl",.934,1,cabF,cabR,28);
      strip("pearl",.043,.934,cabF,front,5);
      strip("pearl",.043,.934,rear,cabR,8);
      strip("trim",.044,.928,cabF,front,2,-.013);
      strip("trim",.044,.928,rear,cabR,3,-.013);
      const divider=v=>max(front(v),.147+.078*v);
      strip("glass",.043,.934,front,divider,12);
      strip("privacy",.043,.934,divider,rear,17);
      const border=fn=>steps(56,t=>{
        const v=mix(.043,.934,t);
        return cab(fn(v),v,s,.006);
      });
      pipe("gap",border(front),.012);
      pipe("gap",border(rear),.014);
      for(const v of [.043,.934]) {
        pipe("gap",steps(30,t=>cab(mix(front(v),rear(v),t),v,s,.006)),.013);
      }
      strip("paintBlack",.045,.925,v=>.031+.124*v,v=>.238+.037*v,4,.012);
      strip("gap",.045,.927,v=>.133+.081*v,v=>.14+.08*v,1,.014);
      strip("gap",.056,.908,v=>.903+.031*v,v=>.918+.033*v,1,.009);
      strip("paintBlack",.069,.89,v=>1.148-.119*v,v=>1.192-.117*v,3,.011);
      strip("gap",.046,.407,v=>-.712+.095*v,v=>-.692+.095*v,1,.011);
      panel("gap",[cab(-.965,.072,s,.012),cab(-.706,.047,s,.012),cab(-.665,.394,s,.012)]);

      part="body";
      // The seams follow the contours of the doors, not a flat decal.
      for (const [top,base,bow] of [[-.883,-.828,-.057],[.137,.12,-.041],[1.178,1.149,.014]]) {
        const path=steps(56,t=>{
          const y=mix(belt(top)+.023,top>1?.821:.495,t);
          const x=mix(top,base,t)+bow*sin(t*Math.PI);
          return flank(x,y,s,.003);
        });
        pipe("gap",path,.0037);
        if(top<1) pipe("gap",[[.501,.013],[.438,.024],[.396,.021],[.317,.012]]
          .map(([y,d])=>flank(base+.034*(.501-y)/.184,y,s,d)),.004);
      }
      if (s>0) {
        const door=steps(36,t=>{
          const pow=v=>Math.sign(v)*Math.pow(abs(v),.51);
          return flank(1.36+.107*pow(cos(TAU*t)),1.107+.079*pow(sin(TAU*t)),s,.003);
        });
        pipe("graphite",door,.0036);
      }
      for (const [x,key] of [[-.072,"f"],[.9,"r"]]) {
        part="door_"+key+(s>0?"l":"r");
        const p=flank(x,shoulder(x)+.02,s,.01);
        oval("steel",p,[.126,.036,.014]);
        oval("pearl",plus(p,[0,.004,.015*s]),[.119,.022,.024]);
        pipe("chrome",[[-.096,-.004],[.09,.005]].map(([a,b])=>plus(p,[a,b,.037*s])),.006);
        if (key==="f") oval("gap",plus(p,[.063,.002,.035*s]),[.01,.009,.004],8,4);
      }
      part="mirror_"+(s>0?"l":"r");
      pipe("trim",[cab(-.79,.095,s,.014),[-.794,1.211,s*1.016],[-.758,1.248,s*1.085]],.033);
      oval("paintBlack",[-.756,1.281,s*1.093],[.091,.07,.141],20);
      oval("rail",[-.776,1.303,s*1.095],[.081,.055,.14],20);
      oval("steel",[-.691,1.29,s*1.104],[.034,.052,.121]);
      pipe("steel",steps(8,t=>[-.756-.095*cos(t*1.46),1.281,s*(1.088+.14*sin(t*1.46))]),.006);
    }

    addFascias();
    addWheels();
    return [...parts.values()];

    function addFascias() {
      const nose=(z,y,d=0)=>{
        const setback=curve([[.2,.127],[.37,.048],[.55,0],[.713,.003],[.82,.019],[1.23,.034]],y);
        const depth=curve([[0,2.396],[.45,2.385],[.66,2.368],[.76,2.349],[.86,2.282],
          [.915,2.218],[.946,2.144],[.977,2.034]],abs(z));
        const inset=clamp((abs(z)-.50)/.11,0,1)*clamp((y-.79)/.145,0,1);
        return [-depth+setback-d*(1-.59*inset),.65+(y-.65)*.822,z];
      };
      const tail=(z,y,d=0)=>[
        curve([[0,2.435],[.68,2.39],[.81,2.363],[.91,2.312],[.973,2.145]],abs(z))
          +curve([[.2,-.076],[.5,.022],[.74,0],[1.23,-.014]],y)+d,y,z
      ];
      // Each row is [height, left edge, right edge, relief].
      const patch=(fn,mat,rows,n=32)=>skin(mat,rows.map(([y,l,r,d])=>
        steps(n,t=>fn(mix(l,r,t),y,d))));
      const line=(fn,mat,points,r,d)=>pipe(mat,points.map(([z,y])=>fn(z,y,d)),r);
      function emblem(fn,cy,scale,d) {
        const at=([u,v],offset=0)=>fn(u*scale,cy+v*scale,d+offset);
        const ring=steps(40,t=>{
          const pow=v=>Math.sign(v)*Math.pow(abs(v),.51);
          const v=pow(sin(TAU*t));
          return [pow(cos(TAU*t))*(1+.071*v),.806*v];
        });
        panel("paintBlack",ring.map(p=>at(p)));
        pipe("chrome",ring.map(p=>at(p,.005)),.086*scale,8);
        for (const s of sides) {
          skin("chrome",[[-.655,.323,.682],[-.215,.269,.63],[.156,.368,.591],[.718,.61,.729]]
            .map(([v,x,y])=>[at([s*x,v],.012),at([s*y,v],.012)]));
          pipe("chrome",[[s*.51,-.51],[s*.465,0],[s*.664,.656]].map(p=>at(p,.013)),.058*scale);
        }
        pipe("chrome",[at([-.45,-.039],.012),at([0,-.004],.013),at([.45,-.039],.012)],.125*scale);
      }
      part="front_bumper";
      patch(nose,"pearl",[[.378,-.78,.78,-.041],[.404,-.911,.911],[.49,-.957,.957],
        [.63,-.948,.948,.022],[.713,-.935,.935,.021],[.761,-.93,.93],
        [.867,-.92,.92],[1.021,-.897,.897],[1.14,-.864,.864],[1.152,-.788,.788]]);
      skin("pearl",steps(36,t=>{
        const u=2*t-1;
        return [hood(-2.35,u),nose(u*.721,1.201-.069*u*u,.006),nose(u*.788,1.151,.001)];
      }));
      patch(nose,"trim",[[.208,-.755,.755,-.06],[.246,-.876,.876,-.01],
        [.353,-.941,.941,.022],[.426,-.963,.963,.023],[.49,-.956,.956,.016]]);
      patch(nose,"trim",[[.251,-.698,.698,.004],[.366,-.693,.693,.033],
        [.571,-.616,.616,.052],[.65,-.572,.572,.036],[.668,-.558,.558,.023]]);
      patch(nose,"liner",[[.313,-.576,.576,.051],[.35,-.605,.605,.058],
        [.502,-.549,.549,.063],[.537,-.532,.532,.061]]);
      for(const y of [.369,.433,.495]) {
        patch(nose,"trim",[[y,-.546,.546,.066],[y+.011,-.542,.542,.07]]);
      }
      for(let j=-6;j<=6;j++) line(nose,"trim",[[j*.081,.318],[j*.081,.519]],.005,.063);
      patch(nose,"steel",[[.25,-.58,.58,.02],[.28,-.597,.597,.048],[.302,-.586,.586,.06]]);
      for(const s of sides) {
        const f=(u,y,d)=>nose(s*u,y,d);
        patch(f,"paintBlack",[[.358,.632,.935,.029],[.458,.618,.945,.03],
          [.515,.66,.944,.03],[.546,.828,.94,.037],[.713,.875,.927,.036],
          [.753,.893,.92,.027]],12);
        for (const y of [.57,.614,.658]) line(f,"steel",[[.878,y],[.91,y],[.93,y]],.005,.042);
        patch(f,"lamp",[[.403,.696,.879,.043],[.441,.686,.883,.046]],12);
        line(f,"led",[[.711,.424],[.794,.424],[.864,.424]],.008,.053);
        line(f,"trim",[[.643,.432],[.69,.373],[.914,.378],[.942,.492]],.012,.049);
      }

      part="grille";
      patch(nose,"paintBlack",[[.771,-.466,.466,.012],[.79,-.531,.531,.02],
        [.858,-.562,.562,.033],[1.103,-.613,.613,.034],[1.209,-.504,.504,.026]]);
      const bezel=[[-.527,1.167],[-.588,1.1],[-.535,.856],[-.497,.812],[-.455,.806],
        [0,.806],[.455,.806],[.497,.812],[.535,.856],[.588,1.1],[.527,1.167]];
      line(nose,"rim",bezel,.012,.045);
      for(let k=0;k<4;k++) {
        const y=.85+.079*k;
        for(let i=-4;i<=4;i++) {
          const z=i*.131+(k%2?.065:0);
          if (abs(z)>.465+.019*k) continue;
          const hex=[[z-.064,y],[z-.038,y+.033],[z+.038,y+.033],
            [z+.064,y],[z+.038,y-.033],[z-.038,y-.033],[z-.064,y]];
          line(nose,"graphite",hex,.008,.047);
          panel("steel",[hex[1],hex[2],[z+.019,y+.012],[z-.048,y+.015]].map(([a,b])=>nose(a,b,.053)));
        }
      }
      patch(nose,"paintBlack",[[1.124,-.55,.55,.056],[1.168,-.657,.657,.049],
        [1.207,-.52,.52,.04],[1.223,-.481,.481,.026]]);
      line(nose,"steel",[[-.51,1.209],[0,1.21],[.51,1.209]],.009,.044);
      oval("gap",nose(0,.998,.059),[.028,.092,.134]);
      emblem(nose,.998,.11,.091);

      for(const s of sides) {
        part=s>0?"headlight_l":"headlight_r";
        const f=(u,y,d)=>nose(s*u,y,d);
        patch(f,"paintBlack",[[.931,.57,.701,.019],[.959,.567,.852,.027],
          [1.039,.584,.935,.031],[1.15,.546,.958,.035],[1.178,.49,.94,.028]],20);
        patch(f,"tint",[[.963,.582,.73,.04],[.982,.581,.841,.04],
          [1.088,.612,.922,.047],[1.128,.63,.926,.052]],14);
        for(const u of [.633,.70,.767,.834]) {
          const lens=f(u,1.038,.054);
          oval("steel",lens,[.018,.048,.032],12,6);
          oval("lamp",plus(lens,[-.013,.008,0]),[.012,.025,.025],12,6);
        }
        line(f,"chrome",[[.55,1.121],[.73,1.126],[.86,1.134],[.924,1.141]],.016,.061);
        line(f,"led",[[.596,1.102],[.72,1.105],[.84,1.11],[.881,1.114],
          [.862,1.048],[.836,1.003],[.804,.989]],.011,.065);
        line(f,"lamp",[[.928,1.117],[.918,1.066],[.896,1.031]],.008,.051);
        line(f,"gap",[[.572,.936],[.755,.945],[.861,.966],[.918,1.008]],.008,.04);
        const sideLens=[[.923,1.177,-1.821],[.943,1.16,-1.778],[.948,1.132,-1.788],
          [.936,1.048,-1.878],[.92,.96,-2.013],[.874,.923,-2.126]];
        skin("paintBlack",sideLens.map(([u,y,x])=>{
          const edge=f(u,y,.036);
          return [edge,...steps(10,t=>flank(mix(edge[0],x,t),edge[1],s,.015))];
        }));
        skin("amber",[[1.06,-1.805,-1.871],[1.033,-1.838,-1.909],[.949,-1.964,-1.98]]
          .map(([y,l,r])=>[flank(l,y,s,.018),flank(r,y,s,.018)]));
        pipe("rim",[[-1.793,1.079],[-1.931,1.071],[-2.051,1.057]].map(([x,y])=>flank(x,y,s,.015)),.007);
        pipe("graphite",steps(12,t=>flank(mix(-1.978,-1.797,t),mix(.928,.756,t),s,.004)),.003);
      }

      part="tailgate";
      patch(tail,"pearl",[[.467,-.871,.871,-.035],[.577,-.928,.928,.004],
        [.69,-.938,.938],[.783,-.919,.919,-.002],[1.075,-.916,.916],[1.185,-.879,.879],
        [1.256,-.812,.812,-.009]]);
      skin("pearl",steps(30,t=>{
        const u=2*t-1;
        return [tail(.812*u,1.256,-.009),screen(u,.034,true)];
      }));
      patch(tail,"paintBlack",[[1.047,-.805,.805,.011],[1.092,-.807,.807,.018]]);
      line(tail,"steel",[[-.78,1.09],[0,1.092],[.78,1.09]],.008,.022);
      emblem(tail,1.104,.074,.028);
      patch(tail,"steel",[[.827,-.231,.231,.018],[.978,-.231,.231,.021]]);
      patch(tail,"trim",[[.838,-.216,.216,.023],[.964,-.216,.216,.026]]);
      line(tail,"gap",[[-.773,1.146],[-.771,.747],[-.735,.716],[0,.711],
        [.735,.716],[.771,.747],[.773,1.146]],.005,.01);
      pipe("trim",[screen(.29,.21,true,.036),screen(0,.216,true,.034),screen(-.48,.221,true,.055)],.015);
      box("liner",2.256,.389,0,.14,.177,1.54);
      patch(tail,"trim",[[.245,-.763,.763,-.021],[.279,-.771,.771,.012],
        [.361,-.768,.768,.026],[.48,-.773,.773,.033],[.56,-.773,.773,.038],
        [.599,-.77,.77,.031],[.646,-.77,.77,.019]]);
      patch(tail,"steel",[[.258,-.511,.511,.033],[.311,-.53,.53,.055],[.419,-.469,.469,.052]]);
      for(const s of sides) {
        const f=(z,y,d)=>tail(s*z,y,d);
        tube("chrome",f(.714,.315,.004),f(.714,.315,.07),.073,20);
        tube("liner",f(.714,.315,.071),f(.714,.315,.073),.059,20);
        part=s>0?"taillight_l":"taillight_r";
        patch(f,"red",[[.969,.778,.871,.014],[1.026,.778,.928,.018],[1.158,.778,.949,.015],
          [1.207,.778,.936,.01]],12);
        line(f,"ruby",[[.795,.994],[.862,1.004],[.902,1.133],[.883,1.18],[.792,1.18]],.011,.025);
        patch(f,"lamp",[[1.035,.786,.866,.028],[1.148,.786,.881,.028]],8);
        const lightShape=[[.971,2.19],[.997,2.12],[1.054,2.047],[1.113,1.989],
          [1.179,1.908],[1.195,1.91],[1.208,2.068],[1.209,2.20]];
        skin("red",lightShape.map(([y,x])=>[
          ...steps(10,t=>flank(mix(x,2.242,t),y,s,.017)),f(.89,y,.022),f(.846,y,.018)]));
        pipe("gap",lightShape.map(([y,x])=>flank(x,y,s,.021)),.005);
        pipe("ruby",[[2.227,1.005],[2.177,1.029],[2.16,1.135],[2.177,1.166],[2.237,1.17]]
          .map(([x,y])=>flank(x,y,s,.03)),.012);
        pipe("gap",[[2.142,1.012],[2.112,1.148],[1.975,1.161]].map(([x,y])=>flank(x,y,s,.024)),.006);
        pipe("graphite",steps(18,t=>flank(mix(2.053,1.792,t),mix(1.051,.748,t),s,.004)),.003);
        part="rear_bumper";
        // The rocker sweeps up around the corner into the rear valance.
        const corner=[[1.904,.96,.318,.52],[1.95,.993,.33,.545],[2.113,.989,.351,.56],
          [2.166,.983,.356,.569],[2.193,.978,.355,.65],[2.22,.973,.35,.669],
          [2.282,.96,.338,.67],[2.339,.942,.321,.667],[2.386,.899,.296,.661],
          [2.414,.833,.272,.65],[2.419,.758,.246,.646]];
        skin("trim",corner.map(([x,z,y0,y1])=>[[0,-.045],[.116,-.016],[.41,.003],[.82,.008],[.94,.006],[1,-.005]]
          .map(([u,d])=>[x+d*max(0,(x-2.2)*5),mix(y0,y1,u),s*(z+d)])));
        const reflector=(y,offset)=>[[2.208,.978],[2.24,.973],[2.28,.964],
          [2.345,.945],[2.391,.902],[2.427,.84],[2.444,.78],[2.446,.725]]
          .map(([x,z])=>[x+offset,y,s*(z+offset)]);
        skin("paintBlack",[reflector(.455,.006),reflector(.61,.011)]);
        skin("red",[reflector(.482,.015),reflector(.578,.018)]);
        skin("lamp",[reflector(.486,.02).slice(2,6),reflector(.57,.022).slice(2,6)]);
      }
      part="spoiler";
      skin("pearl",steps(28,t=>{
        const u=t*2-1, p=screen(u,1,true);
        return [roof(1.66,u,.004),p,[p[0]+.236,p[1]-.011,p[2]],[p[0]+.25,p[1]-.036,p[2]]];
      }));
      skin("gap",steps(28,t=>{
        const p=screen(t*2-1,1,true);
        return [[p[0]+.25,p[1]-.036,p[2]],screen(t*2-1,.846,true,.013)];
      }));
      box("red",2.098,1.753,0,.015,.019,.55);
    }

    function addWheels() {
      for (const s of sides) for(const x of axles) {
        part=`wheel_${x<0?"f":"r"}${s>0?"l":"r"}`;
        const at=(r,t,d)=>[x+r*cos(t),tire+r*sin(t),s*(track+d)];
        const spin=(mat,shape,n=48)=>skin(mat,steps(n,t=>shape.map(([r,d])=>at(r,t*TAU,d))));
        spin("rubber",[[.231,-.105],[.311,-.129],[.352,-.12],[.372,-.093],[.377,-.07],
          [.377,.072],[.371,.098],[.354,.119],[.337,.13],[.312,.135],[.275,.134],[.248,.124]],64);
        for(const d of [-.06,-.012,.045]) spin("tread",[[.3774,d-.005],[.3774,d+.005]]);
        for(const r of [.276,.319,.331]) spin("tread",[[r,.135],[r+.003,.135]],56);
        for(let j=0;j<72;j++) {
          const a=TAU*j/72;
          panel("tread",[at(.3775,a,.064),at(.373,a+.019,.096),at(.35,a+.052,.125),
            at(.35,a+.067,.125),at(.373,a+.034,.096),at(.3775,a+.015,.064)]);
        }
        spin("gap",[[.261,.12],[.252,.136],[.246,.132],[.233,.115],[.23,.01],[0,.01]],64);
        spin("graphite",[[.076,.066],[.156,.073],[.194,.071],[.195,.046]],36);
        box("steel",x+.119,.416,s*(track+.081),.068,.173,.034);
        // Each broad black spoke has a flat end and a continuous milled
        // border. Adjacent root points meet at 36 degrees around the hub.
        const spoke=[[.114,.083,.089,.065],[.138,.057,.12,.033],
          [.219,.057,.208,.033],[.239,.053,.218,.031],[.245,.036,.222,.021],[.248,0,.223,0]];
        for(let j=0;j<5;j++) {
          const a=TAU*j/5+Math.PI/2;
          const local=(r,q,d)=>[x+r*cos(a)-q*sin(a),tire+r*sin(a)+q*cos(a),s*(track+d)];
          for(const k of [-1,1]) {
            skin("trim",spoke.map(([r,q])=>[local(r,k*q,.075),local(r,k*q,.14)]));
            skin("alloy",spoke.map(([r,q,u,v])=>[local(r,k*q,.14),local(u,k*v,.143)]));
            skin("paintBlack",spoke.map(([,,u,v])=>[local(u,k*v,.143),local(u,k*v,.128),local(u,0,.125)]));
          }
          tube("liner",at(.062,a,.126),at(.062,a,.148),.016,8);
          tube("chrome",at(.062,a,.148),at(.062,a,.154),.01,6);
        }
        spin("gap",[[.115,.114],[.089,.137],[.042,.138],[.033,.15],[0,.15]],30);
        for(const k of [-1,1]) box("alloy",x+.013*k,tire,s*(track+.153),.007,.039,.003);
        box("alloy",x,tire,s*(track+.153),.027,.006,.004);
      }
    }
  }

  // A longer lens keeps the side silhouette close to the reference photo.
  // Draw the body and contact shadows first, then tint the glazing over them.
  const lens=15.5;
  const vertexShader = `
    attribute vec3 point, normal;
    attribute vec4 paint;
    uniform mat3 view;
    uniform vec4 frame;
    varying vec3 position, eye, surface;
    varying vec4 finish;
    void main() {
      position = point;
      finish = paint;
      surface = view * normal;
      vec3 p = view * (point - vec3(0., .94, 0.));
      eye = vec3(0., 0., ${lens}) - p;
      float w = eye.z / ${lens};
      gl_Position = vec4(p.xy * frame.xy + frame.zw * w, -p.z * .2, w);
    }`;
  const fragmentShader = `
    precision highp float;
    varying vec3 position, eye, surface;
    varying vec4 finish;
    float band(float x, float width) { return 1. - smoothstep(0., width, abs(x)); }
    void main() {
      if (finish.a < 0.) {
        vec2 edge = abs(position.xz) - vec2(1.99, .64);
        float shadow = .8 * (1. - smoothstep(.0, .83, length(max(edge, vec2(0.)))));
        vec2 tire = abs(vec2(abs(position.x - .02) - 1.41, abs(position.z) - .84));
        shadow += .75 * (1. - smoothstep(.04, .44, length(tire * vec2(.86,1.1))));
        gl_FragColor = vec4(.004, .009, .018, min(.97, shadow));
        return;
      }
      vec3 v = normalize(eye);
      vec3 n = normalize(surface);
      if (dot(n,v) < 0.) n = -n;
      vec3 r = reflect(-v, n);
      float h = position.y;
      float edge = pow(1. - clamp(dot(n,v), 0., 1.), 3.);
      float key = max(0., dot(n, vec3(-.57,.65,.50)));
      float top = max(n.y, 0.);
      float rim = max(0., dot(n, vec3(.82,.54,-.19)));
      float strip = band(r.y - .45 + .11*r.x, .15);
      float box = smoothstep(.53,.95,r.y) + .6*band(r.x+.86,.18)*smoothstep(-.4,.4,r.y);
      vec3 cold = vec3(.72,.86,1.);
      vec3 base = finish.rgb;
      vec3 color;
      float side = abs(position.z);
      vec2 hub = vec2(abs(position.x-.02)-1.41,h-.377);
      float radius = length(hub);
      if (finish.a < .5) {
        color = base * (.46 + .60*key + .51*rim + .22*top);
        color += cold * (.083*strip + .054*box + .077*edge);
        color += cold * .055 * band(radius-.33,.038)*smoothstep(.92,.975,side);
      } else if (finish.a < 1.5) {
        // A broad pearl highlight above the shoulder, cool reflected floor below.
        float lift = smoothstep(.33,1.16,h);
        float light = .54 + .205*lift + .19*key + .14*rim;
        light += .11*strip + .055*box + .045*edge;
        light -= .13*band(r.y+.38,.32) + .056*band(h-.53,.16);
        light += .07*band(eye.x+.7*eye.y,.85) + .055*band(h-1.03,.044);
        float upper = .87 + .13*band(r.y-.54,.58) + .085*band(eye.x+.9*eye.y-.65,.72);
        upper += .095*band(side-.6,.12) - .06*band(side-.46,.19);
        light = mix(light,upper,smoothstep(.76,.98,top));
        float flank = smoothstep(.85,.93,side);
        float crease = h - 1.086 - .065*position.x;
        float doors = flank * smoothstep(-1.19,-.93,position.x) * (1.-smoothstep(.89,1.48,position.x));
        float flare = pow(pow(abs(hub.x),2.38)+pow(max(0.,hub.y)/1.065,2.38),1./2.38);
        light -= .173*(1.-smoothstep(.581,.613,flare))*flank;
        light -= .079*band(h-.784,.24)*flank;
        light += doors*(.072*band(crease+.035,.043) - .18*band(crease-.001,.033) + .112*band(h-.585,.086));
        light -= .055*band(h-1.204-.047*position.x,.042)*flank;
        color = base * min(light,1.05) * mix(vec3(.85,.91,1.),vec3(1.,1.,.995),smoothstep(.5,1.,light));
      } else if (finish.a < 2.5) {
        // Tinted glass reflects long studio softboxes and the shaded ceiling.
        float sweep = r.x*.36 + .57*r.y + eye.x + eye.y*.83;
        float reflection = .032 + .055*top + .1*edge + .115*smoothstep(1.28,1.75,h);
        reflection += .17*band(sweep-1.01,.63) + .041*band(sweep-1.6,.09);
        reflection += .114*band(sweep+1.12,.91) + .058*band(sweep+.37,.09);
        reflection *= .37 + .63*smoothstep(1.25,1.79,h);
        reflection *= .8 + .2*smoothstep(1.3,1.46,h);
        color = base*.64 + cold*reflection;
      } else if (finish.a < 3.5) {
        float gloss = .27 + .37*key + .33*rim + .36*smoothstep(-.16,.19,r.y);
        gloss += .38*band(r.y+.045,.19) + .18*band(h-.47,.13);
        color = base * gloss + cold * (.29*strip + .18*box + .16*edge);
        if (side>.93 && radius<.257 && base.r>.6) {
          color = base*(.87+.17*key+.085*strip);
        }
      } else if (finish.a < 4.5) {
        color = base;
      } else {
        float sky = smoothstep(1.26,1.79,h);
        float sweep = band(eye.x-.85*eye.y-.31*r.x-1.,.81);
        float glare = .088*sweep + .045*band(r.y-.21,.29) + .055*edge;
        color = base*(1.31-.61*sky) + cold*glare;
        gl_FragColor = vec4(color,base.r>.25 ? .62 : .81);
        return;
      }
      // Occlusion at ground level, inside the arches, and under the mirrors.
      float well = 1. - smoothstep(.37,.485,radius);
      color *= 1. - .68 * well * (1. - smoothstep(.89, .994, side));
      color *= .48 + .52*smoothstep(-.03,.18,h);
      color *= 1. - .24*band(position.x+.707,.19)*band(h-1.15,.084)*smoothstep(.84,.94,side);
      gl_FragColor = vec4(color,1.);
    }`;

  let geometry;
  function packGeometry() {
    const groups = buildPassport();
    const vertices = [], solid = [], glazing = [];
    for (const {positions, normals, finish, indices: faces} of groups) {
      const start = vertices.length / 10;
      for (let i=0;i<positions.length;i+=3) {
        vertices.push(positions[i],positions[i+1],positions[i+2],
          normals[i],normals[i+1],normals[i+2], ...paints[finish]);
      }
      const batch=paints[finish][3]===5 ? glazing : solid;
      for (const index of faces) batch.push(start+index);
    }
    const floor = vertices.length / 10;
    for (const x of [-3.2,3.2]) for (const z of [-1.7,1.7]) {
      vertices.push(x,0,z, 0,1,0, 0,0,0,-1);
    }
    if (floor+4>65536) throw new Error("Passport mesh exceeds 16-bit index range");
    const ground=[floor,floor+1,floor+2, floor+2,floor+1,floor+3];
    return {vertices:new Float32Array(vertices), indices:new Uint16Array(solid.concat(ground,glazing)),
      solidCount:solid.length, glassCount:glazing.length};
  }

  // Keep the car centred through the turn, including foreshortened views.
  // The Canvas renderer can reuse the projected coordinates for rasterizing.
  function camera(angle,width,height,projected) {
    const {vertices}=geometry;
    const s=sin(angle), c=cos(angle), pitch=.045+.098*s*s;
    const a=sin(pitch), b=cos(pitch);
    let left=Infinity, right=-Infinity, top=-Infinity, bottom=Infinity;
    for (let i=0;i<vertices.length;i+=10) {
      const x=vertices[i], y=vertices[i+1]-.94, z=vertices[i+2];
      const depth=-s*x+c*z, distance=depth*b+y*a, w=1-distance/lens;
      const u=(c*x+s*z)/w, v=(b*y-a*depth)/w;
      if (vertices[i+9]>=0) {
        left=min(left,u); right=max(right,u); bottom=min(bottom,v); top=max(top,v);
      }
      if (projected) {
        projected[i]=u;
        projected[i+1]=v;
        projected[i+2]=distance/w;
      }
    }
    const scale=min(.88*width/(right-left), .84*height/(top-bottom));
    return {
      view:[c,s*a,-s*b, 0,b,a, s,-c*a,c*b], scale,
      dx:-(left+right)*scale/2, dy:.008*height-(top+bottom)*scale/2,
    };
  }

  function makeRenderer(gl) {
    const program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertexShader],[gl.FRAGMENT_SHADER,fragmentShader]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(error);
    }
    gl.useProgram(program);
    const {vertices,indices,solidCount,glassCount} = geometry;
    const points = gl.createBuffer(), triangles = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,points);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    for(const [name,count,offset] of [["point",3,0],["normal",3,12],["paint",4,24]]) {
      const index=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,count,gl.FLOAT,false,40,offset);
    }
    const view=gl.getUniformLocation(program,"view"), frame=gl.getUniformLocation(program,"frame");
    gl.enable(gl.DEPTH_TEST);

    return {
      draw(angle) {
        const {width,height}=gl.canvas;
        const shot=camera(angle,width,height), {scale,dx,dy,view:matrix}=shot;
        gl.uniformMatrix3fv(view,false,matrix);
        gl.uniform4f(frame,2*scale/width,2*scale/height,2*dx/width,2*dy/height);
        gl.viewport(0,0,width,height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES,solidCount+6,gl.UNSIGNED_SHORT,0);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.drawElements(gl.TRIANGLES,glassCount,gl.UNSIGNED_SHORT,(solidCount+6)*indices.BYTES_PER_ELEMENT);
        gl.disable(gl.BLEND);
        return shot;
      },
      dispose() {
        gl.deleteBuffer(points);
        gl.deleteBuffer(triangles);
        gl.deleteProgram(program);
      },
    };
  }

  // Wall tablets and embedded WebViews can disable WebGL. In that case use
  // the same mesh, with per-vertex lighting and a small software depth buffer.
  function makeCanvasRenderer(ctx) {
    const {vertices,indices,solidCount}=geometry;
    const p=new Float32Array(vertices.length);
    let image, depth;
    function draw(angle) {
      const {width,height}=ctx.canvas;
      if (!image || width!==image.width || height!==image.height) {
        image=ctx.createImageData(width,height);
        depth=new Float32Array(width*height);
      }
      image.data.fill(0);
      depth.fill(-Infinity);
      const shot=camera(angle,width,height,p), {view,dx,dy,scale}=shot;
      for (let i=0;i<p.length;i+=10) {
        const u=p[i], v=p[i+1], kind=vertices[i+9];
        p[i]=width/2+dx+scale*u;
        p[i+1]=height/2-dy-scale*v;
        if (kind<0) continue;
        const x=vertices[i+3], y=vertices[i+4], z=vertices[i+5];
        const nx=view[0]*x+view[6]*z, ny=view[1]*x+view[4]*y+view[7]*z;
        const nz=view[2]*x+view[5]*y+view[8]*z;
        const sign=lens*nz>u*nx+v*ny ? 1 : -1;
        const key=max(0,sign*(-.57*nx+.65*ny+.50*nz));
        const h=vertices[i+1], sky=max(0,sign*ny), shine=max(0,1-abs(ny*nz-.23)*7);
        let light=.51+.55*key+.26*sky, gloss=.04*shine;
        if (kind===1) {
          light=.56+.18*key+.13*sky+.18*clamp(h-.25,0,1);
          gloss=.085*shine;
        } else if (kind===2) {
          light=.66;
          gloss=max(0,h-1.24)*(.32+.17*cos(u*5+v*4));
        } else if (kind===3) {
          light=.52+.44*key+.33*sky;
          gloss=.12*shine;
        } else if (kind===4) light=1;
        else if (kind===5) {
          light=1.14-.57*clamp((h-1.26)/.53,0,1);
          gloss=.048*(1+cos(4*u+v*3));
        }
        light*=clamp(.48+h*1.8,0,1);
        const cool=kind===1 ? clamp((.99-light)*.38,0,.14) : 0;
        p[i+3]=255*(vertices[i+6]*light*(1-cool)+.72*gloss);
        p[i+4]=255*(vertices[i+7]*light*(1-cool*.55)+.86*gloss);
        p[i+5]=255*(vertices[i+8]*light+gloss);
      }

      // Depth-test solid triangles. Soft shadows are composited behind them.
      for(let k=0;k<indices.length;k+=3) {
        if(k===solidCount) k+=6;
        const a=10*indices[k], b=10*indices[k+1], c=10*indices[k+2];
        const opacity=k<solidCount ? 1 : vertices[a+6]>.25 ? .62 : .81;
        const ax=p[a], ay=p[a+1], bx=p[b], by=p[b+1], cx=p[c], cy=p[c+1];
        const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
        if (abs(det)<.00001) continue;
        const x0=max(0,Math.ceil(min(ax,bx,cx))), x1=min(width-1,max(ax,bx,cx));
        const y0=max(0,Math.ceil(min(ay,by,cy))), y1=min(height-1,max(ay,by,cy));
        for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
          const wa=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det;
          const wb=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det;
          const wc=1-wa-wb;
          if (wa<0 || wb<0 || wc<0) continue;
          const j=y*width+x, d=wa*p[a+2]+wb*p[b+2]+wc*p[c+2];
          if (d<=depth[j]) continue;
          depth[j]=d;
          for (let channel=0;channel<3;channel++) {
            const m=3+channel;
            const lit=wa*p[a+m]+wb*p[b+m]+wc*p[c+m];
            image.data[4*j+channel]=mix(image.data[4*j+channel],lit,opacity);
          }
          image.data[4*j+3]=255;
        }
      }
      ctx.putImageData(image,0,0);
      ctx.save();
      ctx.globalCompositeOperation="destination-over";
      for(const [x,z,size] of [[0,0,2.8],[-1.39,-.84,.5],[-1.39,.84,.5],[1.43,-.84,.5],[1.43,.84,.5]]) {
        const w=1-(view[2]*x-.94*view[5]+view[8]*z)/lens;
        const tx=width/2+dx+scale*(view[0]*x+view[6]*z)/w;
        const ty=height/2-dy-scale*(view[1]*x-.94*view[4]+view[7]*z)/w;
        ctx.setTransform(size*scale/w,0,0,size*scale*.22/w,tx,ty);
        const shade=ctx.createRadialGradient(0,0,0,0,0,1);
        shade.addColorStop(0,"#000e"); shade.addColorStop(.55,"#000a"); shade.addColorStop(1,"#0000");
        ctx.fillStyle=shade;
        ctx.fillRect(-1,-1,2,2);
      }
      ctx.restore();
      return shot;
    }
    return {draw,dispose() {}};
  }

  const template = document.createElement("template");
  template.innerHTML = `
    <style>
      :host { display:block; min-width:0; container-type:inline-size; color-scheme:dark }
      * { box-sizing:border-box }
      ha-card {
        --pad:clamp(16px,5.6cqw,34px);
        display:block; overflow:hidden; position:relative; isolation:isolate;
        font:normal 14px/1.25 system-ui,sans-serif; text-align:left;
        background:#101419; color:#f6f8fb; border:1px solid #ffffff24; border-radius:22px;
        box-shadow:0 4px 14px #0002; -webkit-tap-highlight-color:transparent;
      }
      .studio {
        background:
          radial-gradient(ellipse 76% 49% at 47% 43%,#60748665,transparent 92%),
          linear-gradient(180deg,#1b2027 0%,#242e39 46%,#36424e 55%,#222a33 73%,#14191f 100%);
      }
      header { display:flex; align-items:center; gap:clamp(9px,2.8cqw,16px);
        padding:var(--pad) var(--pad) 0 }
      .badge { width:clamp(32px,9.2cqw,50px); flex:none; filter:drop-shadow(0 2px 2px #0006) }
      h2 { margin:0; font:650 clamp(17px,5cqw,29px)/1.18 system-ui,sans-serif; letter-spacing:-.04em }
      .trim { color:#bac4d0; font-size:clamp(11px,2.8cqw,15px); margin-top:5px }
      .source { display:inline-flex; align-items:center; flex:none; gap:.55em; margin-left:auto;
        border-radius:24px; border:1px solid #6de5dc40; background:#2db4a113;
        padding:.48em .86em; font-size:clamp(10px,2.5cqw,13px); color:#89efe2; font-weight:550 }
      .source::before { content:""; width:.52em; height:.52em; border-radius:50%;
        background:currentColor; box-shadow:0 0 8px #7ceee68c }
      .stage { position:relative; isolation:isolate; width:100%; max-width:720px; margin:0 auto;
        aspect-ratio:1.79; user-select:none; -webkit-user-select:none;
        cursor:grab; touch-action:pan-y pinch-zoom; outline-offset:-5px }
      .stage::before {
        content:""; position:absolute; inset:46% 0 -2%; pointer-events:none;
        background:radial-gradient(ellipse 58% 50%,#9fbbd775,#9fbbd732 63%,transparent);
      }
      canvas { display:block; position:relative; width:100%; height:100% }
      .stage:active { cursor:grabbing }
      nav { display:flex; align-items:center; justify-content:center; gap:clamp(0px,2cqw,10px);
        height:42px; padding-bottom:10px }
      button { font:inherit; color:inherit; border:0; padding:0; cursor:pointer; background:none }
      button:focus-visible,.stage:focus-visible { outline:2px solid #60eade }
      nav button { width:44px; height:40px; display:grid; place-content:center; border-radius:24px;
        color:#aebcc8; transition:background .18s,color .18s }
      nav button:hover,nav button:active { color:white; background:#ffffff0e }
      #reset { width:58px; color:#d1dce5; font-size:14px; font-weight:600; justify-items:center }
      #reset svg { margin-top:-4px }
      .fuel { --accent:#5bf5d8; --start:#1bb8c6; display:block; width:100%;
        border-top:1px solid #ffffff12; background:linear-gradient(120deg,#151b21,#101419);
        padding:clamp(15px,4cqw,24px) var(--pad) clamp(18px,4.6cqw,28px);
        outline-offset:-4px; text-align:left }
      .fuel.low { --accent:#ffcb68; --start:#fc8646 }
      .fuel.off { --accent:#a5b2c0; --start:#7d8794 }
      .fuel:disabled { cursor:default }
      .row { display:flex; align-items:center; gap:clamp(8px,2.4cqw,14px);
        font-size:clamp(15px,3.9cqw,22px); font-weight:550; letter-spacing:-.025em }
      .pump { color:var(--accent); width:1.26em; height:1.26em }
      .details { width:.85em; height:.85em; margin-left:-.33em; color:#8593a3 }
      .fuel:hover:not(:disabled) .details { color:white }
      .fuel:disabled .details { visibility:hidden }
      .value { margin-left:auto; line-height:1; letter-spacing:-.055em; font-weight:600;
        font-size:clamp(31px,8.8cqw,50px); font-variant-numeric:tabular-nums }
      .value small { color:var(--accent); font-size:.6em; margin-left:.12em; letter-spacing:-.04em }
      .off .value { font-size:.92em; letter-spacing:0; color:var(--accent); font-weight:500 }
      .off .row { min-height:clamp(31px,8.8cqw,50px) }
      .track { position:relative; display:block; height:clamp(11px,3cqw,18px);
        margin:clamp(12px,3.3cqw,20px) 0 10px; background:#35404b; border-radius:3px }
      .fill { position:absolute; inset:0; background:linear-gradient(90deg,var(--start),var(--accent));
        clip-path:inset(0 calc(100% - var(--level)) 0 0); border-radius:inherit }
      .track::before { content:""; position:absolute; inset:2px auto 2px 0; width:var(--level);
        background:linear-gradient(90deg,var(--start),var(--accent)); filter:blur(8px); opacity:.36 }
      .track::after { content:""; position:absolute; inset:0;
        background:repeating-linear-gradient(to right,transparent 0 calc(2.5% - 2px),#13191f calc(2.5% - 2px) 2.5%) }
      .scale { display:flex; justify-content:space-between; color:#909eae;
        font:500 clamp(12px,3cqw,16px)/1 system-ui,sans-serif }
      .scale b { font-weight:600; font-size:.86em; color:#c7d1dc }
      .off .track { opacity:.38 }
      [hidden] { display:none }
      @container (max-width:375px) {
        .trim { font-size:10.5px }
        header { gap:8px }
        .source { padding:.44em .65em }
      }
      @container (max-width:339px) { .badge { display:none } }
      @container (max-width:290px) {
        header,.row { flex-wrap:wrap }
        .source { margin:4px auto 0 0 }
        .value { font-size:26px }
      }
    </style>
    <ha-card>
      <div class="studio">
        <header>
          <svg class="badge" viewBox="0 0 58 48" aria-hidden="true">
            <defs><linearGradient id="silver" x2="0" y2="1">
              <stop stop-color="#fff"/><stop offset=".42" stop-color="#dbe1e8"/>
              <stop offset=".58" stop-color="#a3b0be"/><stop offset="1" stop-color="#f9fbfe"/>
            </linearGradient></defs>
            <path d="M29 3C6 3 2 4 3 19l1 13c1 11 3 12 25 12s24-1 25-12l1-13C56 4 52 3 29 3Z"
              fill="none" stroke="url(#silver)" stroke-width="3.3"/>
            <path d="M11 8h4.5l4.3 10q1 2.6 4.6 2.6h9.2q3.6 0 4.6-2.6l4.3-10H47l-3.5 31H37l-1.1-8.2q-.5-3-3.5-3h-6.8q-3 0-3.5 3L21 39h-6.5Z"
              fill="url(#silver)"/>
          </svg>
          <div><h2>Honda Passport</h2><div class="trim">2023 EX-L &nbsp;·&nbsp; Platinum White Pearl</div></div>
          <span class="source">Simulated</span>
        </header>
        <div class="stage" tabindex="0" role="img" aria-label="Pearl-white 2023 Honda Passport EX-L. Drag horizontally or use the left and right arrows to rotate. Home resets the view.">
          <canvas></canvas>
        </div>
        <nav aria-label="3D view">
          <button id="left" aria-label="Rotate left" title="Rotate left">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m12 4-6 6 6 6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button id="reset" aria-label="Reset view" title="Reset view">360°
            <svg width="42" height="10" viewBox="0 0 42 10" aria-hidden="true"><path d="M6 1C-8 9 49 9 36 1M12 3l-6-2 1 5" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.4"/></svg>
          </button>
          <button id="right" aria-label="Rotate right" title="Rotate right">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m8 4 6 6-6 6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </nav>
      </div>
      <button class="fuel off" style="--level:0%" disabled>
        <span class="row">
          <svg class="pump" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <path d="M2 21h14M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 10h10m0 3h1.5a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8L18 4.5M19 6v3a1.5 1.5 0 0 0 1.5 1.5h1"/>
          </svg>
          Fuel level
          <svg class="details" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span class="value" aria-live="polite"><span id="reading">Unavailable</span><small hidden>%</small></span>
        </span>
        <span class="track" aria-hidden="true"><span class="fill"></span></span>
        <span class="scale" aria-hidden="true"><b>E</b><span>¼</span><span>½</span><span>¾</span><b>F</b></span>
      </button>
    </ha-card>`;

  const initialAngle = -.202;
  class PassportFuelCard extends HTMLElement {
    static getStubConfig() { return {entity:SIM}; }
    static getConfigForm() {
      return {schema:[{name:"entity", required:true, selector:{entity:{domain:"sensor"}}}]};
    }
    getCardSize() { return Math.ceil((this.offsetHeight || 450)/50); }
    getGridOptions() { return {columns:12, min_columns:9}; }

    constructor() {
      super();
      const root = this.attachShadow({mode:"open"});
      root.append(template.content.cloneNode(true));
      const stage = this.stage = root.querySelector(".stage");
      this.canvas = root.querySelector("canvas");
      this.angle = initialAngle;
      this.fuel = root.querySelector(".fuel");
      this.fuel.onclick = () => this.dispatchEvent(new CustomEvent("hass-more-info", {
        detail:{entityId:this.entity}, bubbles:true, composed:true,
      }));
      root.querySelector("#left").onclick = () => this.turn(-TAU/8);
      root.querySelector("#right").onclick = () => this.turn(TAU/8);
      root.querySelector("#reset").onclick = () => this.turn(0);
      stage.onkeydown = event => {
        const step = {ArrowLeft:-TAU/24,ArrowRight:TAU/24,Home:0}[event.key];
        if (step === undefined) return;
        event.preventDefault();
        this.turn(step);
      };
      stage.onpointerdown = event => {
        if (!event.isPrimary || event.button !== 0) return;
        this.motion = null;
        stage.setPointerCapture(event.pointerId);
        this.start = {x:event.clientX,angle:this.angle};
      };
      stage.onpointermove = event => {
        if (!this.start || !stage.hasPointerCapture(event.pointerId)) return;
        this.angle = this.start.angle + (event.clientX-this.start.x)*TAU/stage.clientWidth;
        this.redraw();
      };
      stage.onlostpointercapture = () => { this.start=null; };
      this.canvas.addEventListener("webglcontextlost", () => {
        if (this.isConnected) this.useCanvas();
      }, {once:true});
      this.resize = new ResizeObserver(() => this.redraw());
    }

    connectedCallback() {
      this.setupViewer();
      this.resize.observe(this.stage);
    }
    disconnectedCallback() {
      this.resize.disconnect();
      cancelAnimationFrame(this.frame);
      this.frame = this.motion = this.start = null;
      this.renderer?.dispose();
      this.renderer = null;
    }
    setupViewer() {
      geometry ??= packGeometry();
      try {
        const gl = this.canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false});
        if (gl && !gl.isContextLost()) this.renderer = makeRenderer(gl);
      } catch (error) {
        console.warn("Passport: using Canvas instead of WebGL.",error);
      }
      if (!this.renderer) this.useCanvas();
      else this.redraw();
    }
    useCanvas() {
      // A canvas with an existing WebGL context cannot switch to 2D.
      const canvas = document.createElement("canvas");
      this.canvas.replaceWith(canvas);
      this.canvas = canvas;
      this.renderer = makeCanvasRenderer(canvas.getContext("2d"));
      this.redraw();
    }
    turn(delta) {
      const target = delta ? (this.motion?.target ?? this.angle)+delta : initialAngle;
      const arc = Math.atan2(sin(target-this.angle),cos(target-this.angle));
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this.angle = target;
        this.motion = null;
      } else {
        this.motion = {start:performance.now(),from:this.angle,arc,target};
      }
      this.redraw();
    }
    redraw() {
      if (!this.renderer || this.frame != null) return;
      this.frame = requestAnimationFrame(now => {
        this.frame = null;
        const {canvas,motion} = this;
        if (!this.renderer || !canvas.clientWidth) return;
        if (motion) {
          const t=clamp((now-motion.start)/330,0,1);
          this.angle=motion.from+motion.arc*(1-(1-t)**3);
          if (t<1) this.redraw();
          else this.motion = null;
        }
        const scale=min(1440/canvas.clientWidth,max(2,devicePixelRatio));
        const w=Math.round(canvas.clientWidth*scale), h=Math.round(canvas.clientHeight*scale);
        if (canvas.width!==w || canvas.height!==h) {
          canvas.width=w; canvas.height=h;
        }
        const shot = this.renderer.draw(this.angle);

        // Tell the page where the car now is, so the Android app can place exhaust
        // behind it. The Home Assistant dashboard ignores this message.
        const {view,dx,dy} = shot, zoom = shot.scale/scale;
        this.dispatchEvent(new CustomEvent("car-drawn", {detail:{
          rearFacing: view[2] > 0,
          pixelsPerMeter: zoom,
          // Turns a point on the car (metres) into a point on the canvas (CSS pixels).
          project: ([x,y,z]) => {
            y -= .94;
            const away = 1-(view[2]*x+view[5]*y+view[8]*z)/lens;
            return [
              canvas.clientWidth/2 + dx/scale + zoom*(view[0]*x+view[6]*z)/away,
              canvas.clientHeight/2 - dy/scale - zoom*(view[1]*x+view[4]*y+view[7]*z)/away,
            ];
          },
        }}));
      });
    }

    setConfig(config) {
      if (typeof config?.entity !== "string" || !/^sensor\.[a-z0-9_]+$/.test(config.entity)) {
        throw new Error("Choose a fuel percentage sensor, e.g. " + SIM);
      }
      this.entity = config.entity;
      this.simulated = config.simulated !== false || /simulat|[._]sim(?:_|$)/.test(this.entity);
      this.shadowRoot.querySelector(".source").textContent = this.simulated ? "Simulated" : "Sensor";
      this.updateFuel();
    }
    set hass(hass) {
      this.states = hass?.connected === false ? undefined : hass?.states;
      this.updateFuel();
    }
    updateFuel() {
      const sensor = this.states?.[this.entity];
      const unit = sensor?.attributes?.unit_of_measurement;
      const raw = String(sensor?.state ?? "").trim();
      // MQTT expire_after handles stale values even when successive readings
      // are identical (last_changed can stay constant for hours).
      const n = /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
      const valid = n>=0 && n<=100 && (!unit || unit==="%");
      const value = valid ? String(Math.round(n*10)/10) : "Unavailable";
      const label = `${this.simulated ? "Simulated fuel" : "Fuel level"}: ${value}${valid?"%":""}`;
      const button = this.fuel;
      if (button.getAttribute("aria-label")===label && button.disabled===!sensor) return;
      button.setAttribute("aria-label",label);
      button.disabled = !sensor;
      button.classList.toggle("off",!valid);
      button.classList.toggle("low",valid && n<=15);
      button.style.setProperty("--level",valid ? n+"%" : "0%");
      this.shadowRoot.querySelector("#reading").textContent = value;
      this.shadowRoot.querySelector("small").hidden = !valid;
    }
  }

  if (!customElements.get("passport-fuel-card")) {
    customElements.define("passport-fuel-card", PassportFuelCard);
    (window.customCards ??= []).push({
      type: "passport-fuel-card", name: "Passport fuel",
      description: "Pearl-white 2023 Honda Passport EX-L with a rotatable 3D view and fuel level.",
      preview: true,
    });
  }
})();
