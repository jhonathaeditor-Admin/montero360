#!/usr/bin/env python3
"""Sequências do ensaio (por tempo, altitude e inclinação) e folhas de contato com ffmpeg.
As miniaturas vêm antes, do conversor do macOS (só para olhar; a fotogrametria usa a revelação de revelar.swift):
  sips -s format jpeg -s formatOptions 80 -Z 480 <fotos>/*.DNG --out <trabalho>/miniaturas/
  python3 folhas.py <trabalho>   → <trabalho>/inventario/sequencias.json e <trabalho>/folhas/S<nn>.jpg
Na folha, o número de cada quadro é a posição da foto na sequência (0 = a primeira); o último quadro se repete.
"""
import json, os, subprocess, sys, math
from datetime import datetime

T = sys.argv[1]
L = json.load(open(os.path.join(T, 'inventario', 'inventario.json')))
f = lambda r, k: float(r[k])
t = lambda r: datetime.strptime(r['DateTimeOriginal'], '%Y:%m:%d %H:%M:%S')
segs = [[L[0]]]
for a, b in zip(L, L[1:]):
    if (t(b) - t(a)).total_seconds() > 8 or abs(f(b, 'RelativeAltitude') - f(a, 'RelativeAltitude')) > 6 or abs(f(b, 'GimbalPitchDegree') - f(a, 'GimbalPitchDegree')) > 12:
        segs.append([])
    segs[-1].append(b)
seq = [{'id': 'S%02d' % i, 'fotos': [r['arquivo'] for r in s]} for i, s in enumerate(segs)]
json.dump(seq, open(os.path.join(T, 'inventario', 'sequencias.json'), 'w'), indent=1)

os.makedirs(os.path.join(T, 'folhas'), exist_ok=True)
FONTE = '/System/Library/Fonts/SFNSMono.ttf'
COLS, W, H = 8, 300, 169
for s in seq:
    fotos = s['fotos']
    linhas = math.ceil(len(fotos) / COLS)
    lista = os.path.join(T, 'folhas', s['id'] + '.txt')
    with open(lista, 'w') as fl:
        for nome in fotos:
            fl.write("file '%s'\nduration 1\n" % os.path.join(T, 'miniaturas', nome.rsplit('.', 1)[0] + '.jpg'))
        fl.write("file '%s'\n" % os.path.join(T, 'miniaturas', fotos[-1].rsplit('.', 1)[0] + '.jpg'))
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista,
           '-vf', 'scale=%d:%d,drawtext=fontfile=%s:text=%%{n}:x=4:y=4:fontsize=14:fontcolor=white:box=1:boxcolor=black@0.6,tile=%dx%d:padding=2:color=white' % (W, H, FONTE, COLS, linhas),
           '-frames:v', '1', '-q:v', '3', os.path.join(T, 'folhas', s['id'] + '.jpg')]
    subprocess.run(cmd, check=True)
    print(s['id'], len(fotos), fotos[0][-12:-6], '…', fotos[-1][-12:-6])
