"""Run with Python 3, requests and Pillow. Existing manifest files are reused."""
from pathlib import Path
from facade_trim import compact
from io import BytesIO
import concurrent.futures, hashlib, json, time, subprocess
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'public/assets'
for folder in ('models','textures','hdri','fonts','audio'):
    (BASE/folder).mkdir(parents=True,exist_ok=True)
manifest = ROOT/'ASSET_MANIFEST.json'
old = {r['localPath']: r for r in json.loads(manifest.read_text('utf8'))} if manifest.exists() else {}
headers = {'User-Agent':'TheLast10Percent/1.0 (offline browser game asset acquisition)'}
def fetch(url):
    for attempt in range(3):
        response = requests.get(url,headers=headers,timeout=45)
        if response.status_code == 429:
            time.sleep(int(response.headers.get('Retry-After',30)))
            continue
        response.raise_for_status()
        return response
    raise RuntimeError('Rate limit: retry the acquisition later')

def asset(job):
    name, kind = job
    cached=[r for r in old.values() if r.get('assetId')==name]
    if cached and all((ROOT/r['localPath']).is_file() and (ROOT/r['localPath']).stat().st_size==r['fileSize'] for r in cached):
        return cached
    api='https://api.polyhaven.com/'
    meta=fetch(api+'info/'+name).json()
    files=fetch(api+'files/'+name).json()
    targets={}
    if kind=='textures':
        resolution='2k' if name=='asphalt_04' else '1k'
        for channel in ('Diffuse','nor_gl','arm'):
            targets[name+'/'+channel+'.jpg']=files[channel][resolution]['jpg']
    elif kind=='models':
        model=files['gltf']['1k']['gltf']
        targets[name+'/model.gltf']=model
        targets.update({name+'/'+p:v for p,v in model['include'].items()})
    else:
        targets[name+'.hdr']=files['hdri']['1k']['hdr']
    rows=[]
    for local,item in targets.items():
        dest=(BASE/kind/local).resolve()
        assert dest.is_relative_to(BASE)
        dest.parent.mkdir(parents=True,exist_ok=True)
        data=fetch(item['url']).content
        if len(data)!=item['size'] or hashlib.md5(data).hexdigest()!=item['md5']:
            raise ValueError('Incomplete download '+local)
        if dest.suffix=='.jpg':
            im=Image.open(BytesIO(data)).convert('RGB')
            im.save(dest,quality=84,optimize=True)
        else:
            dest.write_bytes(data)
        rows.append(dict(assetId=name,name=meta['name'],author=', '.join(meta['authors']),sourceUrl='https://polyhaven.com/a/'+name,license='CC0-1.0',localPath=dest.relative_to(ROOT).as_posix(),fileSize=dest.stat().st_size))
    if name=='modular_urban_apartments_facade':
        compact(BASE/kind/name)
    if name=='potted_plant_01':
        subprocess.run(['node',str(ROOT/'scripts/plant_lod.mjs'),str(BASE/kind/name)],check=True)
    for row in rows: row['fileSize']=(ROOT/row['localPath']).stat().st_size
    print(name,flush=True)
    return rows

jobs=[(a,'textures') for a in ('asphalt_04','plastered_wall_04','concrete_floor_02','brick_wall_001','rusty_metal_02')]+[(a,'models') for a in ('rollershutter_door','plastic_monobloc_chair_01','plastic_crate_01','modular_urban_apartments_facade','potted_plant_01','vintage_electric_kettle')]+[('shanghai_bund','hdri')]
if __name__=='__main__':
    errors=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for future in concurrent.futures.as_completed([pool.submit(asset,j) for j in jobs]):
            try:
                for r in future.result(): old[r['localPath']]=r
            except Exception as exc: errors.append(str(exc))
    manifest.write_text(json.dumps(sorted(old.values(),key=lambda r:r['localPath']),ensure_ascii=False,indent=2)+'\n','utf8')
    if errors: raise SystemExit('\n'.join(errors))
