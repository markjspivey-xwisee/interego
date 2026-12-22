"""The caption fonts, made from the game's own web fonts: one weight each, under names the caption renderer can find. SIL Open Font License, ../client/fonts/OFL.txt."""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
os.makedirs('build/fonts', exist_ok=True)
for src, name, weight in (('alegreya-latin-wght-normal', 'Eddy Roman', 500), ('alegreya-latin-wght-italic', 'Eddy Italic', 500), ('alegreya-sans-latin-700-normal', 'Eddy Sans', None)):
    t = TTFont(f'../client/fonts/{src}.woff2'); t.flavor = None
    if weight: t = instantiateVariableFont(t, {'wght': weight})
    for r in list(t['name'].names):
        if r.nameID in (1, 16): r.string = name
        if r.nameID in (2, 17): r.string = 'Regular'
        if r.nameID in (4, 6): r.string = name.replace(' ', '')
    t['OS/2'].fsSelection = 64; t['head'].macStyle = 0; t['OS/2'].usWeightClass = 400; t.save(f"build/fonts/{name.replace(' ', '-')}.ttf")
