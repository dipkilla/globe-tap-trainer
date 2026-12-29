const fs=require('fs'),ts=require('topojson-server'),tsi=require('topojson-simplify'),tc=require('topojson-client');
function build(src,out,q,minW){
  const g=JSON.parse(fs.readFileSync('/home/claude/ne/'+src));
  g.features=g.features.map(f=>({type:'Feature',properties:{n:f.properties.name||''},geometry:f.geometry}));
  let t=ts.topology({l:g}); t=tsi.presimplify(t); const w=tsi.quantile(t,minW); t=tsi.simplify(t,w); t=tsi.filter(t,tsi.filterWeight(t,w*0.5)); t=ts.topology?t:t; t=require('topojson-client').quantize(t,q);
  fs.writeFileSync(out,JSON.stringify(t));
  const n=tc.feature(t,t.objects.l).features.filter(f=>f.geometry).length;
  console.log(out,fs.statSync(out).size,n);
}
const A='/home/claude/globe-tap-trainer/source/src/assets/';
build('ne_50m_lakes.geojson',A+'lakes50.json',1e5,0.3);
build('ne_10m_lakes.geojson',A+'lakes10.json',1e6,0.35);
