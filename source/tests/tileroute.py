# Lets the test browser load NASA tiles: fetch each one with curl (which can reach the internet here) and cache it.
import asyncio, os, hashlib
CACHE='/home/claude/t/gibs/cache'; os.makedirs(CACHE,exist_ok=True)
async def tile_route(route):
    url=route.request.url; f=os.path.join(CACHE,hashlib.md5(url.encode()).hexdigest()+'.jpg')
    if not os.path.exists(f):
        p=await asyncio.create_subprocess_exec('curl','-s','-m','25','-f','-o',f,url); await p.wait()
        if p.returncode!=0 or not os.path.exists(f):
            if os.path.exists(f): os.remove(f)
            return await route.fulfill(status=404,body='')
    await route.fulfill(path=f,content_type='image/jpeg',headers={'access-control-allow-origin':'*'})
