"""Render deterministic, original mono 16-bit PCM game sounds (standard library)."""
from pathlib import Path
import wave, struct, math, random, json
root=Path(__file__).resolve().parents[1]
manifest=root/'ASSET_MANIFEST.json'
rows={r['localPath']:r for r in json.loads(manifest.read_text('utf8'))}
rng=random.Random(73)
for name,duration in [('rain',4),('traffic',5),('footstep',.22),('horn',.6),('vibration',.35),('notification',.52),('bus_engine',2),('tea_ambience',3),('dial_tone',.32),('ringback',1.6),('shutdown',.95),('car_engine',2.2),('moto_engine',1.8),('wet_tire',2.4)]:
    path=root/'public/assets/audio'/(name+'.wav')
    path.parent.mkdir(parents=True,exist_ok=True)
    rate=22050
    sample=bytearray()
    low=0
    for i in range(int(duration*rate)):
        t=i/rate; noise=rng.uniform(-1,1);low=.95*low+.05*noise
        sin=lambda f: math.sin(math.tau*f*t)
        if name=='rain': v=.18*noise+.5*low
        elif name=='traffic': v=low*.8+.06*sin(52)*(.6+.4*sin(.2))
        elif name=='footstep': v=(low+.32*noise+.2*sin(84))*math.exp(-18*t)
        elif name=='horn': v=.13*(sin(370)+sin(466))*(1-t/duration)
        elif name=='notification': v=.18*sin(880 if t<.18 else 1320)*math.exp(-4*t)
        elif name=='vibration': v=.25*sin(110)*(.65+.35*sin(12))
        elif name=='bus_engine': v=.15*sin(44)+.09*sin(88)+low*.45
        elif name=='dial_tone': v=.16*(sin(941)+sin(1336))*math.exp(-6*t)
        elif name=='ringback':
            # Indian/ITU double-ringback cadence within 1.6s window
            pulse = 1.0 if (t < 0.35 or (0.55 < t < 0.9)) else 0.0
            v = .14 * (sin(400) + sin(425)) * pulse
        elif name=='shutdown':
            freq = 680 * math.exp(-2.8 * t) + 95
            v = .22 * sin(freq) * math.exp(-2.4 * t)
        elif name=='car_engine': v=.11*sin(68)+.07*sin(136)+low*.3
        elif name=='moto_engine': v=.12*sin(115)+.08*sin(230)+.04*sin(345)+low*.2
        elif name=='wet_tire': v=.24*noise+.35*low
        else: v=.2*noise+.025*sin(2170)*(.5+.5*sin(3))
        fade=min(1,t/.012,(duration-t)/.015)
        sample.extend(struct.pack('<h',int(max(-1,min(1,v*fade))*32767)))
    with wave.open(str(path),'wb') as w:
        w.setparams((1,2,rate,0,'NONE','not compressed'));w.writeframes(sample)
    key=path.relative_to(root).as_posix()
    rows[key]=dict(name=name,author='THE LAST 10% project',sourceUrl='./scripts/audio_assets.py',license='MIT',localPath=key,fileSize=path.stat().st_size)
manifest.write_text(json.dumps(sorted(rows.values(),key=lambda r:r['localPath']),ensure_ascii=False,indent=2)+'\n','utf8')
