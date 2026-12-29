import json, glob, re, urllib.parse, collections
BADFILE=re.compile(r'(?i)\b(map|flag|coat|arms|logo|locator|location|plan|diagram|seal|emblem|blason|wappen|karte|chart|icon|sign|signature|stamp|drawing|sketch|engraving|painting|portrait|lithograph|18\d\d|17\d\d|16\d\d|19[0-4]\d|sentinel|landsat|satellite|nasa|iss\d*|modis|aerial photo|panoramio)\b')
BADLAB=re.compile(r'(?i)concentration|extermination|genocide|massacre|prison|gulag|slave|slavery|holocaust|memorial|cemetery|graveyard|mausoleum|tomb|crematori|war |battle|killing|execution|torture|penal|internment|ghetto|nuclear|test site|bomb|airport|railway station|station|hospital|stadium|university|embassy|school|mall|hotel|casino|brothel|company|inc\.|headquarters|bank\b|ministry|parliament of|museum of slavery|^ss |^uss |^rms |shipwreck|wreck|disaster|crash|prefecture$|province$|county$|district$|municipality|oblast|voivodeship|^state of|governorate')
NAME={t['k']:t['name'] for t in json.load(open('targets.json'))}
norm=lambda x: re.sub(r'\W+','',x.lower())
out={}; stats=collections.Counter()
for f in glob.glob('wdcache/*.json'):
    d=json.load(open(f)); seen=set(); names=set(); pick=[]
    for qid,label,img,links in d['rows']:
        if qid in seen: continue
        seen.add(qid)
        fn=urllib.parse.unquote(img.rsplit('/',1)[1])
        if not re.search(r'(?i)\.(jpe?g|png)$',fn): continue
        if re.fullmatch(r'Q\d+',label) or len(label)>44: continue
        if BADFILE.search(fn.replace('_',' ')) or BADLAB.search(label): continue
        key=norm(label)
        if key==norm(NAME.get(d['k'],'')) or fn in [p[1] for p in pick] or any(key in n or n in key for n in names): continue
        names.add(key); pick.append([label,fn])
        if len(pick)==5: break
    stats[len(pick)]+=1
    if len(pick)>=3: out[d['k']]=pick
json.dump(out,open('/home/claude/globe-tap-trainer/source/src/assets/photos.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(out),dict(stats))
import sys
for k in sys.argv[1:]: print(k,out.get(k))
