import asyncio, sys, urllib.parse, urllib.request, io
from playwright.async_api import async_playwright
from PIL import Image, ImageChops, ImageStat
from tileroute import tile_route
import http.server, threading, functools
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
PORT=int(sys.argv[2]); ENG=sys.argv[1]; SHOTS=len(sys.argv)>3
srv=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),functools.partial(Q, directory='/home/claude/globe-tap-trainer')); threading.Thread(target=srv.serve_forever,daemon=True).start()
B=f'http://127.0.0.1:{PORT}/index.html'
res=[]
def ok(name,cond,info=''): res.append((name,bool(cond),info)); print(('PASS ' if cond else 'FAIL ')+name,info)
async def img_route(route):   # stand-in pictures: the test machine cannot reach Wikimedia
    import zlib
    h=zlib.crc32(route.request.url.encode()); im=Image.new('RGB',(960,600),(h&255,(h>>8)&255,(h>>16)&255)); buf=io.BytesIO(); im.save(buf,'JPEG')
    await route.fulfill(status=200,content_type='image/jpeg',body=buf.getvalue())
async def main():
    async with async_playwright() as p:
        if ENG=='chromium': b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        else: b=await p.webkit.launch()
        errs=[]
        def watch(pg):
            pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'sms' not in m.text and 'scheme' not in m.text else None)
        async def page(url):
            cx=await b.new_context(viewport={'width':390,'height':760},device_scale_factor=2,has_touch=True)
            pg=await cx.new_page(); watch(pg); await pg.route('**gibs.earthdata.nasa.gov/**',tile_route); await pg.route('**commons.wikimedia.org/**',img_route); await pg.goto(url); await pg.wait_for_timeout(2000); return pg
        n=[0]
        async def snap(pg,name):
            if SHOTS: await pg.screenshot(path=f'v9_{name}.png')
        async def tap(pg,dx=0,dy=0):
            box=await pg.locator('#map').bounding_box(); await pg.mouse.click(box['x']+box['width']/2+dx,box['y']+box['height']/2+dy)
        async def play(pg,n,dx,shot=None):
            for i in range(n):
                await pg.wait_for_timeout(950); await tap(pg,dx,8*i); await pg.wait_for_timeout(200)
                if shot and i==0: await snap(pg,shot+'_placed')
                await pg.click('#lockBtn'); await pg.wait_for_timeout(1700 if (shot and i==0) else 500)
                if shot and i==0: await snap(pg,shot+'_reveal')
                await pg.click('#next')
            await pg.wait_for_timeout(500)
        async def shot(pg): return Image.open(io.BytesIO(await pg.screenshot(clip={'x':190,'y':70,'width':140,'height':140}))).convert('RGB')
        pg=await page(B); await pg.wait_for_timeout(1500); await snap(pg,'home')
        ok('loads on the Play tab', await pg.is_visible('#dailyBtn') and await pg.is_visible('#startBtn') and await pg.evaluate('__carty.ui.screen')=='home')
        sc=await pg.evaluate('[0,500,1000,1500,2500,4000,5000,9000].map(__carty.scoreFor)')
        ok('scoring drops evenly with distance', sc==[100,90,80,70,50,20,0,0], str(sc))
        a=await shot(pg)
        await pg.click('#settingsBtn'); await pg.wait_for_timeout(400); await snap(pg,'settings')
        ok('settings open, version shown', 'Version 16' in await pg.text_content('#ver'))
        t0=await pg.evaluate('__carty.set.topo')
        await pg.click('label:has(#tTopo)'); await pg.wait_for_timeout(2200); await pg.click('#settingsDone'); await pg.wait_for_timeout(500)
        st=await pg.evaluate('[__carty.gl,__carty.glReady,__carty.set.topo,__carty.glHidden]')
        if st[0]:
            bimg=await shot(pg); d=sum(ImageStat.Stat(ImageChops.difference(a,bimg)).mean)
            ok('terrain switch in Settings changes the globe', st[2]!=t0 and st[3]==(not st[2]) and d>8, f'was {t0}, state={st} pixeldiff={d:.1f}')
            await pg.click('#settingsBtn'); await pg.click('label:has(#tTopo)'); await pg.wait_for_timeout(1500); await pg.click('#settingsDone'); await pg.wait_for_timeout(500)
            ok('terrain switches back from Settings', await pg.evaluate('__carty.set.topo')==t0 and await pg.evaluate('__carty.glHidden')==(not t0))
        else: ok('terrain: WebGL missing in this test browser, app falls back', await pg.evaluate('!__carty.set.topo'), 'skipped pixel check')
        # challenge by text
        await pg.click('#rnds [data-v="5"]'); await pg.click('#cats [data-v=capital]'); await pg.wait_for_timeout(200)
        await pg.click('#tab-friends'); await pg.wait_for_timeout(400); await snap(pg,'friends')
        href0=await pg.get_attribute('#chBtn','href'); body0=urllib.parse.unquote(href0.split('body=')[1])
        await pg.click('#tones [data-v=trash]'); await pg.wait_for_timeout(200)
        ok('message style changes the draft', 'embarrass' in urllib.parse.unquote(await pg.get_attribute('#chBtn','href')))
        await pg.click('#tones [data-v=friendly]'); await pg.wait_for_timeout(200)
        href0=await pg.get_attribute('#chBtn','href'); body0=urllib.parse.unquote(href0.split('body=')[1])
        ok('challenge links are short and clean', len(body0.split('?c=')[1])<40 and '%' not in href0.split('%3Fc%3D')[1], body0.split('?c=')[1])
        ok('Challenge by text is a ready text draft, no name needed', href0.startswith('sms:') and 'Capitals, 5 rounds' in body0 and 'Play here: https://dipkilla.github.io/globe-tap-trainer/?c=' in body0 and (await pg.input_value('#pname'))=='', body0)
        await pg.evaluate("document.getElementById('chBtn').removeAttribute('href')")  # no Messages app in test browsers; the tap handler still runs
        await pg.click('#chBtn'); await pg.wait_for_timeout(1200)
        ok('after the draft opens, home offers my turn', await pg.is_visible('#incoming') and 'Your challenge is out' in await pg.text_content('#inEy'))
        await pg.reload(); await pg.wait_for_timeout(2000)
        ok('my pending challenge survives leaving and coming back', await pg.is_visible('#incoming') and 'Play your turn' in await pg.text_content('#acceptBtn'))
        await pg.click('#acceptBtn'); await pg.wait_for_timeout(1000); await snap(pg,'ask')
        if st[0]:
            t1=await pg.evaluate('__carty.set.topo')
            await pg.click('#topoBtn'); await pg.wait_for_timeout(1800)
            ok('terrain toggles from globe button', await pg.evaluate('__carty.set.topo')!=t1 and await pg.evaluate('__carty.glHidden === !__carty.set.topo && document.getElementById("topoBtn").getAttribute("aria-pressed")===String(__carty.set.topo)'))
            await pg.click('#topoBtn'); await pg.wait_for_timeout(1500); await snap(pg,'terrain')
            ok('terrain toggles back from globe button', await pg.evaluate('__carty.set.topo')==t1 and await pg.evaluate('__carty.glHidden === !__carty.set.topo && (!__carty.set.topo || __carty.glReady)'))
        places=await pg.evaluate('__carty.S.queue.map(x=>x.name).join("|")')
        await play(pg,5,20,'game'); await snap(pg,'summary')
        txt=await pg.input_value('#shareOut'); href=await pg.get_attribute('#textBtn','href')
        ok('score draft visible after my turn', await pg.is_visible('#draft') and await pg.is_visible('#textBtn') and 'I scored' in txt and '?c=' in txt, txt)
        ok('Text it opens that draft', href.startswith('sms:') and urllib.parse.unquote(href.split('body=')[1])==txt)
        rm=await pg.get_attribute('#rematchBtn','href'); ok('one-tap rematch drafts a new challenge', bool(rm) and rm.startswith('sms:') and 'Rematch' in urllib.parse.unquote(rm) and '?c=' in urllib.parse.unquote(rm))
        await pg.fill('#shareOut','Edited '+txt); ok('editing draft updates Text it', urllib.parse.unquote((await pg.get_attribute('#textBtn','href')).split('body=')[1]).startswith('Edited I scored'))
        pg2=await page(B+'?'+body0.split('?')[1])
        ok('friend sees the challenge', await pg2.is_visible('#incoming') and "You've been challenged" in await pg2.text_content('#inEy'))
        ok('challenge link opens a landing screen', await pg2.is_visible('#landing') and 'challenged' in await pg2.text_content('#landT')); await pg2.screenshot(path='v9_landing.png') if SHOTS else None
        await pg2.click('#landPlay'); await pg2.wait_for_timeout(600)
        ok('friend gets the same places', places==await pg2.evaluate('__carty.S.queue.map(x=>x.name).join("|")'), places)
        await play(pg2,5,-60)
        t2=await pg2.input_value('#shareOut'); ok('friend reply draft has score and link', 'I scored' in t2 and 'Friend' in urllib.parse.unquote(t2), t2)
        pg3=await pg.context.new_page(); watch(pg3); await pg3.goto(B+'?'+t2.split('?')[1]); await pg3.wait_for_timeout(2000)
        rows=await pg3.text_content('#inBoard')
        ok('opening the reply shows both scores and a text button', 'Challenger' in rows and 'Friend' in rows and not await pg3.is_visible('#acceptBtn') and (await pg3.get_attribute('#inText','href')).startswith('sms:'), rows)
        await pg3.close()
        # pass & play
        await pg.click('#sumHome'); await pg.wait_for_timeout(600); await pg.click('#tab-friends'); await pg.wait_for_timeout(300); await pg.click('#ppBtn'); await pg.wait_for_timeout(400); await snap(pg,'pp'); await pg.click('#ppStart'); await pg.wait_for_timeout(900)
        for i in range(5):
            for s in range(2):
                await pg.wait_for_timeout(750); await tap(pg,-40+60*s,10*i); await pg.wait_for_timeout(200); await pg.click('#lockBtn'); await pg.wait_for_timeout(250)
                if s==0: await pg.click('#readyBtn')
            await pg.wait_for_timeout(1500 if i==0 else 400)
            if i==0: await snap(pg,'mres')
            await pg.click('#mnext')
        await pg.wait_for_timeout(500); big=await pg.text_content('#big'); await snap(pg,'ppsum')
        ok('pass & play finishes with a result and draft', ('wins' in big or 'Tie' in big) and await pg.is_visible('#draft'), big)
        # daily
        await pg.click('#sumHome'); await pg.wait_for_timeout(600); await pg.click('#tab-play'); await pg.wait_for_timeout(300); await pg.click('#dailyBtn'); await play(pg,5,10)
        ok('daily finishes with draft', await pg.is_visible('#draft') and 'Carty G Daily' in await pg.input_value('#shareOut')); await snap(pg,'dailysum')
        await pg.click('#sumHome'); await pg.wait_for_timeout(600); await snap(pg,'home_after')
        ok('home shows the finished daily and a streak', '/ 500' in await pg.text_content('#home') and await pg.is_visible('#streak'))
        # states and provinces
        await pg.click('#tab-play'); await pg.wait_for_timeout(300)
        await pg.click('#cats [data-v=state]'); await pg.wait_for_timeout(200); await pg.click('#ccs [data-v=US]'); await pg.wait_for_timeout(200); await snap(pg,'states_pick')
        await pg.click('#startBtn')
        for k in range(20):
            await pg.wait_for_timeout(400)
            if await pg.evaluate('__carty.st && !!__carty.S && __carty.S.cc==="US"'): break
        ok('US states practice starts', await pg.evaluate('__carty.st && __carty.S.cc==="US" && __carty.S.scale===1500 && __carty.S.cur.type==="state"'), await pg.text_content('#ask'))
        await pg.wait_for_timeout(900); await snap(pg,'states_ask')
        await play(pg,5,10,'states'); ok('states session finishes', await pg.is_visible('#sum') and await pg.locator('#list li').count()==5); await pg.click('#sumHome'); await pg.wait_for_timeout(600)
        await pg.click('#cats [data-v=scap]'); await pg.click('#ccs [data-v=CA]'); await pg.wait_for_timeout(200); await pg.click('#startBtn'); await pg.wait_for_timeout(1200)
        ok('state capitals practice starts for Canada', await pg.evaluate('__carty.S.cc==="CA" && __carty.S.cur.type==="city"'), await pg.text_content('#ask'))
        await pg.click('#homeBtn'); await pg.wait_for_timeout(500)
        await pg.evaluate("document.getElementById('nameBtn').click()"); await pg.wait_for_timeout(1300)
        ok('name the province quiz', 'province' in await pg.text_content('#ask') and await pg.locator('#opts button').count()==4); await snap(pg,'states_name')
        await pg.click('#homeBtn'); await pg.wait_for_timeout(500)
        await pg.evaluate("document.getElementById('capBtn').click()"); await pg.wait_for_timeout(1300)
        ok('name the capital quiz', 'Capital of' in await pg.text_content('#ask') and await pg.locator('#opts button').count()==4)
        await pg.locator('#opts button').first.click(); await pg.wait_for_timeout(400); ok('capital quiz answers', await pg.is_visible('#res'))
        await pg.click('#homeBtn'); await pg.wait_for_timeout(500); await pg.click('#cats [data-v=capital]'); await pg.wait_for_timeout(200)
        # globe games
        async def tap_country(ll):
            await pg.evaluate(f'__carty.setView({ll[0]},{ll[1]},3)'); await pg.wait_for_timeout(500); await tap(pg,0,0); await pg.wait_for_timeout(350)
        await pg.evaluate("document.getElementById('mysBtn').click()"); await pg.wait_for_timeout(1200)
        await tap_country([2.35,47.5]); await snap(pg,'mystery')
        g1=await pg.evaluate('__carty.S.guesses.length'); ok('mystery country takes a guess and shades it', g1==1 and 'France' in await pg.text_content('#miniT'), await pg.text_content('#miniT'))
        await tap_country(await pg.evaluate('__carty.S.cur.ll')); await pg.wait_for_timeout(500)
        if not await pg.is_visible('#res'): await pg.click('#miniGiveUp'); await pg.wait_for_timeout(500)
        ok('mystery country ends with a result', await pg.is_visible('#res')); await pg.click('#next'); await pg.wait_for_timeout(500)
        ok('mystery summary lists the guesses', await pg.is_visible('#sum') and await pg.locator('#list li').count()>=1); await pg.click('#sumHome'); await pg.wait_for_timeout(600)
        await pg.evaluate("document.getElementById('runBtn').click()"); await pg.wait_for_timeout(1200); await snap(pg,'run')
        path=await pg.evaluate('''(() => { const a=__carty.adj, S=__carty.S, from=S.from.atlas, to=S.cur.atlas, prev={[from]:null}, q=[from];
          for (let i=0;i<q.length&&!(to in prev);i++) for (const n of a[q[i]]) if(!(n in prev)){prev[n]=q[i];q.push(n);}
          const p=[]; for(let x=to;x!=null;x=prev[x]) p.unshift(x); return p.slice(1).map(n=>__carty.info(n).ll); })()''')
        ok('border run sets a reachable goal', 3<=len(path)<=6 and '→' in await pg.text_content('#ask'), await pg.text_content('#ask'))
        for ll in path: await tap_country(ll)
        if not await pg.is_visible('#res'): await pg.click('#miniGiveUp'); await pg.wait_for_timeout(500)
        ok('border run ends with a result', await pg.is_visible('#res'), await pg.text_content('#resT')); await snap(pg,'run_done'); await pg.click('#next'); await pg.wait_for_timeout(500); await pg.click('#sumHome'); await pg.wait_for_timeout(600)
        # history games
        await pg.evaluate("document.getElementById('histBtn').click()"); await pg.wait_for_timeout(1200); await snap(pg,'hist_ask')
        clue=await pg.text_content('#idleText')
        ok("history's bad ideas shows a clue, not the place", 'Where did this go wrong' in await pg.text_content('#ask') and len(clue)>40, clue[:70])
        await pg.wait_for_timeout(950); await tap(pg,30,0); await pg.wait_for_timeout(200); await pg.click('#lockBtn'); await pg.wait_for_timeout(1500)
        await pg.click('#storyBtn'); await pg.wait_for_timeout(1200); await snap(pg,'story')
        paras=await pg.locator('#story p').count(); words=len((await pg.text_content('#story')).split())
        ok('result opens a full story of a few paragraphs', paras>=3 and words>150, f'{paras} paragraphs, {words} words')
        await pg.click('#storyClose'); await pg.wait_for_timeout(300); ok('story closes back to the round', not await pg.is_visible('#story') and await pg.is_visible('#next'))
        await pg.click('#next')
        await play(pg,4,30); ok('history game finishes with a cynical verdict', await pg.is_visible('#sum') and len(await pg.text_content('#verdict'))>10, await pg.text_content('#verdict')); await snap(pg,'hist_sum')
        await pg.click('#sumHome'); await pg.wait_for_timeout(600)
        await pg.evaluate("document.getElementById('firstBtn').click()"); await pg.wait_for_timeout(1000); await snap(pg,'first_ask')
        ok('which came first offers two events', await pg.locator('#opts button').count()==2 and 'Which came first' in await pg.text_content('#ask'))
        for i in range(5):
            await pg.locator('#opts button').first.click(); await pg.wait_for_timeout(1300 if i==0 else 300)
            if i==0:
                await snap(pg,'first_res'); t=await pg.text_content('#opts')
                ok('answer reveals both dates and a punchline', any(ch.isdigit() for ch in t) and await pg.is_visible('#fact'), t[:90])
            await pg.click('#next'); await pg.wait_for_timeout(500)
        ok('which came first finishes', await pg.is_visible('#sum'))
        await pg.click('#sumHome'); await pg.wait_for_timeout(600)
        await pg.evaluate("document.getElementById('libBtn').click()"); await pg.wait_for_timeout(500); await snap(pg,'library')
        nlib=await pg.locator('#library button[data-story]').count()
        ok('story library lists unlocked stories', nlib>=5, f'{nlib} unlocked')
        await pg.locator('#library button[data-story]').first.click(); await pg.wait_for_timeout(700)
        ok('library opens a story', await pg.locator('#story p').count()>=3)
        await pg.click('#storyClose'); await pg.click('#libClose'); await pg.wait_for_timeout(300)
        # name it
        await pg.evaluate("document.getElementById('nameBtn').click()"); await pg.wait_for_timeout(1300); await pg.locator('#opts button').first.click(); await pg.wait_for_timeout(400); await snap(pg,'name')
        ok('name it answers', await pg.is_visible('#res'))
        # explore
        await pg.click('#homeBtn'); await pg.wait_for_timeout(500); await pg.click('#tab-explore'); await pg.wait_for_timeout(500)
        ok('explore search is never blank', await pg.locator('#results button').count()>=3)
        await pg.evaluate('__carty.setView(24,38,8)'); await pg.wait_for_timeout(2500)
        ok('close-up map detail loads when zoomed in', await pg.evaluate('__carty.fine')); await snap(pg,'zoomed')
        if st[0]:
            if not await pg.evaluate('__carty.set.topo'): await pg.click('#topoBtn')
            det=None
            for k in range(25):
                await pg.wait_for_timeout(600); det=await pg.evaluate('__carty.detail')
                if det and det['tiles']>=4: break
            ok('close-up satellite imagery loads from NASA when zoomed in', bool(det) and det['tiles']>=4, str(det)); await pg.wait_for_timeout(800); await snap(pg,'satellite')
        await pg.fill('#search','everest'); await pg.wait_for_timeout(250); await pg.locator('#results button').first.click(); await pg.wait_for_timeout(1500); await snap(pg,'explore')
        ok('explore search', 'Everest' in await pg.text_content('#ask'))
        # progress
        await pg.click('#tab-progress'); await pg.wait_for_timeout(1500); await snap(pg,'progress')
        ok('progress tab shows mastery and a chart', await pg.is_visible('#prog') and await pg.locator('.recharts-surface').count()>=1)
        html=urllib.request.urlopen(B).read().decode(); man=urllib.request.urlopen(B.replace('index.html','manifest.webmanifest')).status; og=urllib.request.urlopen(B.replace('index.html','og.jpg')).status
        ok('link preview tags, icon and manifest are in place', 'og:image' in html and 'apple-touch-icon' in html and man==200 and og==200)
        ok('no script errors', not errs, str(errs[:3]))
        # imagery service unreachable: the app must carry on with its built-in imagery
        cx2=await b.new_context(viewport={'width':390,'height':760},device_scale_factor=2,has_touch=True); pg4=await cx2.new_page(); e4=[]
        pg4.on('pageerror',lambda e:e4.append(str(e))); await pg4.route('**gibs.earthdata.nasa.gov/**',lambda r: r.abort())
        await pg4.goto(B); await pg4.wait_for_timeout(2500); await pg4.click('#tab-explore'); await pg4.wait_for_timeout(500)
        await pg4.evaluate('__carty.setView(30,26,10)'); await pg4.wait_for_timeout(3000)
        ok('works without the imagery service', not e4 and await pg4.evaluate('__carty.detail===null') and (not st[0] or await pg4.evaluate('__carty.glReady && !__carty.glHidden')), str(e4[:2]))
        # version 16: lakes, the slow push-in after a reveal, and the photo slideshow
        pg5=await page(B); await pg5.wait_for_timeout(1200); e0=len(errs)
        await pg5.click('#tab-explore'); await pg5.wait_for_timeout(500)
        async def mid(pg):
            box=await pg.locator('#map').bounding_box(); im=Image.open(io.BytesIO(await pg.screenshot(clip={'x':box['x']+box['width']/2-6,'y':box['y']+box['height']/2-6,'width':12,'height':12}))).convert('RGB'); return ImageStat.Stat(im).mean
        lk={}
        for name,lon,lat,z in (('Lake Michigan',-87.0,43.6,6),('Lake Tanganyika',29.6,-6.5,6),('Lake Ladoga',31.5,61.0,6),('Iowa (land)',-93.5,42.0,6)):
            await pg5.evaluate(f'__carty.setView({lon},{lat},{z})'); await pg5.wait_for_timeout(2500); m=await mid(pg5); lk[name]=[round(v) for v in m]
        water=lambda m: m[2]>m[0]+25 and m[2]>m[1]
        info=await pg5.evaluate('__carty.lakes')
        ok('lakes are drawn (Michigan, Tanganyika, Ladoga) and land stays land', water(lk['Lake Michigan']) and water(lk['Lake Tanganyika']) and water(lk['Lake Ladoga']) and not water(lk['Iowa (land)']) and info['lo']>300 and info['hi']>900, f'{lk} {info}')
        await snap(pg5,'lakes')
        await pg5.click('#tab-play'); await pg5.wait_for_timeout(500)
        ok('photo list loaded', await pg5.evaluate('__carty.photos')>200, str(await pg5.evaluate('__carty.photos')))
        await pg5.click('#cats [data-v=country]'); await pg5.wait_for_timeout(200); await pg5.click('#startBtn'); await pg5.wait_for_timeout(1500)
        got=False
        for i in range(8):
            await tap(pg5,20,6*i); await pg5.wait_for_timeout(250); await pg5.click('#lockBtn'); await pg5.wait_for_timeout(900)
            z1=await pg5.evaluate('__carty.zoom'); has=await pg5.evaluate('!!__carty.ui.res.photos')
            if has: got=True; break
            await pg5.click('#next'); await pg5.wait_for_timeout(900)
        ok('a round with photos comes up', got)
        if got:
            await pg5.wait_for_timeout(5200); z2=await pg5.evaluate('__carty.zoom'); ca=await pg5.evaluate('__carty.closeAt')
            ok('the map pushes in slowly to a close-up after the reveal', ca>0 and abs(z2-max(ca,z1))<0.05*z2+0.01 and z2>=z1 and z2>=2.6, f'first {z1:.2f} then {z2:.2f}, target {ca:.2f}')
            n=int(await pg5.get_attribute('#shots','data-n')); vis=await pg5.is_visible('#shots'); cap=await pg5.locator('#shots figcaption span').first.text_content(); href=await pg5.locator('#shots figcaption a').first.get_attribute('href')
            ok('photo slideshow shows 3 to 5 captioned sights with credit links', vis and 3<=n<=5 and len(cap)>2 and href.startswith('https://commons.wikimedia.org/wiki/File:'), f'{n} photos, first "{cap}"')
            i0=int(await pg5.get_attribute('#shots','data-i')); await pg5.click('#shotNext'); await pg5.wait_for_timeout(900); i1=int(await pg5.get_attribute('#shots','data-i'))
            ok('next arrow moves the slideshow', i1==(i0+1)%n, f'{i0} -> {i1}'); await snap(pg5,'slideshow')
            await pg5.click('#next'); await pg5.wait_for_timeout(1200)
            ok('next round resets the view', await pg5.evaluate('__carty.S.phase')=='ask' and not await pg5.evaluate('__carty.closing') and await pg5.locator('#shots').count()==0)
        await pg5.click('#homeBtn'); await pg5.wait_for_timeout(600); await pg5.click('#settingsBtn'); await pg5.wait_for_timeout(400); await pg5.click('label:has(#tPhotos)'); await pg5.wait_for_timeout(200); await pg5.click('#settingsDone'); await pg5.wait_for_timeout(400)
        await pg5.click('#startBtn'); await pg5.wait_for_timeout(1500); none=True
        for i in range(3):
            await tap(pg5,20,6*i); await pg5.wait_for_timeout(250); await pg5.click('#lockBtn'); await pg5.wait_for_timeout(700)
            none=none and not await pg5.evaluate('!!__carty.ui.res.photos') and await pg5.locator('#shots').count()==0; await pg5.click('#next'); await pg5.wait_for_timeout(800)
        ok('photos can be switched off in Settings', none and await pg5.evaluate('__carty.set.photos')==False)
        await pg5.evaluate('__carty.setView(9.5,47.15,99)'); await pg5.wait_for_timeout(300)
        ok('no script errors in the new features', len(errs)==e0, str(errs[e0:e0+3]))
        # photo host unreachable: the slideshow must stay out of the way
        cx3=await b.new_context(viewport={'width':390,'height':760},device_scale_factor=2,has_touch=True); pg6=await cx3.new_page(); e6=[]
        pg6.on('pageerror',lambda e:e6.append(str(e))); await pg6.route('**gibs.earthdata.nasa.gov/**',tile_route); await pg6.route('**commons.wikimedia.org/**',lambda r: r.abort())
        await pg6.goto(B); await pg6.wait_for_timeout(3500); await pg6.click('#startBtn'); await pg6.wait_for_timeout(1500); hid=True; seen=0
        for i in range(5):
            await tap(pg6,20,6*i); await pg6.wait_for_timeout(250); await pg6.click('#lockBtn'); await pg6.wait_for_timeout(1500)
            if await pg6.evaluate('!!__carty.ui.res.photos'): seen+=1; hid=hid and not await pg6.is_visible('#shots')
            await pg6.click('#next'); await pg6.wait_for_timeout(800)
        ok('slideshow stays hidden when photos cannot load', hid and not e6, f'{seen} rounds had photo data; {e6[:2]}')
        await b.close()
    bad=[r for r in res if not r[1]]; print(f'{ENG}: {len(res)-len(bad)}/{len(res)} passed'); sys.exit(1 if bad else 0)
asyncio.run(main())
