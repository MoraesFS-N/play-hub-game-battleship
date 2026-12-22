#version 300 es
precision highp float;
uniform sampler2D ocean;
uniform float time;
uniform float rain;
uniform vec3 strikes[4];
uniform vec2 illumination;
uniform mat2 oceanAxes;
uniform vec2 oceanCenter;
in vec2 uv;
out vec4 color;

// Wave packet with deep-water dispersion. Short waves travel more slowly.
void swell(vec2 p, vec2 direction, float k, float steepness, float phase, inout vec2 slope, inout vec2 offset) {
  vec2 dir = normalize(direction);
  float a = dot(dir, p) * k - time * sqrt(k * 0.185) + phase;
  slope += dir * steepness * cos(a);
  offset += dir * steepness * sin(a) / k;
}

void main() {
  vec2 waterUV = oceanAxes * (uv - oceanCenter) + .5;
  vec2 p = waterUV;
  vec2 slope = vec2(0.);
  vec2 offset = vec2(0.);
  swell(p, vec2(1., .36), 15., .115, .6, slope, offset);
  swell(p, vec2(-.36, 1.), 24., .08, 2.8, slope, offset);
  swell(p, vec2(.78, .62), 38., .06, 5.4, slope, offset);
  p += offset * 1.6;
  swell(p, vec2(.18, .9), 65., .055, 1.7, slope, offset);
  swell(p, vec2(1., -.45), 103., .046, 3.2, slope, offset);
  p += offset;
  swell(p, vec2(.35, .8), 188., .039, .1, slope, offset);
  swell(p, vec2(-.8, .7), 261., .034, 3.9, slope, offset);
  swell(p, vec2(.92, .65), 393., .028, 4.8, slope, offset);

  swell(p, vec2(.3, .95), 556., .026, 2.8, slope, offset);
  swell(p, vec2(-.7, .5), 720., .021, .7, slope, offset);
  // Radial wave packets perturb both the sampled texture and its highlights.
  float crest = 0.;
  for (int i=0; i<4; i++){
    vec3 strike=strikes[i];
    if(strike.z<=0.) continue;
    vec2 delta=waterUV-strike.xy;
    float r=length(delta);
    float front=r-.28*strike.z;
    float envelope=exp(-front*front*410.)*(1.-smoothstep(.2,2.,strike.z));
    float ripple=sin(front*165.)*envelope;
    vec2 dir=delta/max(r,.001);
    offset+=dir*ripple*.008;
    slope+=dir*ripple*.42;
    crest+=max(ripple,0.)*.42;
    crest+=exp(-abs(front)*140.)*envelope*.4;
  }
  if(rain>0.){
    vec2 cell=waterUV*13.;
    vec2 hash=fract(sin(mat2(11.21,53.7,43.6,31.1)*floor(cell))*1234.56);
    vec2 delta=fract(cell)-(.33+.34*hash);
    float age=fract(time*1.72+hash.x+hash.y);
    float ring=(1.-smoothstep(.01,.063,abs(length(delta)-age*.245)))*(1.-age);
    slope+=delta*ring*1.45;
    crest+=ring*.22;
  }
  vec2 flow = waterUV * .92 + .04 + offset * 1.5 + slope * .013;
  vec3 water = texture(ocean, flow).rgb;
  vec2 detail = texture(ocean, flow.yx * 1.83 + vec2(.009, -.014) * time).gb;
  vec2 ripples = (detail - vec2(.32, .38)) * .29;
  vec3 normal = normalize(vec3(slope + ripples, 1.));
  vec3 light = normalize(vec3(-.52, -.40, 1.));
  float sun = max(dot(normal, normalize(light + vec3(0., 0., 1.))), 0.);
  float glint = .22 * pow(sun, 80.) + .59 * pow(sun, 780.);
  float depth = smoothstep(0., 1.3, length(uv - vec2(.08,.05)));
  vec3 sea = mix(vec3(.025,.36,.42), vec3(.01,.09,.21), depth);
  sea += water * vec3(.22,.51,.56) * (.73 + .38 * dot(normal, light));
  sea += vec3(.66,.92,1.) * (glint * (1. - .65 * depth) + .15 * (detail.x - .32));
  // A broken path of sunlight or moonlight, distorted by the same surface normals.
  float road = uv.x - mix(.33,.72,illumination.x) + .15*(uv.y-.5) + .18*normal.x;
  float shimmer = exp(-road*road*39.) * pow(max(0.,normal.z),24.);
  sea += mix(vec3(.32,.65,1.),vec3(1.,.89,.61),illumination.x)*shimmer*(.12+glint);
  sea += vec3(.58,.78,1.)*illumination.y*(.16+shimmer);
  color = vec4(sea + crest*vec3(.66,.9,1.), 1.);
}
