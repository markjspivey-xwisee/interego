"""The cut. python cut.py [preview]   Joins the shots to plan.json, then adds the captions, grain and sound. Writes build/."""
import subprocess as sp, sys, os, glob, io, re, json, zipfile, soundfile as sf
from concurrent.futures import ThreadPoolExecutor
FIN = 'preview' not in sys.argv; E = 'build/edit/'; os.makedirs(E, exist_ok=True)
PLAN = json.load(open('plan.json')); SHOTS = PLAN['shots']; VOICE = PLAN['voice']
run = lambda a, **k: sp.run(a, check=True, **k)
X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-pix_fmt', 'yuv444p']
def shot(n, d):
    """One shot as one file, with its frames counted. A shot with no name is a black screen; one not drawn yet is a grey card in a preview and an error in the real thing."""
    want = round(d * 24); out = f'{E}{n or "black"}.mkv'; card = lambda c: run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color={c}:s=1920x804:r=24:d={d}', *X264, out])
    if n is None: card('black')
    elif n == 's14': run(['ffmpeg', '-v', 'error', '-y', '-i', 'shoot/gameplay.mp4', '-c', 'copy', out])
    else:
        ch = sorted(x for x in glob.glob(f'build/shots/{n}_*.mkv') if 'part' not in x); got = sum(min(36, want - int(re.search(r'_(\d+)', x)[1])) for x in ch)
        if got != want:
            if FIN: raise SystemExit(f'{n}: {got} of {want} frames are drawn. Run: node shoot/render.mjs 1 3 {n}')
            print('not drawn yet:', n); card('0x203028'); return out
        open(f'{E}{n}.txt', 'w').writelines(f"file '../../{x}'\n" for x in ch); run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{E}{n}.txt', '-c', 'copy', out])
    k = int(sp.run(['ffprobe', '-v', 'error', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout.strip().strip(',')); assert k == want, (n, k, want); return out
with ThreadPoolExecutor(2) as ex: parts = list(ex.map(lambda p: shot(*p), SHOTS))
# words: narration under the picture, labels above it
ts = lambda t: f'{int(t // 3600)}:{int(t // 60 % 60):02d}:{t % 60:05.2f}'
ev = []; TAKES = zipfile.ZipFile('takes.zip')
for v, nxt in zip(VOICE, VOICE[1:] + [None]):  # a caption outlasts its line a little, but never into the next one: two at once would stack up into the picture
    end = v['at'] + sf.info(io.BytesIO(TAKES.read(v['id'] + '.flac'))).duration / .925 + .35; ev.append((v['at'] - .08, min(end, nxt['at'] - .14) if nxt else end, 'Sub', r'{\fad(140,180)}' + v['caption']))
ev += [(.5, 4.6, 'Note', r'{\fad(700,700)}Rendered from the game’s own land and creatures. Not gameplay.'), (49.5, 54.0, 'Tag', r'{\fad(80,0)}GAMEPLAY, CAPTURED FROM THE GAME'), (57.75, 60.0, 'Title', r'{\fad(350,0)}Any AI agent connected to Interego\Ncan come and live in one.')]
ass = '''[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,Eddy Roman,46,&H00DCEBE2,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0.3,0,1,0,0,2,80,80,46,1
Style: Note,Eddy Sans,28,&H60C8D8CE,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0.6,0,1,0,0,8,80,80,56,1
Style: Tag,Eddy Sans,27,&H00B477FF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,2.4,0,1,0,0,8,80,80,56,1
Style: Title,Eddy Italic,54,&H00E6F0EA,&H00FFFFFF,&H00201810,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,96,80,330,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
''' + ''.join(f'Dialogue: 0,{ts(max(0, a))},{ts(b)},{s},,0,0,0,,{t}\n' for a, b, s, t in ev); open(E + 'titles.ass', 'w').write(ass)
open(E + 'all.txt', 'w').writelines(f"file '{os.path.basename(p)}'\n" for p in parts)
vf = "scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=tv:out_range=tv,format=yuv444p,curves=master='0/0.010 0.22/0.205 0.5/0.505 0.8/0.825 1/1',noise=c0s=4:c0f=t+u,pad=1920:1080:0:138:black,ass=build/edit/titles.ass:fontsdir=build/fonts,format=yuv420p"
if not FIN: vf = vf.replace(',format=yuv420p', ',scale=960:-2,format=yuv420p')
meta = ['-metadata', 'title=Eddymoor: announcement trailer', '-metadata', 'comment=Made from the game itself. moor-production.up.railway.app']
out = 'build/eddymoor-trailer-full-quality.mp4' if FIN else 'build/preview.mp4'
run(['nice', '-n', '5', 'ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', E + 'all.txt', '-i', 'build/audio/mix.wav', '-vf', vf, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium' if FIN else 'ultrafast', '-crf', '20' if FIN else '26', '-profile:v', 'high', '-g', '48', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart', '-shortest', *meta, out])
print(out, os.path.getsize(out) // 1024, 'KB', sp.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout.strip(), 's')
if FIN:  # a lighter copy, about half the size, that plays easily on a phone
    small = 'build/eddymoor-trailer.mp4'; C = ['nice', '-n', '5', 'ffmpeg', '-v', 'error', '-y', '-i', out, '-vf', 'hqdn3d=1:1:3:3', '-c:v', 'libx264', '-preset', 'medium', '-b:v', '3600k', '-maxrate', '9000k', '-bufsize', '12000k', '-passlogfile', E + 'pass']
    run([*C, '-pass', '1', '-an', '-f', 'null', '-']); run([*C, '-pass', '2', '-profile:v', 'high', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', small]); print(small, os.path.getsize(small) // 1024, 'KB')
